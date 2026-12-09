import { describe, expect, it } from "vitest";
import type { Chambre, ChambreMaintenance, Reservation } from "../api";
import {
  collectStaysRoomLockIds,
  consolidateRoomStays,
  expandStayNightsYMD,
  makeRoomLockId,
  validateReservationStays,
} from "./hebergementAvailability";

function makeRoom(overrides: Partial<Chambre> = {}): Chambre {
  return {
    id: "ch-101",
    numero: "101",
    categorie: "Suite",
    tarif_base: 150000,
    capacite: 2,
    statut: "libre",
    ...overrides,
  };
}

function makeRes(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: "res-existing",
    type: "hebergement",
    chambreId: "ch-101",
    dateDebut: "2026-05-10T00:00:00.000Z",
    dateFin: "2026-05-13T00:00:00.000Z",
    statut: "confirmee",
    gracePeriodMinutes: 0,
    ...overrides,
  };
}

describe("shared/domain/hebergementAvailability — E20 & E26", () => {
  it("développe exactement les nuitées civiles [start, end) et génère les lockIds déterministes", () => {
    const nights = expandStayNightsYMD("2026-05-10T00:00:00.000Z", "2026-05-13T00:00:00.000Z");
    expect(nights).toEqual(["2026-05-10", "2026-05-11", "2026-05-12"]);

    const locks = collectStaysRoomLockIds([
      {
        chambreId: "ch-101",
        dateDebut: "2026-05-10T00:00:00.000Z",
        dateFin: "2026-05-12T00:00:00.000Z",
      },
    ]);
    expect(locks.map((l) => l.lockId)).toEqual([
      makeRoomLockId("ch-101", "2026-05-10"),
      makeRoomLockId("ch-101", "2026-05-11"),
    ]);
  });

  it("détecte un auto-chevauchement interne (ex. extension rétroactive [5,21) vs segment [10,11))", () => {
    const res = validateReservationStays(
      [
        {
          id: "stay-1",
          chambreId: "ch-101",
          dateDebut: "2026-05-05T00:00:00.000Z",
          dateFin: "2026-05-21T00:00:00.000Z",
        },
        {
          id: "stay-2",
          chambreId: "ch-101",
          dateDebut: "2026-05-10T00:00:00.000Z",
          dateFin: "2026-05-11T00:00:00.000Z",
        },
      ],
      [],
      [],
      [makeRoom()]
    );

    expect(res.ok).toBe(false);
    expect(res.errors[0]).toMatch(/Conflit interne/i);
  });

  it("rejette tout chevauchement avec une réservation legacy active, mais ignore annulee et excludeReservationId", () => {
    const legacy = makeRes({ id: "res-legacy", statut: "confirmee" });
    const cancelled = makeRes({
      id: "res-cancelled",
      statut: "annulee",
      dateDebut: "2026-05-20T00:00:00.000Z",
      dateFin: "2026-05-22T00:00:00.000Z",
    });

    // Conflit sur la nuit du 12 mai [12, 14) vs [10, 13)
    const conflict = validateReservationStays(
      [{ chambreId: "ch-101", dateDebut: "2026-05-12", dateFin: "2026-05-14" }],
      [legacy, cancelled],
      [],
      [makeRoom()]
    );
    expect(conflict.ok).toBe(false);
    expect(conflict.errors[0]).toMatch(/déjà réservée/i);

    // Jour du départ (13 mai) autorisé + réservation annulée ignorée
    const checkOutSameDay = validateReservationStays(
      [{ chambreId: "ch-101", dateDebut: "2026-05-13", dateFin: "2026-05-15" }],
      [legacy, cancelled],
      [],
      [makeRoom()]
    );
    expect(checkOutSameDay.ok).toBe(true);

    const allowedWithCancelled = validateReservationStays(
      [{ chambreId: "ch-101", dateDebut: "2026-05-20", dateFin: "2026-05-22" }],
      [legacy, cancelled],
      [],
      [makeRoom()]
    );
    expect(allowedWithCancelled.ok).toBe(true);

    // Auto-exclusion en édition de la réservation elle-même
    const selfEdit = validateReservationStays(
      [{ chambreId: "ch-101", dateDebut: "2026-05-10", dateFin: "2026-05-13" }],
      [legacy],
      [],
      [makeRoom()],
      { excludeReservationId: "res-legacy" }
    );
    expect(selfEdit.ok).toBe(true);
  });

  it("bloque uniquement les dates en maintenance et laisse libres les dates antérieures à une maintenance future (E26)", () => {
    const roomWithLegacyFlag = makeRoom({ statut: "maintenance" });
    const futureMaint: ChambreMaintenance[] = [
      {
        id: "m-1",
        chambreId: "ch-101",
        dateDebut: "2026-06-10",
        dateFin: "2026-06-12",
      },
    ];

    // En mai : doit passer malgré une maintenance planifiée en juin (et malgré room.statut legacy)
    const mayStay = validateReservationStays(
      [{ chambreId: "ch-101", dateDebut: "2026-05-10", dateFin: "2026-05-12" }],
      [],
      futureMaint,
      [roomWithLegacyFlag]
    );
    expect(mayStay.ok).toBe(true);

    // En juin sur [10, 12) : bloqué
    const juneConflict = validateReservationStays(
      [{ chambreId: "ch-101", dateDebut: "2026-06-11", dateFin: "2026-06-13" }],
      [],
      futureMaint,
      [roomWithLegacyFlag]
    );
    expect(juneConflict.ok).toBe(false);
    expect(juneConflict.errors[0]).toMatch(/maintenance/i);
  });

  it("refuse de créer un séjour sur une chambre archivée sauf autorisation explicite", () => {
    const archivedRoom = makeRoom({ archivedAt: "2026-05-01T10:00:00.000Z" });
    const res = validateReservationStays(
      [{ chambreId: "ch-101", dateDebut: "2026-05-10", dateFin: "2026-05-12" }],
      [],
      [],
      [archivedRoom]
    );
    expect(res.ok).toBe(false);
    expect(res.errors[0]).toMatch(/archivée/i);
  });

  it("M13 : consolidateRoomStays fusionne deux segments contigus d'une même chambre sans fusionner des chambres distinctes", () => {
    const consolidated = consolidateRoomStays([
      {
        id: "s2",
        chambreId: "ch-101",
        dateDebut: "2026-05-12",
        dateFin: "2026-05-15",
        nuits: 3,
      },
      {
        id: "s1",
        chambreId: "ch-101",
        dateDebut: "2026-05-10",
        dateFin: "2026-05-12",
        nuits: 2,
      },
      {
        id: "s3",
        chambreId: "ch-102",
        dateDebut: "2026-05-10",
        dateFin: "2026-05-12",
        nuits: 2,
      },
    ]);

    expect(consolidated).toHaveLength(2);
    const ch101 = consolidated.find((s) => s.chambreId === "ch-101")!;
    expect(ch101.dateDebut).toBe("2026-05-10");
    expect(ch101.dateFin).toBe("2026-05-15");
    expect(ch101.nuits).toBe(5);
  });

  it("Lot 5C : ignore les réservations no_show et les séjours individuellement annulés / no_show", () => {
    const existingWithNoShowAndCancelledStay: Reservation[] = [
      {
        id: "res-noshow",
        type: "hebergement",
        clientId: "c1",
        chambreId: "ch-101",
        dateDebut: "2026-05-10",
        dateFin: "2026-05-12",
        statut: "no_show",
        gracePeriodMinutes: 0,
      },
      {
        id: "res-partial-cancel",
        type: "hebergement",
        clientId: "c2",
        chambreId: "ch-101",
        dateDebut: "2026-05-14",
        dateFin: "2026-05-16",
        statut: "confirmee",
        gracePeriodMinutes: 0,
        stays: [
          {
            id: "s-cancel",
            chambreId: "ch-101",
            dateDebut: "2026-05-14",
            dateFin: "2026-05-16",
            nuits: 2,
            statut: "annulee",
          },
          {
            id: "s-keep",
            chambreId: "ch-102",
            dateDebut: "2026-05-14",
            dateFin: "2026-05-16",
            nuits: 2,
            statut: "confirmee",
          },
        ],
      },
    ];

    const onNoShowDates = validateReservationStays(
      [{ chambreId: "ch-101", dateDebut: "2026-05-10", dateFin: "2026-05-12" }],
      existingWithNoShowAndCancelledStay,
      [],
      [makeRoom()]
    );
    expect(onNoShowDates.ok).toBe(true);

    const onCancelledStayDates = validateReservationStays(
      [{ chambreId: "ch-101", dateDebut: "2026-05-14", dateFin: "2026-05-16" }],
      existingWithNoShowAndCancelledStay,
      [],
      [makeRoom()]
    );
    expect(onCancelledStayDates.ok).toBe(true);
  });
});
