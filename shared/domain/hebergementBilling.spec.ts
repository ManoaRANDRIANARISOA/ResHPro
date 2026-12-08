import { describe, expect, it } from "vitest";
import type { Chambre, Stay } from "../api";
import type { HebergementTaxe } from "../tenant";
import { calculateHebergementInvoiceLines } from "./hebergementBilling";

const ROOMS_MAP: Record<string, Chambre> = {
  c1: { id: "c1", numero: "101", categorie: "Bungalow", capacite: 2, tarif_base: 120000, statut: "libre" },
  c2: { id: "c2", numero: "102", categorie: "Bungalow", capacite: 2, tarif_base: 150000, statut: "libre" },
  c3: { id: "c3", numero: "103", categorie: "Suite", capacite: 4, tarif_base: 200000, statut: "libre" },
};

const THREE_STAYS: Stay[] = [
  {
    id: "s1",
    chambreId: "c1",
    dateDebut: "2026-10-10T21:00:00.000Z", // 2026-10-11 00:00 UTC+3
    dateFin: "2026-10-12T21:00:00.000Z",   // 2026-10-13 00:00 UTC+3 -> 2 nuits
    nuits: 2,
    tarifBase: 100000, // Tarif historique différent du catalogue (120000)
  },
  {
    id: "s2",
    chambreId: "c2",
    dateDebut: "2026-10-10T21:00:00.000Z",
    dateFin: "2026-10-12T21:00:00.000Z",
    nuits: 2,
    tarifBase: 150000,
  },
  {
    id: "s3",
    chambreId: "c3",
    dateDebut: "2026-10-10T21:00:00.000Z",
    dateFin: "2026-10-11T21:00:00.000Z", // 1 nuit
    nuits: 1,
    tarifBase: 200000,
  },
];

describe("shared/domain/hebergementBilling — Taxes fixes, Nuitées UTC+3 & Tarifs (T01)", () => {
  it("n'applique une taxe fixe qu'une seule fois sur 3 séjours en scope='per_reservation' (ou legacy sans scope)", () => {
    const taxes: HebergementTaxe[] = [
      { id: "tc", nom: "Taxe Communale", typeCalcul: "fixe", scope: "per_reservation", montant: 4000, actif: true },
      { id: "legacy-fixe", nom: "Taxe Dossier Legacy", typeCalcul: "fixe", montant: 2000, actif: true },
    ];

    const summary = calculateHebergementInvoiceLines(THREE_STAYS, ROOMS_MAP, taxes, {
      nbPersonnes: 2,
    });

    // Nuits UTC+3 : s1=2 (200k), s2=2 (300k), s3=1 (200k) = 700k
    expect(summary.roomsTotal).toBe(700000);
    // Taxes fixes per_reservation : 4000 + 2000 = 6000 (jamais x3)
    expect(summary.taxesTotal).toBe(6000);
    expect(summary.taxLines).toHaveLength(2);
    expect(summary.total).toBe(706000);
    // Labels calendaires civils UTC+3 (11/10/2026 – 13/10/2026)
    expect(summary.roomLines[0].description).toContain("11/10/2026 – 13/10/2026");
  });

  it("répète une taxe fixe 3 fois lorsque scope='per_stay'", () => {
    const taxes: HebergementTaxe[] = [
      { id: "tc", nom: "Taxe Par Chambre", typeCalcul: "fixe", scope: "per_stay", montant: 4000, actif: true },
    ];

    const summary = calculateHebergementInvoiceLines(THREE_STAYS, ROOMS_MAP, taxes, {
      nbPersonnes: 2,
    });

    expect(summary.taxLines).toHaveLength(3);
    expect(summary.taxesTotal).toBe(12000);
    expect(summary.taxLines.map((l) => l.stayId)).toEqual(["s1", "s2", "s3"]);
  });

  it("calcule correctement les taxes par_nuitee et les packs historiques", () => {
    const taxes: HebergementTaxe[] = [
      { id: "vt", nom: "Vignette Touristique", typeCalcul: "par_nuitee", montant: 5000, actif: true },
      { id: "tp", nom: "Taxe Séjour", typeCalcul: "par_personne_nuitee", montant: 1000, actif: true },
    ];
    const stays: Stay[] = [
      {
        id: "s1",
        chambreId: "c1",
        dateDebut: "2026-08-01",
        dateFin: "2026-08-04", // 3 nuits
        tarifBase: 95000,
        nbPersonnes: 2,
        packNom: "Demi-Pension",
        packPrix: 35000,
        packTypeCalcul: "par_personne_nuit",
      },
    ];

    const summary = calculateHebergementInvoiceLines(stays, ROOMS_MAP, taxes, {
      nbPersonnes: 2,
    });

    expect(summary.roomsTotal).toBe(3 * 95000);
    expect(summary.formulaTotal).toBe(3 * 2 * 35000);
    expect(summary.taxesTotal).toBe(3 * 5000 + 3 * 2 * 1000);
  });
});
