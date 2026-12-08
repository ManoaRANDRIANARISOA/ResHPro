import { describe, expect, it } from "vitest";
import {
  addDaysToYMD,
  diffNightsYMD,
  formatHotelDate,
  isValidYMD,
  parseHourFromHHmm,
  toHotelStorageISO,
  toHotelYMD,
} from "./hotelDates";
import { isRoomReservedAtHour } from "@/services/firestore/reservations";
import type { Reservation } from "./api";

describe("shared/hotelDates & vue Jour 24h (E21)", () => {
  it("rejette strictement les dates calendaires impossibles (2026-02-31, 2026-13-01, 2026-02-29)", () => {
    expect(isValidYMD("2026-02-31")).toBe(false);
    expect(isValidYMD("2026-13-01")).toBe(false);
    expect(isValidYMD("2026-02-29")).toBe(false);
    expect(isValidYMD("2024-02-29")).toBe(true);
    expect(isValidYMD("2026-10-15")).toBe(true);

    expect(toHotelYMD("2026-02-31")).toBe("");
    expect(toHotelYMD("2026-02-31T00:00:00.000Z")).toBe("");
    expect(addDaysToYMD("2026-02-31", 1)).toBe("");
    expect(toHotelStorageISO("2026-02-31")).toBe("");
  });

  it("ancre toHotelYMD sur UTC+3 sans glissement J-1/J+1 par rapport au fuseau UTC+4 ou UTC-5", () => {
    // Minuit Madagascar UTC+3 le 10 Octobre = 21:00 UTC le 9 Octobre
    const madaMidnightISO = toHotelStorageISO("2026-10-10");
    expect(madaMidnightISO).toBe("2026-10-09T21:00:00.000Z");
    expect(toHotelYMD(madaMidnightISO)).toBe("2026-10-10");
    expect(formatHotelDate(madaMidnightISO)).toBe("10/10/2026");
    expect(diffNightsYMD("2026-10-10", "2026-10-13")).toBe(3);

    // 23:30 Madagascar UTC+3 le 10 Octobre = 20:30 UTC le 10 Octobre (00:30 à Maurice/Réunion UTC+4)
    expect(toHotelYMD("2026-10-10T20:30:00.000Z")).toBe("2026-10-10");
  });

  it("évalue fidèlement les créneaux horaires 24h (arrivée, jour intermédiaire, départ) avec isRoomReservedAtHour", () => {
    const res: Reservation = {
      id: "res-24h",
      type: "hebergement",
      chambreId: "ch-1",
      dateDebut: "2026-10-10T21:00:00.000Z", // 2026-10-11 UTC+3
      dateFin: "2026-10-12T21:00:00.000Z",   // 2026-10-13 UTC+3 (2 nuits)
      statut: "confirmee",
      gracePeriodMinutes: 0,
    };

    expect(parseHourFromHHmm("14:00", 14)).toBe(14);
    expect(parseHourFromHHmm("11:00", 11)).toBe(11);

    // Jour d'arrivée (2026-10-11) : libre avant check-in 14h, occupé à partir de 14h
    expect(isRoomReservedAtHour(res, "ch-1", "2026-10-11", 10, "14:00", "11:00")).toBe(false);
    expect(isRoomReservedAtHour(res, "ch-1", "2026-10-11", 14, "14:00", "11:00")).toBe(true);
    expect(isRoomReservedAtHour(res, "ch-1", "2026-10-11", 23, "14:00", "11:00")).toBe(true);

    // Jour intermédiaire (2026-10-12) : 24h/24 occupé
    expect(isRoomReservedAtHour(res, "ch-1", "2026-10-12", 0, "14:00", "11:00")).toBe(true);
    expect(isRoomReservedAtHour(res, "ch-1", "2026-10-12", 12, "14:00", "11:00")).toBe(true);
    expect(isRoomReservedAtHour(res, "ch-1", "2026-10-12", 23, "14:00", "11:00")).toBe(true);

    // Jour de départ (2026-10-13) : occupé jusqu'à 10h59, libre à partir de 11h
    expect(isRoomReservedAtHour(res, "ch-1", "2026-10-13", 10, "14:00", "11:00")).toBe(true);
    expect(isRoomReservedAtHour(res, "ch-1", "2026-10-13", 11, "14:00", "11:00")).toBe(false);
    expect(isRoomReservedAtHour(res, "ch-1", "2026-10-13", 16, "14:00", "11:00")).toBe(false);
  });
});
