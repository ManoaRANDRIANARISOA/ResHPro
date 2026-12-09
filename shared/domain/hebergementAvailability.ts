import {
  Chambre,
  ChambreMaintenance,
  Reservation,
  Stay,
  getReservationStays,
  isRoomInMaintenanceDuring,
} from "../api";
import { addDaysToYMD, diffNightsYMD, isValidYMD, toHotelYMD } from "../hotelDates";

export interface CandidateStayInput {
  id?: string;
  chambreId: string;
  dateDebut: string | Date;
  dateFin?: string | Date;
}

export interface RoomLockDescriptor {
  lockId: string;
  chambreId: string;
  nightYMD: string;
}

export interface StayValidationResult {
  ok: boolean;
  errors: string[];
}

/**
 * Génère l'identifiant déterministe d'un verrou de disponibilité par chambre et par nuit civile.
 */
export function makeRoomLockId(chambreId: string, nightYMD: string): string {
  return `${chambreId}_${nightYMD}`;
}

/**
 * Développe un intervalle civil [dateDebut, dateFin) en liste ordonnée de nuitées YYYY-MM-DD (UTC+3).
 * Si dateFin est absent ou <= dateDebut, considère au minimum 1 nuitée.
 */
export function expandStayNightsYMD(
  dateDebut: string | Date,
  dateFin?: string | Date
): string[] {
  const startYMD = toHotelYMD(dateDebut);
  if (!isValidYMD(startYMD)) return [];

  const rawEndYMD = dateFin ? toHotelYMD(dateFin) : "";
  const endYMD =
    isValidYMD(rawEndYMD) && rawEndYMD > startYMD
      ? rawEndYMD
      : addDaysToYMD(startYMD, 1);

  const nights: string[] = [];
  let cur = startYMD;
  while (cur < endYMD && nights.length < 3660) {
    nights.push(cur);
    cur = addDaysToYMD(cur, 1);
  }
  return nights;
}

/**
 * Collecte tous les descripteurs de verrous roomLocks uniques couverts par une liste de séjours.
 */
export function collectStaysRoomLockIds(
  stays: Array<Pick<CandidateStayInput, "chambreId" | "dateDebut" | "dateFin">>
): RoomLockDescriptor[] {
  const seen = new Set<string>();
  const locks: RoomLockDescriptor[] = [];

  for (const stay of stays) {
    if (!stay.chambreId) continue;
    const nights = expandStayNightsYMD(stay.dateDebut, stay.dateFin);
    for (const nightYMD of nights) {
      const lockId = makeRoomLockId(stay.chambreId, nightYMD);
      if (!seen.has(lockId)) {
        seen.add(lockId);
        locks.push({ lockId, chambreId: stay.chambreId, nightYMD });
      }
    }
  }

  return locks;
}

function getNormalizedStayRange(
  dateDebut: string | Date,
  dateFin?: string | Date
): { startYMD: string; endYMD: string; nights: string[] } | null {
  const nights = expandStayNightsYMD(dateDebut, dateFin);
  if (nights.length === 0) return null;
  const startYMD = nights[0];
  const endYMD = addDaysToYMD(nights[nights.length - 1], 1);
  return { startYMD, endYMD, nights };
}

/**
 * Valide un ensemble de séjours candidats contre :
 * 1. Les chevauchements internes (segments d'une même réservation)
 * 2. Les réservations actives existantes (y compris legacy sans roomLocks)
 * 3. Les fenêtres de maintenance datées ou statut legacy de la chambre
 * 4. L'archivage éventuel de la chambre
 */
export function validateReservationStays(
  candidateStays: CandidateStayInput[],
  existingReservations: Reservation[] | undefined | null,
  maintenances: ChambreMaintenance[] | undefined | null,
  rooms: Chambre[] | undefined | null,
  options?: {
    excludeReservationId?: string;
    allowArchivedRooms?: boolean;
  }
): StayValidationResult {
  const errors: string[] = [];

  if (!candidateStays || candidateStays.length === 0) {
    return { ok: false, errors: ["Au moins un séjour valide doit être sélectionné."] };
  }

  const roomsById = new Map<string, Chambre>();
  for (const r of rooms || []) {
    roomsById.set(r.id, r);
  }

  const seenInternalNights = new Set<string>();
  const activeReservations = (existingReservations || []).filter(
    (r) =>
      r.type === "hebergement" &&
      r.statut !== "annulee" &&
      r.statut !== "no_show" &&
      r.id !== options?.excludeReservationId
  );

  for (const stay of candidateStays) {
    if (!stay.chambreId) {
      errors.push("Chambre manquante sur l'un des séjours.");
      continue;
    }

    const room = roomsById.get(stay.chambreId);
    const roomLabel = room?.numero || stay.chambreId;

    if (!options?.allowArchivedRooms && room?.archivedAt) {
      errors.push(`La chambre ${roomLabel} est archivée et ne peut plus recevoir de réservation.`);
    }

    const range = getNormalizedStayRange(stay.dateDebut, stay.dateFin);
    if (!range) {
      errors.push(`Dates de séjour invalides pour la chambre ${roomLabel}.`);
      continue;
    }

    // 1. Auto-chevauchement interne (ex: deux segments sur la même chambre/nuitée)
    let internalConflictNight: string | null = null;
    for (const night of range.nights) {
      const lockKey = makeRoomLockId(stay.chambreId, night);
      if (seenInternalNights.has(lockKey)) {
        if (!internalConflictNight) internalConflictNight = night;
      } else {
        seenInternalNights.add(lockKey);
      }
    }
    if (internalConflictNight) {
      errors.push(
        `Conflit interne entre segments sur la chambre ${roomLabel} (nuit du ${internalConflictNight}).`
      );
    }

    // 2. Chevauchement avec une réservation active existante (inclut legacy sans roomLocks)
    const conflictingRes = activeReservations.find((res) => {
      const existingStays = getReservationStays(res);
      return existingStays.some((es: Stay) => {
        if (es.statut === "annulee" || es.statut === "no_show") return false;
        if (es.chambreId !== stay.chambreId) return false;
        const exRange = getNormalizedStayRange(es.dateDebut, es.dateFin);
        if (!exRange) return false;
        return range.startYMD < exRange.endYMD && range.endYMD > exRange.startYMD;
      });
    });

    if (conflictingRes) {
      errors.push(
        `La chambre ${roomLabel} est déjà réservée sur la période du ${range.startYMD} au ${range.endYMD}.`
      );
    }

    // 3. Maintenance planifiée ou legacy sur la période
    const roomForCheck: Pick<Chambre, "id" | "statut"> = room || {
      id: stay.chambreId,
      statut: "libre",
    };
    if (
      isRoomInMaintenanceDuring(roomForCheck, maintenances || [], range.startYMD, range.endYMD)
    ) {
      errors.push(
        `La chambre ${roomLabel} est en maintenance sur la période du ${range.startYMD} au ${range.endYMD}.`
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
  };
}

export function assertReservationStaysValid(
  candidateStays: CandidateStayInput[],
  existingReservations: Reservation[] | undefined | null,
  maintenances: ChambreMaintenance[] | undefined | null,
  rooms: Chambre[] | undefined | null,
  options?: {
    excludeReservationId?: string;
    allowArchivedRooms?: boolean;
  }
): void {
  const result = validateReservationStays(
    candidateStays,
    existingReservations,
    maintenances,
    rooms,
    options
  );
  if (!result.ok) {
    throw new Error(result.errors[0]);
  }
}

/**
 * Fusionne les segments de séjours consécutifs d'une même chambre (M13).
 */
export function consolidateRoomStays(stays: Stay[]): Stay[] {
  if (!stays || stays.length <= 1) return stays || [];

  const sorted = [...stays].sort((a, b) => {
    if (a.chambreId !== b.chambreId) return a.chambreId.localeCompare(b.chambreId);
    return toHotelYMD(a.dateDebut).localeCompare(toHotelYMD(b.dateDebut));
  });

  const merged: Stay[] = [];
  for (const s of sorted) {
    const last = merged[merged.length - 1];
    if (
      last &&
      last.chambreId === s.chambreId &&
      toHotelYMD(last.dateFin) === toHotelYMD(s.dateDebut)
    ) {
      last.dateFin = s.dateFin;
      last.nuits = diffNightsYMD(toHotelYMD(last.dateDebut), toHotelYMD(last.dateFin));
    } else {
      merged.push({ ...s });
    }
  }

  return merged;
}
