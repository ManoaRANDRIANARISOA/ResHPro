import { describe, expect, it } from "vitest";
import {
  doesInvoiceBelongToReservation,
  generateUniqueStayId,
  getActiveProforma,
  getReservationStays,
  getStayActiveProforma,
  getStayOfficialInvoice,
  hasDefinitiveInvoice,
  isReservationUninvoiced,
  type Facture,
  type Reservation,
} from "./api";

describe("shared/api — Rapprochement Facture ↔ Séjour & billingMode (E09, ADR-001, ADR-003)", () => {
  it("évite toute collision sur un ID séjour identique (stay_1) entre deux dossiers distincts A et B (E09)", () => {
    const resA: Reservation = {
      id: "res-A",
      type: "hebergement",
      dateDebut: "2026-10-01T00:00:00.000Z",
      dateFin: "2026-10-03T00:00:00.000Z",
      statut: "confirmee",
      gracePeriodMinutes: 0,
      stays: [
        {
          id: "stay_1",
          chambreId: "ch-1",
          dateDebut: "2026-10-01T00:00:00.000Z",
          dateFin: "2026-10-03T00:00:00.000Z",
          nuits: 2,
        },
      ],
    };
    const resB: Reservation = {
      id: "res-B",
      type: "hebergement",
      dateDebut: "2026-10-10T00:00:00.000Z",
      dateFin: "2026-10-12T00:00:00.000Z",
      statut: "confirmee",
      gracePeriodMinutes: 0,
      stays: [
        {
          id: "stay_1",
          chambreId: "ch-2",
          dateDebut: "2026-10-10T00:00:00.000Z",
          dateFin: "2026-10-12T00:00:00.000Z",
          nuits: 2,
        },
      ],
    };

    const invB: Facture = {
      id: "fac-B",
      numero: "OKA-2026-0010",
      typeDocument: "facture",
      date: "2026-10-10",
      reservationId: "res-B",
      stayIds: ["stay_1"],
      clientNom: "Client B",
      source: "Hebergement",
      lignes: [],
      totalTTC: 100000,
      statut: "emise",
    };

    const proB: Facture = {
      id: "pro-B",
      numero: "PRO-2026-0010",
      typeDocument: "proforma",
      date: "2026-10-10",
      reservationId: "res-B",
      stayIds: ["stay_1"],
      clientNom: "Client B",
      source: "Hebergement",
      lignes: [],
      totalTTC: 100000,
      statut: "emise",
    };

    // invB/proB ne doivent JAMAIS matcher resA malgré stay_1 identique
    expect(doesInvoiceBelongToReservation(invB, resA)).toBe(false);
    expect(getStayOfficialInvoice(resA, "stay_1", [invB])).toBeUndefined();
    expect(getStayActiveProforma(resA, "stay_1", [proB])).toBeUndefined();
    expect(hasDefinitiveInvoice(resA, [invB])).toBe(false);
    expect(getActiveProforma(resA, [proB])).toBeUndefined();
    expect(isReservationUninvoiced(resA, [invB])).toBe(true);

    // En revanche resB est bien facturée
    expect(doesInvoiceBelongToReservation(invB, resB)).toBe(true);
    expect(getStayOfficialInvoice(resB, "stay_1", [invB])?.id).toBe("fac-B");
    expect(getStayActiveProforma(resB, "stay_1", [proB])?.id).toBe("pro-B");
    expect(hasDefinitiveInvoice(resB, [invB])).toBe(true);
    expect(isReservationUninvoiced(resB, [invB])).toBe(false);
  });

  it("supporte per_stay (défaut Oka Lodge) vs per_reservation pour les dossiers multi-séjours", () => {
    const multiStayRes: Reservation = {
      id: "res-multi",
      type: "hebergement",
      dateDebut: "2026-11-01T00:00:00.000Z",
      dateFin: "2026-11-05T00:00:00.000Z",
      statut: "confirmee",
      gracePeriodMinutes: 0,
      stays: [
        {
          id: "s1",
          chambreId: "ch-1",
          dateDebut: "2026-11-01T00:00:00.000Z",
          dateFin: "2026-11-03T00:00:00.000Z",
          nuits: 2,
          statut: "confirmee",
        },
        {
          id: "s2",
          chambreId: "ch-2",
          dateDebut: "2026-11-01T00:00:00.000Z",
          dateFin: "2026-11-05T00:00:00.000Z",
          nuits: 4,
          statut: "confirmee",
        },
        {
          id: "s3-annule",
          chambreId: "ch-3",
          dateDebut: "2026-11-01T00:00:00.000Z",
          dateFin: "2026-11-02T00:00:00.000Z",
          nuits: 1,
          statut: "annulee",
        },
      ],
    };

    const facS1Only: Facture = {
      id: "fac-1",
      numero: "OKA-2026-0020",
      typeDocument: "facture",
      date: "2026-11-01",
      reservationId: "res-multi",
      stayIds: ["s1"],
      clientNom: "Client Multi",
      source: "Hebergement",
      lignes: [],
      totalTTC: 120000,
      statut: "emise",
    };

    // Facturation partielle (seul s1 facturé, s2 encore actif non facturé)
    expect(getStayOfficialInvoice(multiStayRes, "s1", [facS1Only])?.id).toBe("fac-1");
    expect(getStayOfficialInvoice(multiStayRes, "s2", [facS1Only])).toBeUndefined();
    expect(hasDefinitiveInvoice(multiStayRes, [facS1Only], "per_stay")).toBe(false);
    expect(isReservationUninvoiced(multiStayRes, [facS1Only], "per_stay")).toBe(true);

    // En mode per_reservation, 1 facture officielle suffit à solder le dossier
    expect(hasDefinitiveInvoice(multiStayRes, [facS1Only], "per_reservation")).toBe(true);
    expect(isReservationUninvoiced(multiStayRes, [facS1Only], "per_reservation")).toBe(false);

    // Quand s2 est aussi facturé, s3-annule est ignoré -> dossier entièrement facturé
    const facS2: Facture = {
      ...facS1Only,
      id: "fac-2",
      numero: "OKA-2026-0021",
      stayIds: ["s2"],
    };
    expect(hasDefinitiveInvoice(multiStayRes, [facS1Only, facS2], "per_stay")).toBe(true);
    expect(isReservationUninvoiced(multiStayRes, [facS1Only, facS2], "per_stay")).toBe(false);
  });

  it("préserve 100% des documents historiques Oka Lodge (sans stays, sans typeDocument, sans stayIds, ou PRO-...)", () => {
    const legacyRes: Reservation = {
      id: "res-oka-199",
      type: "hebergement",
      chambreId: "B1",
      dateDebut: "2026-03-10T21:00:00.000Z",
      dateFin: "2026-03-12T21:00:00.000Z",
      statut: "arrivee",
      gracePeriodMinutes: 0,
    };

    const stays = getReservationStays(legacyRes);
    expect(stays).toHaveLength(1);
    const synthesizedId = stays[0].id;

    // Facture historique sans typeDocument ni stayIds
    const legacyOfficial: Facture = {
      id: "fac-oka-legacy",
      numero: "OKA-2026-0005",
      date: "2026-03-10",
      reservationId: "res-oka-199",
      clientNom: "Client Historique",
      source: "Hebergement",
      lignes: [],
      totalTTC: 200000,
      statut: "payee",
    };

    expect(getStayOfficialInvoice(legacyRes, synthesizedId, [legacyOfficial])?.id).toBe(
      "fac-oka-legacy"
    );
    expect(hasDefinitiveInvoice(legacyRes, [legacyOfficial], "per_stay")).toBe(true);
    expect(isReservationUninvoiced(legacyRes, [legacyOfficial], "per_stay")).toBe(false);

    // Proforma historique sans typeDocument identifiée uniquement par PRO-...
    const legacyProforma: Facture = {
      id: "pro-oka-legacy",
      numero: "PRO-2026-0005",
      date: "2026-03-09",
      reservationId: "res-oka-199",
      clientNom: "Client Historique",
      source: "Hebergement",
      lignes: [],
      totalTTC: 200000,
      statut: "emise",
    };

    expect(getStayOfficialInvoice(legacyRes, synthesizedId, [legacyProforma])).toBeUndefined();
    expect(getStayActiveProforma(legacyRes, synthesizedId, [legacyProforma])?.id).toBe(
      "pro-oka-legacy"
    );
    expect(getActiveProforma(legacyRes, [legacyProforma])?.id).toBe("pro-oka-legacy");
    expect(hasDefinitiveInvoice(legacyRes, [legacyProforma], "per_stay")).toBe(false);
  });

  it("génère des identifiants uniques pour les nouveaux séjours", () => {
    const a = generateUniqueStayId();
    const b = generateUniqueStayId();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThan(6);
  });
});
