import { describe, it, expect } from "vitest";
import {
  findSupersedingOfficialInvoice,
  getReservationRoomInterval,
  isRoomReservedDuring,
  reservationHasRoom,
} from "./reservations";
import type { Reservation, Facture } from "@shared/api";
import {
  doesInvoiceBelongToReservation,
  getReservationStays,
  isOfficialInvoice,
  isProformaDocument,
} from "@shared/api";
import { calculateHebergementInvoiceLines } from "@shared/domain/hebergementBilling";
import { addDays } from "date-fns";

describe("Reservation Interval & Overlap Logic", () => {
  it("correctly identifies 1 night reservation from 2026-09-02 to 2026-09-03", () => {
    const reservation: Reservation = {
      id: "res-1",
      type: "hebergement",
      chambreId: "ch-01",
      dateDebut: "2026-09-02T00:00:00.000Z",
      dateFin: "2026-09-03T00:00:00.000Z",
      statut: "confirmee",
      gracePeriodMinutes: 0,
    };

    expect(reservationHasRoom(reservation, "ch-01")).toBe(true);
    expect(reservationHasRoom(reservation, "ch-02")).toBe(false);

    const { resDebut, resFin, stayStartYMD, stayEndYMD } = getReservationRoomInterval(reservation, "ch-01");
    expect(stayStartYMD).toBe("2026-09-02");
    expect(stayEndYMD).toBe("2026-09-03");

    const day1 = new Date("2026-09-01T00:00:00.000Z");
    const day2 = new Date("2026-09-02T00:00:00.000Z");
    const day3 = new Date("2026-09-03T00:00:00.000Z");
    const day4 = new Date("2026-09-04T00:00:00.000Z");

    // Day 1: cell [Sep 1, Sep 2) -> Not reserved
    expect(isRoomReservedDuring(reservation, "ch-01", day1, day2)).toBe(false);

    // Day 2 (Night of stay): cell [Sep 2, Sep 3) -> RESERVED (Green)
    expect(isRoomReservedDuring(reservation, "ch-01", day2, day3)).toBe(true);

    // Day 3 (Check-out day): cell [Sep 3, Sep 4) -> LIBRE / AVAILABLE (White)
    expect(isRoomReservedDuring(reservation, "ch-01", day3, day4)).toBe(false);
  });

  it("handles reservations with chambresDetails correctly", () => {
    const reservation: Reservation = {
      id: "res-2",
      type: "hebergement",
      chambreIds: ["ch-01", "ch-02"],
      dateDebut: "2026-09-02T00:00:00.000Z",
      dateFin: "2026-09-05T00:00:00.000Z",
      statut: "confirmee",
      gracePeriodMinutes: 0,
      chambresDetails: [
        {
          chambreId: "ch-01",
          dateDebut: "2026-09-02T00:00:00.000Z",
          dateFin: "2026-09-03T00:00:00.000Z", // 1 night
          nuits: 1,
        },
        {
          chambreId: "ch-02",
          dateDebut: "2026-09-02T00:00:00.000Z",
          dateFin: "2026-09-04T00:00:00.000Z", // 2 nights
          nuits: 2,
        },
      ],
    };

    const day2 = new Date("2026-09-02T00:00:00.000Z");
    const day3 = new Date("2026-09-03T00:00:00.000Z");
    const day4 = new Date("2026-09-04T00:00:00.000Z");

    // ch-01: only day 2 reserved
    expect(isRoomReservedDuring(reservation, "ch-01", day2, day3)).toBe(true);
    expect(isRoomReservedDuring(reservation, "ch-01", day3, day4)).toBe(false);

    // ch-02: day 2 and day 3 reserved, day 4 free
    expect(isRoomReservedDuring(reservation, "ch-02", day2, day3)).toBe(true);
    expect(isRoomReservedDuring(reservation, "ch-02", day3, day4)).toBe(true);
    expect(isRoomReservedDuring(reservation, "ch-02", day4, addDays(day4, 1))).toBe(false);
  });

  it("handles fallback to 1 night when dateFin is missing or equal to dateDebut", () => {
    const reservation: Reservation = {
      id: "res-3",
      type: "hebergement",
      chambreId: "ch-01",
      dateDebut: "2026-09-02T00:00:00.000Z",
      dateFin: "2026-09-02T00:00:00.000Z",
      statut: "confirmee",
      gracePeriodMinutes: 0,
    };

    const { resDebut, resFin, stayStartYMD, stayEndYMD } = getReservationRoomInterval(reservation, "ch-01");
    expect(stayStartYMD).toBe("2026-09-02");
    expect(stayEndYMD).toBe("2026-09-03");
  });

  it("ignores cancelled reservations", () => {
    const reservation: Reservation = {
      id: "res-4",
      type: "hebergement",
      chambreId: "ch-01",
      dateDebut: "2026-09-02T00:00:00.000Z",
      dateFin: "2026-09-03T00:00:00.000Z",
      statut: "annulee",
      gracePeriodMinutes: 0,
    };

    const day2 = new Date("2026-09-02T00:00:00.000Z");
    const day3 = new Date("2026-09-03T00:00:00.000Z");

    expect(isRoomReservedDuring(reservation, "ch-01", day2, day3)).toBe(false);
  });
});

import { DEFAULT_HEBERGEMENT_TAXES, HebergementTaxe } from "@shared/tenant";

describe("Hebergement Taxes & Vignettes Defaults and Calculation", () => {
  it("provides valid default taxes (Taxe Communale & Vignette Touristique)", () => {
    expect(DEFAULT_HEBERGEMENT_TAXES).toHaveLength(2);

    const tc = DEFAULT_HEBERGEMENT_TAXES.find((t) => t.id === "taxe_communale");
    expect(tc).toBeDefined();
    expect(tc?.montant).toBe(4000);
    expect(tc?.typeCalcul).toBe("fixe");
    expect(tc?.actif).toBe(true);

    const vt = DEFAULT_HEBERGEMENT_TAXES.find((t) => t.id === "vignette_touristique");
    expect(vt).toBeDefined();
    expect(vt?.montant).toBe(5000);
    expect(vt?.typeCalcul).toBe("par_nuitee");
    expect(vt?.actif).toBe(true);
  });

  it("calculates expected tax amounts via calculateHebergementInvoiceLines for 1 night and multi-night multi-stay", () => {
    const roomsMap = {
      "ch-1": { id: "ch-1", numero: "101", categorie: "Standard", capacite: 2, tarif_base: 100000, statut: "libre" as const },
      "ch-2": { id: "ch-2", numero: "102", categorie: "Standard", capacite: 2, tarif_base: 100000, statut: "libre" as const },
    };

    const result1Night = calculateHebergementInvoiceLines(
      [{ id: "s1", chambreId: "ch-1", dateDebut: "2026-09-02", dateFin: "2026-09-03", tarifBase: 100000 }],
      roomsMap,
      DEFAULT_HEBERGEMENT_TAXES,
      { nbPersonnes: 2 }
    );
    expect(result1Night.taxLines.map((l) => ({ nom: l.description, qte: l.qte, montant: l.qte * l.pu }))).toEqual([
      { nom: "Vignette Touristique (1 nuit)", qte: 1, montant: 5000 },
      { nom: "Taxe Communale", qte: 1, montant: 4000 },
    ]);
    expect(result1Night.taxesTotal).toBe(9000);

    // 3 nights across 2 rooms: Taxe Communale (fixe per_reservation) applied ONLY ONCE (T01)
    const result2Rooms3Nights = calculateHebergementInvoiceLines(
      [
        { id: "s1", chambreId: "ch-1", dateDebut: "2026-09-02", dateFin: "2026-09-05", tarifBase: 100000 },
        { id: "s2", chambreId: "ch-2", dateDebut: "2026-09-02", dateFin: "2026-09-05", tarifBase: 100000 },
      ],
      roomsMap,
      DEFAULT_HEBERGEMENT_TAXES,
      { nbPersonnes: 4 }
    );
    expect(result2Rooms3Nights.taxesTotal).toBe(4000 + 2 * (3 * 5000));
  });
});

describe("Multi-Stays Non-Contiguous Intervals & Proforma Logic", () => {
  it("frees intermediate non-contiguous days for other clients", () => {
    // Client reserves room ch-01 from Oct 10 to Oct 12, then from Oct 20 to Oct 23
    const reservation: Reservation = {
      id: "res-multi-stay",
      type: "hebergement",
      chambreId: "ch-01",
      dateDebut: "2026-10-10T00:00:00.000Z",
      dateFin: "2026-10-23T00:00:00.000Z",
      statut: "confirmee",
      gracePeriodMinutes: 0,
      stays: [
        {
          id: "stay-1",
          chambreId: "ch-01",
          dateDebut: "2026-10-10T00:00:00.000Z",
          dateFin: "2026-10-12T00:00:00.000Z", // 2 nights
          nuits: 2,
        },
        {
          id: "stay-2",
          chambreId: "ch-01",
          dateDebut: "2026-10-20T00:00:00.000Z",
          dateFin: "2026-10-23T00:00:00.000Z", // 3 nights
          nuits: 3,
        },
      ],
    };

    // Stays extracted
    const stays = getReservationStays(reservation);
    expect(stays).toHaveLength(2);
    expect(stays[0].id).toBe("stay-1");
    expect(stays[1].id).toBe("stay-2");

    // Oct 10 to Oct 12: Occupied
    expect(
      isRoomReservedDuring(
        reservation,
        "ch-01",
        new Date("2026-10-10T00:00:00.000Z"),
        new Date("2026-10-11T00:00:00.000Z")
      )
    ).toBe(true);
    expect(
      isRoomReservedDuring(
        reservation,
        "ch-01",
        new Date("2026-10-11T00:00:00.000Z"),
        new Date("2026-10-12T00:00:00.000Z")
      )
    ).toBe(true);

    // Oct 12 check-out to Oct 20 check-in: completely FREE for other clients!
    expect(
      isRoomReservedDuring(
        reservation,
        "ch-01",
        new Date("2026-10-12T00:00:00.000Z"),
        new Date("2026-10-13T00:00:00.000Z")
      )
    ).toBe(false);
    expect(
      isRoomReservedDuring(
        reservation,
        "ch-01",
        new Date("2026-10-15T00:00:00.000Z"),
        new Date("2026-10-18T00:00:00.000Z")
      )
    ).toBe(false);
    expect(
      isRoomReservedDuring(
        reservation,
        "ch-01",
        new Date("2026-10-19T00:00:00.000Z"),
        new Date("2026-10-20T00:00:00.000Z")
      )
    ).toBe(false);

    // Oct 20 to Oct 23: Occupied
    expect(
      isRoomReservedDuring(
        reservation,
        "ch-01",
        new Date("2026-10-20T00:00:00.000Z"),
        new Date("2026-10-21T00:00:00.000Z")
      )
    ).toBe(true);
    expect(
      isRoomReservedDuring(
        reservation,
        "ch-01",
        new Date("2026-10-22T00:00:00.000Z"),
        new Date("2026-10-23T00:00:00.000Z")
      )
    ).toBe(true);

    // Oct 23 check-out onwards: FREE
    expect(
      isRoomReservedDuring(
        reservation,
        "ch-01",
        new Date("2026-10-23T00:00:00.000Z"),
        new Date("2026-10-24T00:00:00.000Z")
      )
    ).toBe(false);
  });

  it("transparently synthesizes stays for legacy reservations without stays array", () => {
    const legacyReservation: Reservation = {
      id: "res-legacy",
      type: "hebergement",
      chambreId: "ch-05",
      dateDebut: "2026-11-01T00:00:00.000Z",
      dateFin: "2026-11-04T00:00:00.000Z",
      statut: "confirmee",
      gracePeriodMinutes: 0,
    };

    const stays = getReservationStays(legacyReservation);
    expect(stays).toHaveLength(1);
    expect(stays[0].chambreId).toBe("ch-05");
    expect(stays[0].dateDebut).toBe("2026-11-01T00:00:00.000Z");
    expect(stays[0].dateFin).toBe("2026-11-04T00:00:00.000Z");
    expect(stays[0].nuits).toBe(3);
  });

  it("correctly identifies proforma / devis vs official invoices", () => {
    expect(isProformaDocument({ typeDocument: "proforma" } as any)).toBe(true);
    expect(isProformaDocument({ typeDocument: "devis" } as any)).toBe(true);
    expect(isProformaDocument({ typeDocument: "facture" } as any)).toBe(false);
    expect(isProformaDocument({} as any)).toBe(false);
  });

  it("strictly isolates linked invoices to their own reservation via doesInvoiceBelongToReservation even if stayIds overlap", () => {
    const resA: Reservation = { id: "res-A", type: "hebergement", dateDebut: "2026-10-01", dateFin: "2026-10-02", chambreId: "c1", stays: [{ id: "stay_1", chambreId: "c1", dateDebut: "2026-10-01", dateFin: "2026-10-02", nuits: 1 }] } as any;
    const resB: Reservation = { id: "res-B", type: "hebergement", dateDebut: "2026-10-05", dateFin: "2026-10-06", chambreId: "c2", stays: [{ id: "stay_1", chambreId: "c2", dateDebut: "2026-10-05", dateFin: "2026-10-06", nuits: 1 }] } as any;

    const invoiceForResA: Facture = { id: "inv-A", numero: "OKA-1", date: "2026-10-01", reservationId: "res-A", stayIds: ["stay_1"], clientNom: "A", source: "Hebergement", lignes: [], totalTTC: 1000, statut: "emise" };
    const invoiceForResB: Facture = { id: "inv-B", numero: "OKA-2", date: "2026-10-05", reservationId: "res-B", stayIds: ["stay_1"], clientNom: "B", source: "Hebergement", lignes: [], totalTTC: 1000, statut: "emise" };

    const allFactures = [invoiceForResA, invoiceForResB];

    const linkedForA = allFactures.filter((f) => doesInvoiceBelongToReservation(f, resA));
    expect(linkedForA).toHaveLength(1);
    expect(linkedForA[0].id).toBe("inv-A");

    const linkedForB = allFactures.filter((f) => doesInvoiceBelongToReservation(f, resB));
    expect(linkedForB).toHaveLength(1);
    expect(linkedForB[0].id).toBe("inv-B");
  });

  it("n'annule pas la proforma du Séjour 2 quand seul le Séjour 1 possède une facture officielle (reservations.ts:659)", () => {
    const officialStay1: Facture = {
      id: "fac-s1",
      numero: "OKA-2026-0100",
      typeDocument: "facture",
      date: "2026-11-01",
      reservationId: "res-multi",
      stayIds: ["stay-1"],
      clientNom: "Client",
      source: "Hebergement",
      lignes: [],
      totalTTC: 100000,
      statut: "emise",
    };
    const proformaStay1: Facture = {
      id: "pro-s1",
      numero: "PRO-2026-0098",
      typeDocument: "proforma",
      date: "2026-10-30",
      reservationId: "res-multi",
      stayIds: ["stay-1"],
      clientNom: "Client",
      source: "Hebergement",
      lignes: [],
      totalTTC: 100000,
      statut: "emise",
    };
    const proformaStay2: Facture = {
      id: "pro-s2",
      numero: "PRO-2026-0099",
      typeDocument: "proforma",
      date: "2026-10-30",
      reservationId: "res-multi",
      stayIds: ["stay-2"],
      clientNom: "Client",
      source: "Hebergement",
      lignes: [],
      totalTTC: 150000,
      statut: "emise",
    };

    expect(findSupersedingOfficialInvoice(proformaStay1, [officialStay1, proformaStay1, proformaStay2])?.id).toBe("fac-s1");
    expect(findSupersedingOfficialInvoice(proformaStay2, [officialStay1, proformaStay1, proformaStay2])).toBeUndefined();
    expect(isOfficialInvoice(officialStay1)).toBe(true);
  });
});

