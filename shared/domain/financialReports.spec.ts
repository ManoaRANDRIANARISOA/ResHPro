import { describe, expect, it } from "vitest";
import type { AvanceSalaire, BulletinPaie, Chambre, Facture, Reservation } from "../api";
import {
  calculateFinancialSummaryForPeriod,
  calculateRoomOccupancyForPeriod,
  getMonthPeriodBoundsYMD,
} from "./financialReports";

function makeRoom(id: string, numero: string, archivedAt?: string): Chambre {
  return {
    id,
    numero,
    categorie: "Standard",
    tarif_base: 100000,
    capacite: 2,
    statut: "libre",
    ...(archivedAt ? { archivedAt } : {}),
  };
}

describe("shared/domain/financialReports — Occupation & Périmètre Temporel (M05)", () => {
  it("calcule les bornes mensuelles exactes (ex. février 2026 = 28 jours, bissextile 2024 = 29)", () => {
    expect(getMonthPeriodBoundsYMD("2026-02")).toEqual({
      selectedMonth: "2026-02",
      startYMD: "2026-02-01",
      endExclusiveYMD: "2026-03-01",
      daysInPeriod: 28,
    });
    expect(getMonthPeriodBoundsYMD("2024-02").daysInPeriod).toBe(29);
    expect(getMonthPeriodBoundsYMD("2026-12").endExclusiveYMD).toBe("2027-01-01");
  });

  it("exclut le jour de départ, respecte les trous discontinus/multi-chambres et borne le taux <= 100%", () => {
    const rooms = [makeRoom("ch1", "101"), makeRoom("ch2", "102"), makeRoom("chArch", "103", "2026-01-01")];

    const reservations: Reservation[] = [
      // Séjour 1 nuit sur ch1 (10 -> 11 sept = 1 nuit, le 11 sept est exclu)
      {
        id: "r-one-night",
        type: "hebergement",
        chambreId: "ch1",
        dateDebut: "2026-09-10T00:00:00.000Z",
        dateFin: "2026-09-11T00:00:00.000Z",
        statut: "confirmee",
        gracePeriodMinutes: 0,
      },
      // Multi-séjours discontinus sur ch1 (15 -> 17) et ch2 (20 -> 23) : les nuits 11..14 doivent rester libres !
      {
        id: "r-discontinuous",
        type: "hebergement",
        chambreIds: ["ch1", "ch2"],
        dateDebut: "2026-09-15T00:00:00.000Z",
        dateFin: "2026-09-23T00:00:00.000Z",
        statut: "confirmee",
        gracePeriodMinutes: 0,
        stays: [
          {
            id: "s1",
            chambreId: "ch1",
            dateDebut: "2026-09-15T00:00:00.000Z",
            dateFin: "2026-09-17T00:00:00.000Z", // 2 nuits (15, 16)
          },
          {
            id: "s2",
            chambreId: "ch2",
            dateDebut: "2026-09-20T00:00:00.000Z",
            dateFin: "2026-09-23T00:00:00.000Z", // 3 nuits (20, 21, 22)
          },
          {
            id: "s3-cancelled",
            chambreId: "ch2",
            dateDebut: "2026-09-01T00:00:00.000Z",
            dateFin: "2026-09-05T00:00:00.000Z",
            statut: "annulee",
          },
        ],
      },
      // Réservation annulée + séjour complet tout le mois (vérifie plafond 100%)
      {
        id: "r-annulee",
        type: "hebergement",
        chambreId: "ch2",
        dateDebut: "2026-09-01T00:00:00.000Z",
        dateFin: "2026-09-10T00:00:00.000Z",
        statut: "annulee",
        gracePeriodMinutes: 0,
      },
    ];

    const res = calculateRoomOccupancyForPeriod(reservations, rooms, "2026-09-01", "2026-10-01");
    expect(res.daysInPeriod).toBe(30);
    // chArch archivée ne doit pas être comptée dans la capacité
    expect(res.perRoom).toHaveLength(2);
    expect(res.perRoom.find((r) => r.chambreId === "ch1")?.occupiedNights).toBe(3); // 10, 15, 16
    expect(res.perRoom.find((r) => r.chambreId === "ch2")?.occupiedNights).toBe(3); // 20, 21, 22
    expect(res.occupiedRoomNights).toBe(6);
    expect(res.capacityRoomNights).toBe(60);
    expect(res.globalOccupancyRate).toBe(10); // 6 / 60 = 10%
  });

  it("filtre factures et bulletins/avances sur la même période et distingue engagements vs décaissements RH", () => {
    const factures: Facture[] = [
      // Facture septembre payée
      {
        id: "f1",
        numero: "OKA-2026-0001",
        typeDocument: "facture",
        date: "2026-09-12T10:00:00.000Z",
        clientNom: "A",
        source: "Hebergement",
        lignes: [],
        totalTTC: 300000,
        statut: "payee",
      },
      // Acompte sur facture septembre émise
      {
        id: "f2",
        numero: "OKA-2026-0002",
        typeDocument: "facture",
        date: "2026-09-18T10:00:00.000Z",
        clientNom: "B",
        source: "Restaurant",
        lignes: [],
        totalTTC: 100000,
        accompte: 40000,
        statut: "emise",
      },
      // Proforma septembre (exclue du CA et des encaissements)
      {
        id: "p1",
        numero: "PRO-2026-0001",
        typeDocument: "proforma",
        date: "2026-09-20T10:00:00.000Z",
        clientNom: "C",
        source: "Evenement",
        lignes: [],
        totalTTC: 999999,
        statut: "emise",
      },
      // Facture octobre (exclue du périmètre septembre mais présente au cumul global)
      {
        id: "f3",
        numero: "OKA-2026-0003",
        typeDocument: "facture",
        date: "2026-10-05T10:00:00.000Z",
        clientNom: "D",
        source: "Evenement",
        lignes: [],
        totalTTC: 500000,
        statut: "payee",
      },
    ];

    const bulletins: Partial<BulletinPaie>[] = [
      { id: "b1", periode: "2026-09", statut: "paye", salaireNet: 120000, totalCotisationsSalariales: 10000, irsa: 5000 },
      { id: "b2", periode: "2026-09", statut: "valide", salaireNet: 80000, totalCotisationsSalariales: 5000, irsa: 2000 },
      { id: "b3", periode: "2026-09", statut: "brouillon", salaireNet: 50000, totalCotisationsSalariales: 0, irsa: 0 },
      { id: "b4", periode: "2026-10", statut: "paye", salaireNet: 200000, totalCotisationsSalariales: 0, irsa: 0 },
    ];

    const avances: Partial<AvanceSalaire>[] = [
      { id: "a1", moisConcerne: "2026-09", statut: "approuve", montant: 30000 },
      { id: "a2", moisConcerne: "2026-09", statut: "refuse", montant: 90000 },
      { id: "a3", moisConcerne: "2026-10", statut: "approuve", montant: 50000 },
    ];

    const summary = calculateFinancialSummaryForPeriod({
      factures,
      bulletins: bulletins as BulletinPaie[],
      avances: avances as AvanceSalaire[],
      stockProduits: [],
      selectedMonth: "2026-09",
      isRHActive: true,
    });

    expect(summary.caBySource.Hebergement).toBe(300000);
    expect(summary.caBySource.Evenement).toBe(0); // f3 d'octobre exclu
    expect(summary.totalEntreesPeriod).toBe(340000); // 300k + 40k acompte
    expect(summary.totalEntreesCumulGlobal).toBe(840000); // + 500k octobre
    expect(summary.salairesPayesMois).toBe(120000);
    expect(summary.salairesEngagesMois).toBe(200000); // paye + valide
    expect(summary.salairesBrouillonsMois).toBe(50000);
    expect(summary.avancesDecaisseesMois).toBe(30000);
    expect(summary.totalSortiesRHPeriod).toBe(150000); // 120k payés + 30k avances approuvées
    expect(summary.soldeNetExploitationPeriod).toBe(190000); // 340k - 150k
  });
});
