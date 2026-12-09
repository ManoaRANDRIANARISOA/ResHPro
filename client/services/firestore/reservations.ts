import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Reservation, Stay, Chambre, ChambreMaintenance, getReservationStays, isProformaDocument, isOfficialInvoice, type Facture } from "@shared/api";
import { toHotelYMD, addDaysToYMD, parseHotelYMDToNoon, isValidYMD, parseHourFromHHmm } from "@shared/hotelDates";
import { calculateHebergementInvoiceLines } from "@shared/domain/hebergementBilling";
import { assertReservationStaysValid, collectStaysRoomLockIds } from "@shared/domain/hebergementAvailability";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import { fetchCollection, createDoc, updateTenantDoc, deleteTenantDoc, getTenantCollection, getTenantDoc, cleanData } from "./utils";
import { limit, QueryConstraint, where, runTransaction, doc } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useCreateFacture, resolveCounterDescriptor } from "./factures";
import { eachDayOfInterval, addDays } from "date-fns";
import { fetchDoc } from "./utils";
import { TenantConfig, DEFAULT_HEBERGEMENT_TAXES, HebergementTaxe } from "@shared/tenant";

export const reservationsKeys = {
  all: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "reservations"),
  restaurant: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "reservations", "restaurant"),
  hebergement: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "reservations", "hebergement"),
  today: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "reservations", "today"),
};

/**
 * Vérifie si une réservation concerne la chambre spécifiée
 */
export function reservationHasRoom(r: Reservation, roomId: string): boolean {
  if (r.type !== "hebergement") return false;
  const stays = getReservationStays(r);
  return stays.some((s) => s.chambreId === roomId);
}

/**
 * Calcule l'intervalle réel [resDebut, resFin) pour une chambre donnée au sein d'une réservation.
 * Prend en charge les séjours multiples et les dates spécifiques par séjour,
 * de manière strictement ancrée sur le calendrier civil de Madagascar (UTC+3).
 */
export function getReservationRoomInterval(
  r: Reservation,
  roomId?: string,
  dateRef?: Date
): { resDebut: Date; resFin: Date; stayStartYMD: string; stayEndYMD: string; stay?: Stay } {
  const stays = getReservationStays(r);
  let matchingStay: Stay | undefined;

  const dateRefYMD = dateRef ? toHotelYMD(dateRef) : undefined;

  if (roomId && dateRefYMD) {
    matchingStay = stays.find((s) => {
      if (s.chambreId !== roomId) return false;
      const startYMD = toHotelYMD(s.dateDebut);
      let endYMD = toHotelYMD(s.dateFin);
      if (!endYMD || endYMD <= startYMD) endYMD = addDaysToYMD(startYMD, 1);
      return dateRefYMD >= startYMD && dateRefYMD < endYMD;
    });
  }

  if (!matchingStay && roomId) {
    matchingStay = stays.find((s) => s.chambreId === roomId);
  }

  if (!matchingStay) {
    matchingStay = stays[0];
  }

  if (matchingStay) {
    const startYMD = toHotelYMD(matchingStay.dateDebut);
    let endYMD = toHotelYMD(matchingStay.dateFin);
    if (!endYMD || endYMD <= startYMD) endYMD = addDaysToYMD(startYMD, 1);
    const resDebut = parseHotelYMDToNoon(startYMD);
    const resFin = parseHotelYMDToNoon(endYMD);
    return { resDebut, resFin, stayStartYMD: startYMD, stayEndYMD: endYMD, stay: matchingStay };
  }

  const startYMD = toHotelYMD(r.dateDebut);
  let endYMD = toHotelYMD(r.dateFin);
  if (!endYMD || endYMD <= startYMD) endYMD = addDaysToYMD(startYMD, 1);
  const resDebut = parseHotelYMDToNoon(startYMD);
  const resFin = parseHotelYMDToNoon(endYMD);
  return { resDebut, resFin, stayStartYMD: startYMD, stayEndYMD: endYMD };
}

/**
 * Détermine si une chambre est réservée pendant l'intervalle [dStart, dEnd).
 * Pour une réservation multi-séjours, chaque séjour est évalué individuellement.
 * Les jours intermédiaires entre séjours non contigus restent libres.
 * Conforme aux standards PMS : le jour de départ (check-out) est libéré pour le prochain client.
 */
export function isRoomReservedDuring(
  r: Reservation,
  roomId: string,
  dStart: Date | string,
  dEnd: Date | string
): boolean {
  if (r.statut === "annulee" || (r as any).statut === "no_show") return false;
  const stays = getReservationStays(r);
  const targetStartYMD = toHotelYMD(dStart);
  const targetEndYMD = toHotelYMD(dEnd);
  const isSingleDayCell = targetEndYMD === addDaysToYMD(targetStartYMD, 1);

  return stays.some((s) => {
    if (s.statut === "annulee" || s.statut === "no_show") return false;
    if (s.chambreId !== roomId) return false;
    const sStartYMD = toHotelYMD(s.dateDebut);
    let sEndYMD = toHotelYMD(s.dateFin);
    if (!sEndYMD || sEndYMD <= sStartYMD) {
      sEndYMD = addDaysToYMD(sStartYMD, 1);
    }
    if (isSingleDayCell) {
      return targetStartYMD >= sStartYMD && targetStartYMD < sEndYMD;
    }
    return sStartYMD < targetEndYMD && sEndYMD > targetStartYMD;
  });
}

/**
 * Prédicat horaire dédié à la vue Jour 24h (E21).
 * - Nuit intermédiaire : occupée 24h/24 (0..23)
 * - Jour d'arrivée : occupée à partir de checkInHour (défaut 14h)
 * - Jour de départ : occupée strictement avant checkOutHour (défaut 11h)
 */
export function isRoomReservedAtHour(
  r: Reservation,
  roomId: string,
  dateYMD: string,
  hour: number,
  checkInHour?: string,
  checkOutHour?: string
): boolean {
  if (!isValidYMD(dateYMD)) return false;
  if (r.statut === "annulee" || r.statut === "no_show") return false;

  const inHour = parseHourFromHHmm(checkInHour, 14);
  const outHour = parseHourFromHHmm(checkOutHour, 11);

  return getReservationStays(r).some((s) => {
    if (s.statut === "annulee" || s.statut === "no_show") return false;
    if (s.chambreId !== roomId) return false;
    const sStartYMD = toHotelYMD(s.dateDebut);
    if (!sStartYMD) return false;
    let sEndYMD = toHotelYMD(s.dateFin);
    if (!sEndYMD || sEndYMD <= sStartYMD) {
      sEndYMD = addDaysToYMD(sStartYMD, 1);
    }

    if (dateYMD > sStartYMD && dateYMD < sEndYMD) {
      return true;
    }
    if (dateYMD === sStartYMD) {
      return hour >= inHour;
    }
    if (dateYMD === sEndYMD) {
      return hour < outHour;
    }
    return false;
  });
}

export function useRestoReservations() {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useQuery({
    queryKey: reservationsKeys.restaurant(tenantId, user?.uid),
    queryFn: async () => {
      if (!tenantId) return [];
      return fetchCollection<Reservation>(tenantId, "reservations", where("type", "==", "restaurant"));
    },
    enabled: !!tenantId,
  });
}

export function useHebergementReservations(options?: {
  dateFromISO?: string;
  dateToISO?: string;
  limitCount?: number;
}) {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  const hasFilter = Boolean(options?.dateFromISO || options?.dateToISO || options?.limitCount);
  return useQuery({
    queryKey: hasFilter
      ? [
          ...reservationsKeys.hebergement(tenantId, user?.uid),
          options?.dateFromISO || "",
          options?.dateToISO || "",
          String(options?.limitCount ?? ""),
        ]
      : reservationsKeys.hebergement(tenantId, user?.uid),
    queryFn: async () => {
      if (!tenantId) return [];
      const constraints: QueryConstraint[] = [where("type", "==", "hebergement")];
      if (options?.dateFromISO) constraints.push(where("dateDebut", ">=", options.dateFromISO));
      if (options?.dateToISO) constraints.push(where("dateDebut", "<=", options.dateToISO));
      if (options?.limitCount) constraints.push(limit(options.limitCount));
      return fetchCollection<Reservation>(tenantId, "reservations", ...constraints);
    },
    enabled: !!tenantId,
  });
}

/**
 * Charge les réservations restaurant du jour (UTC+3) via une requête bornée
 * ±1 jour sur l'index composite `(type, dateDebut)` pour limiter les lectures Spark (M15).
 */
export async function fetchTodayRestoReservations(
  tenantId: string,
  now: Date = new Date()
): Promise<Reservation[]> {
  const todayYMD = toHotelYMD(now);
  const startYMD = addDaysToYMD(todayYMD, -1);
  const endYMD = addDaysToYMD(todayYMD, 2);
  const startISO = `${startYMD}T00:00:00.000Z`;
  const endISO = `${endYMD}T23:59:59.999Z`;

  const bounded = await fetchCollection<Reservation>(
    tenantId,
    "reservations",
    where("type", "==", "restaurant"),
    where("dateDebut", ">=", startISO),
    where("dateDebut", "<=", endISO)
  );
  return bounded.filter((r) => toHotelYMD(r.dateDebut) === todayYMD);
}

export function useTodayRestoReservations() {
  const { tenantId } = useTenant();
  const { user } = useAuth();

  return useQuery({
    queryKey: reservationsKeys.today(tenantId, user?.uid),
    queryFn: async () => {
      if (!tenantId) return [];
      return fetchTodayRestoReservations(tenantId);
    },
    enabled: !!tenantId,
  });
}

export function useCreateRestoReservation() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Pick<Reservation, "clientId" | "dateDebut" | "heure" | "nbPersonnes" | "tableId">) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const dateYMD = toHotelYMD(payload.dateDebut);
      const r: any = {
        type: "restaurant",
        statut: "confirmee",
        gracePeriodMinutes: 15,
        ...payload,
        dateYMD,
        moisYMD: dateYMD.slice(0, 7),
      };
      return createDoc<Reservation>(tenantId, "reservations", r);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: reservationsKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "tables") });
    },
  });
}

export function useUpdateRestoReservation() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Partial<Reservation> & { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const { id, ...data } = payload;
      await updateTenantDoc(tenantId, "reservations", id, data);
      return { id, ...data };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: reservationsKeys.all(tenantId, user?.uid) }),
  });
}

export function useDeleteRestoReservation() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      await deleteTenantDoc(tenantId, "reservations", id);
      return true;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: reservationsKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "tables") });
    },
  });
}

export async function generateHebergementInvoice(
  tenantId: string,
  reservation: Reservation,
  options?: {
    stayIds?: string[];
    typeDocument?: "proforma" | "facture" | "devis";
  }
) {
  try {
    const allStays = getReservationStays(reservation);
    const targetedStays =
      options?.stayIds && options.stayIds.length > 0
        ? allStays.filter((s) => options.stayIds!.includes(s.id))
        : allStays;

    const cli = reservation.clientId
      ? await fetchDoc<any>(tenantId, "clients", reservation.clientId)
      : null;
    const configDoc = await fetchDoc<TenantConfig>(tenantId, "config", "main");

    const roomsMap: Record<string, Chambre> = {};
    await Promise.all(
      Array.from(new Set(targetedStays.map((s) => s.chambreId).filter(Boolean))).map(async (chId) => {
        try {
          const rDoc = await fetchDoc<Chambre>(tenantId, "chambres", chId);
          if (rDoc) roomsMap[chId] = rDoc;
        } catch {}
      })
    );

    const taxesList: HebergementTaxe[] =
      configDoc?.hebergementTaxes && configDoc.hebergementTaxes.length > 0
        ? configDoc.hebergementTaxes
        : DEFAULT_HEBERGEMENT_TAXES;

    const { total, lignes } = calculateHebergementInvoiceLines(
      targetedStays,
      roomsMap,
      taxesList,
      reservation
    );

    const docType = options?.typeDocument || (reservation as any).typeDocument || "proforma";
    const targetedStayIds = targetedStays.map((s) => s.id);

    // 1. Détection ciblée des documents existants pour cette réservation afin d'éviter tout téléchargement massif
    const facturesByRes = await fetchCollection<any>(tenantId, "factures", where("reservationId", "==", reservation.id));
    const stayInvoiceIds = allStays
      .map((s) => s.invoiceId)
      .filter((invId): invId is string => typeof invId === "string" && invId.length > 0);
    let extraFactures: any[] = [];
    if (stayInvoiceIds.length > 0) {
      const fetched = await Promise.all(
        stayInvoiceIds.map((invId) => fetchDoc<any>(tenantId, "factures", invId))
      );
      extraFactures = fetched.filter(Boolean);
    }
    const allFacturesMap = new Map<string, any>();
    facturesByRes.forEach((f) => allFacturesMap.set(f.id, f));
    extraFactures.forEach((f) => allFacturesMap.set(f.id, f));
    const allFactures = Array.from(allFacturesMap.values());

    const isPartialStayBilling = Boolean(
      options?.stayIds &&
      options.stayIds.length > 0 &&
      options.stayIds.length < allStays.length
    );

    const linkedFactures = allFactures.filter((f) => {
      // Une facture ne peut être liée QUE si elle appartient STRICTEMENT à cette réservation
      const belongsToThisRes =
        f.reservationId === reservation.id ||
        f.reservationIds?.includes(reservation.id) ||
        allStays.some((s) => s.invoiceId === f.id && (f.reservationId === reservation.id || !f.reservationId));

      if (!belongsToThisRes) return false;

      if (isPartialStayBilling) {
        // En facturation partielle par chambre/séjour, on ne lie que les factures ciblant précisément ces séjours
        const fStayIds: string[] = f.stayIds || [];
        return fStayIds.length === 0 || targetedStayIds.some((id) => fStayIds.includes(id));
      }
      return true;
    });

    const existingFacture = linkedFactures.find((f) => !isProformaDocument(f) && f.statut !== "annulee");
    const existingProformas = linkedFactures.filter((f) => isProformaDocument(f) && f.statut !== "annulee");

    // CAS A : Une facture définitive active existe déjà pour cette réservation
    if (existingFacture) {
      // Annuler toute proforma obsolète restante pour éliminer les doublons d'affichage
      for (const p of existingProformas) {
        try {
          await updateTenantDoc(tenantId, "factures", p.id, {
            statut: "annulee",
            notes: `Proforma remplacée par la Facture Définitive ${existingFacture.numero}`,
          });
        } catch (e) {}
      }

      // Synchroniser la facture existante avec les derniers séjours/montants
      const updates: any = {
        lignes,
        sousTotal: total,
        totalTTC: total,
        stayIds: targetedStayIds,
        updatedAt: new Date().toISOString(),
      };
      if (reservation.clientId) updates.clientId = reservation.clientId;
      // Si la facture est déjà soldée / payée, on ne modifie pas ses montants comptables
      if (existingFacture.statut !== "payee") {
        await updateTenantDoc(tenantId, "factures", existingFacture.id, updates);
      }

      try {
        const updatedStays = allStays.map((s) => {
          if (targetedStays.some((ts) => ts.id === s.id)) {
            return { ...s, invoiceId: existingFacture.id };
          }
          return s;
        });
        await updateTenantDoc(tenantId, "reservations", reservation.id, { stays: updatedStays });
      } catch (err) {}

      return { ...existingFacture, ...updates };
    }

    // CAS B : L'utilisateur veut une FACTURE DÉFINITIVE et une proforma existe -> CONVERSION EN PLACE ATOMIQUE
    if (docType === "facture" && existingProformas.length > 0) {
      const proformaToConvert = existingProformas[0];
      const prefix = configDoc?.invoicePrefix || "RESI";
      const counterDesc = resolveCounterDescriptor(tenantId, "facture", proformaToConvert.date, prefix);
      const proformaRef = getTenantDoc(tenantId, "factures", proformaToConvert.id);
      const resRef = getTenantDoc(tenantId, "reservations", reservation.id);
      const nowIso = new Date().toISOString();

      return runTransaction(db, async (tx) => {
        // 1. Toutes les lectures atomiques
        const [proformaSnap, resSnap] = await Promise.all([
          tx.get(proformaRef),
          tx.get(resRef),
        ]);
        const currentProforma = proformaSnap.exists()
          ? ({ id: proformaSnap.id, ...proformaSnap.data() } as any)
          : proformaToConvert;

        const needsNumber = isProformaDocument(currentProforma);
        const counterSnap = needsNumber ? await tx.get(counterDesc.counterRef) : null;

        // 2. Calculs
        let officialNumero = currentProforma.numero;
        let counterExists = false;
        let nextSequence = 1;
        if (needsNumber && counterSnap) {
          counterExists = counterSnap.exists();
          nextSequence = counterExists ? Number(counterSnap.data()?.current || 0) + 1 : 1;
          officialNumero = `${counterDesc.yearPrefix}${String(nextSequence).padStart(4, "0")}`;
        }

        const updates: any = {
          typeDocument: "facture",
          numero: officialNumero,
          numeroProformaInitiale: currentProforma.numeroProformaInitiale || currentProforma.numero,
          dateProformaInitiale: currentProforma.dateProformaInitiale || currentProforma.date,
          lignes,
          sousTotal: total,
          totalTTC: total,
          stayIds: targetedStayIds,
          reservationId: reservation.id,
          accompte: (reservation as any).accompte ?? currentProforma.accompte ?? 0,
          methodePaiementAccompte: (reservation as any).methodePaiementAccompte || currentProforma.methodePaiementAccompte || "especes",
          updatedAt: nowIso,
        };
        if (reservation.clientId) updates.clientId = reservation.clientId;
        if (cli?.nom) updates.clientNom = cli.nom;
        if (cli?.telephone) updates.clientTelephone = cli.telephone;
        if (cli?.email) updates.clientEmail = cli.email;
        if (cli?.adresse) updates.clientAdresse = cli.adresse;
        if (cli?.agenceVoyage) updates.agenceVoyage = cli.agenceVoyage;

        const latestResStays =
          resSnap.exists() && Array.isArray((resSnap.data() as any)?.stays)
            ? getReservationStays({ id: resSnap.id, ...(resSnap.data() as any) } as Reservation)
            : allStays;
        const updatedStays = latestResStays.map((s) =>
          targetedStays.some((ts) => ts.id === s.id) ? { ...s, invoiceId: proformaToConvert.id } : s
        );

        // 3. Toutes les écritures atomiques
        if (needsNumber) {
          if (!counterExists) {
            tx.set(counterDesc.counterRef, { current: 1 });
          } else {
            tx.update(counterDesc.counterRef, { current: nextSequence });
          }
        }

        for (let i = 1; i < existingProformas.length; i++) {
          tx.update(getTenantDoc(tenantId, "factures", existingProformas[i].id), cleanData({
            statut: "annulee",
            notes: `Proforma doublon annulée au profit de ${officialNumero}`,
            updatedAt: nowIso,
          }));
        }

        tx.update(proformaRef, cleanData(updates));
        if (resSnap.exists()) {
          tx.update(resRef, cleanData({ stays: updatedStays, updatedAt: nowIso }));
        }

        return { ...currentProforma, ...updates };
      });
    }

    // CAS C : L'utilisateur demande une PROFORMA et une proforma existe déjà -> MISE À JOUR EN PLACE (Pas de nouvelle proforma)
    if (docType === "proforma" && existingProformas.length > 0) {
      const activeProforma = existingProformas[0];

      // Annuler d'éventuels doublons de proforma
      for (let i = 1; i < existingProformas.length; i++) {
        try {
          await updateTenantDoc(tenantId, "factures", existingProformas[i].id, {
            statut: "annulee",
            notes: `Proforma doublon annulée`,
          });
        } catch (e) {}
      }

      const updates: any = {
        lignes,
        sousTotal: total,
        totalTTC: total,
        stayIds: targetedStayIds,
        reservationId: reservation.id,
        accompte: (reservation as any).accompte ?? activeProforma.accompte ?? 0,
        methodePaiementAccompte: (reservation as any).methodePaiementAccompte || activeProforma.methodePaiementAccompte || "especes",
        updatedAt: new Date().toISOString(),
      };
      if (reservation.clientId) updates.clientId = reservation.clientId;
      if (cli?.nom) updates.clientNom = cli.nom;

      await updateTenantDoc(tenantId, "factures", activeProforma.id, updates);

      try {
        const updatedStays = allStays.map((s) => {
          if (targetedStays.some((ts) => ts.id === s.id)) {
            return { ...s, invoiceId: activeProforma.id };
          }
          return s;
        });
        await updateTenantDoc(tenantId, "reservations", reservation.id, { stays: updatedStays });
      } catch (err) {}

      return { ...activeProforma, ...updates };
    }

    // CAS D : Aucun document existant -> Création atomique (compteur + facture + lien séjour réservation)
    const prefix = configDoc?.invoicePrefix || "RESI";
    const dFirstRaw = targetedStays.length > 0 ? new Date(targetedStays[0].dateDebut) : new Date();
    const dFirst = isNaN(dFirstRaw.getTime()) ? new Date() : dFirstRaw;
    const counterDesc = resolveCounterDescriptor(tenantId, docType, dFirst.toISOString(), prefix);
    const newFactureRef = doc(getTenantCollection(tenantId, "factures"));
    const resRef = getTenantDoc(tenantId, "reservations", reservation.id);
    const nowIso = new Date().toISOString();

    const parsedDue = reservation.dateDebut ? new Date(reservation.dateDebut) : new Date();
    const safeDueDateIso = !isNaN(parsedDue.getTime()) ? parsedDue.toISOString() : nowIso;

    return runTransaction(db, async (tx) => {
      // 1. Lectures atomiques
      const [counterSnap, resSnap] = await Promise.all([
        tx.get(counterDesc.counterRef),
        tx.get(resRef),
      ]);

      // 2. Calculs
      const counterExists = counterSnap.exists();
      const nextSequence = counterExists ? Number(counterSnap.data()?.current || 0) + 1 : 1;
      const numero = `${counterDesc.yearPrefix}${String(nextSequence).padStart(4, "0")}`;

      const created: any = {
        numero,
        typeDocument: docType,
        date: nowIso,
        dueDate: safeDueDateIso,
        reservationId: reservation.id,
        stayIds: targetedStayIds,
        clientId: reservation.clientId || "",
        clientNom: cli?.nom ?? (reservation.clientId || "Client"),
        source: "Hebergement" as const,
        lignes,
        sousTotal: total,
        remisePourcentage: 0,
        remiseMontant: 0,
        totalTTC: total,
        accompte: (reservation as any).accompte || 0,
        methodePaiementAccompte: (reservation as any).methodePaiementAccompte || "especes",
        modePaiement: "especes",
        statut: "emise" as const,
        tenantId,
        createdAt: nowIso,
      };
      if (cli?.telephone) created.clientTelephone = cli.telephone;
      if (cli?.email) created.clientEmail = cli.email;
      if (cli?.adresse) created.clientAdresse = cli.adresse;
      if (cli?.agenceVoyage) created.agenceVoyage = cli.agenceVoyage;
      if (reservation.createdBy) created.createdBy = reservation.createdBy;
      const sanitizedCreated = cleanData(created);

      const latestResStays =
        resSnap.exists() && Array.isArray((resSnap.data() as any)?.stays)
          ? getReservationStays({ id: resSnap.id, ...(resSnap.data() as any) } as Reservation)
          : allStays;
      const updatedStays = latestResStays.map((s) =>
        targetedStays.some((ts) => ts.id === s.id) ? { ...s, invoiceId: newFactureRef.id } : s
      );

      // 3. Écritures atomiques
      if (!counterExists) {
        tx.set(counterDesc.counterRef, { current: 1 });
      } else {
        tx.update(counterDesc.counterRef, { current: nextSequence });
      }

      tx.set(newFactureRef, sanitizedCreated);
      if (resSnap.exists()) {
        tx.update(resRef, cleanData({ stays: updatedStays, updatedAt: nowIso }));
      }

      return { id: newFactureRef.id, ...sanitizedCreated };
    });
  } catch (error) {
    console.error("Erreur lors de la génération de la facture:", error);
    throw error;
  }
}

export function useGenerateHebergementInvoice() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (
      args:
        | Reservation
        | {
            reservation: Reservation;
            stayIds?: string[];
            typeDocument?: "proforma" | "facture" | "devis";
          }
    ) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const reservation = "type" in args && "id" in args ? (args as Reservation) : args.reservation;
      const stayIds = "stayIds" in args ? args.stayIds : undefined;
      const typeDocument = "typeDocument" in args ? args.typeDocument : undefined;
      return generateHebergementInvoice(tenantId, reservation, { stayIds, typeDocument });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: reservationsKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "factures") });
    },
  });
}

export async function executeCreateHebergementReservation(
  tenantId: string,
  payload: Omit<Reservation, "id" | "type" | "gracePeriodMinutes"> & { type?: "hebergement" },
  userEmail?: string | null
): Promise<Reservation> {
  const chambreIds =
    payload.chambreIds && payload.chambreIds.length > 0
      ? payload.chambreIds
      : payload.chambreId
      ? [payload.chambreId]
      : [];
  const primaryChambreId = chambreIds[0] || payload.chambreId || "";

  const createdBy = (payload as any).createdBy || userEmail || undefined;
  const dateYMD = payload.dateDebut ? toHotelYMD(payload.dateDebut) : undefined;
  const r: any = {
    type: "hebergement",
    gracePeriodMinutes: 0,
    ...payload,
    chambreIds,
    chambreId: primaryChambreId,
    ...(dateYMD ? { dateYMD, moisYMD: dateYMD.slice(0, 7) } : {}),
    ...(createdBy ? { createdBy } : {}),
  };

  const isStayOrResActive = (st?: string) => st !== "annulee" && st !== "no_show";
  const stays = getReservationStays(r as Reservation);
  const isActive = isStayOrResActive(r.statut);
  const activeStays = isActive ? stays.filter((s) => isStayOrResActive(s.statut)) : [];

  if (isActive && activeStays.length > 0) {
    const [existingReservations, maintenances, rooms] = await Promise.all([
      fetchCollection<Reservation>(tenantId, "reservations", where("type", "==", "hebergement")),
      fetchCollection<ChambreMaintenance>(tenantId, "chambresMaintenance"),
      fetchCollection<Chambre>(tenantId, "chambres"),
    ]);
    assertReservationStaysValid(activeStays, existingReservations, maintenances, rooms);
  }

  const locks = isActive ? collectStaysRoomLockIds(activeStays) : [];
  const newResRef = doc(getTenantCollection(tenantId, "reservations"));
  const nowIso = new Date().toISOString();

  return runTransaction(db, async (tx) => {
    const lockReads = await Promise.all(
      locks.map(async (l) => {
        const ref = getTenantDoc(tenantId, "roomLocks", l.lockId);
        const snap = await tx.get(ref);
        return { ...l, ref, snap };
      })
    );

    for (const l of lockReads) {
      if (l.snap.exists() && l.snap.data()?.reservationId !== newResRef.id) {
        throw new Error(
          `Conflit de réservation : la chambre est déjà occupée pour la nuit du ${l.nightYMD}.`
        );
      }
    }

    const sanitizedRes = cleanData({ ...r, tenantId, createdAt: nowIso });
    tx.set(newResRef, sanitizedRes);

    for (const l of lockReads) {
      tx.set(
        l.ref,
        cleanData({
          reservationId: newResRef.id,
          chambreId: l.chambreId,
          date: l.nightYMD,
          statut: r.statut || "confirmee",
          tenantId,
          createdAt: nowIso,
        })
      );
    }

    return { id: newResRef.id, ...sanitizedRes } as Reservation;
  });
}

export function useCreateHebergementReservation() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Omit<Reservation, "id" | "type" | "gracePeriodMinutes"> & { type?: "hebergement" }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeCreateHebergementReservation(tenantId, payload, user?.email);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: reservationsKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "factures") });
    },
  });
}

/**
 * Détermine si une proforma doit être annulée lors d'une mise à jour de réservation :
 * uniquement si une facture officielle active du même dossier couvre les mêmes séjours (stayIds)
 * ou est un document global sans stayIds (évite d'annuler la proforma du Séjour 2 quand seul le Séjour 1 est facturé).
 */
export function findSupersedingOfficialInvoice(
  proforma: Pick<Facture, "id" | "stayIds" | "statut" | "typeDocument" | "numero">,
  factures: Array<Pick<Facture, "id" | "stayIds" | "statut" | "typeDocument" | "numero">>
) {
  if (!isProformaDocument(proforma) || proforma.statut === "annulee") return undefined;
  const pStayIds = Array.isArray(proforma.stayIds) ? proforma.stayIds : [];
  return factures.find((off) => {
    if (!isOfficialInvoice(off)) return false;
    const offStayIds = Array.isArray(off.stayIds) ? off.stayIds : [];
    if (offStayIds.length === 0 || pStayIds.length === 0) return true;
    return pStayIds.some((sid) => offStayIds.includes(sid));
  });
}

export async function executeUpdateHebergementReservation(
  tenantId: string,
  payload: Partial<Reservation> & { id: string },
  userEmail?: string | null
) {
  const { id, ...rawData } = payload;
  const data: Partial<Reservation> = { ...rawData };
  if (data.dateDebut) {
    const dateYMD = toHotelYMD(data.dateDebut);
    data.dateYMD = dateYMD;
    data.moisYMD = dateYMD.slice(0, 7);
  }

  if (data.chambreIds && data.chambreIds.length > 0 && !data.chambreId) {
    data.chambreId = data.chambreIds[0];
  }
  if (!data.updatedBy && userEmail) {
    data.updatedBy = userEmail;
  }

  const prev = await fetchDoc<Reservation>(tenantId, "reservations", id);
  const merged = { ...prev, ...data, id } as Reservation;
  const nextStays = getReservationStays(merged);

  const isStayOrResActive = (st?: string) => st !== "annulee" && st !== "no_show";
  const datesOrRoomsChanged =
    data.stays !== undefined ||
    data.chambreIds !== undefined ||
    data.chambreId !== undefined ||
    data.dateDebut !== undefined ||
    data.dateFin !== undefined ||
    data.chambresDetails !== undefined;
  const reactivated = !isStayOrResActive(prev?.statut) && isStayOrResActive(merged.statut);

  const activeNextStays = isStayOrResActive(merged.statut)
    ? nextStays.filter((s) => isStayOrResActive(s.statut))
    : [];
  const activePrevStays =
    prev && isStayOrResActive(prev.statut)
      ? getReservationStays(prev).filter((s) => isStayOrResActive(s.statut))
      : [];

  if (
    isStayOrResActive(merged.statut) &&
    activeNextStays.length > 0 &&
    (!prev || datesOrRoomsChanged || reactivated)
  ) {
    const [existingReservations, maintenances, rooms] = await Promise.all([
      fetchCollection<Reservation>(tenantId, "reservations", where("type", "==", "hebergement")),
      fetchCollection<ChambreMaintenance>(tenantId, "chambresMaintenance"),
      fetchCollection<Chambre>(tenantId, "chambres"),
    ]);
    const prevRoomIds = new Set(prev ? getReservationStays(prev).map((s) => s.chambreId) : []);
    const addingNewRoom = activeNextStays.some((s) => !prevRoomIds.has(s.chambreId));
    assertReservationStaysValid(activeNextStays, existingReservations, maintenances, rooms, {
      excludeReservationId: id,
      allowArchivedRooms: !addingNewRoom && !reactivated,
    });
  }

  const oldLockDescriptors = collectStaysRoomLockIds(activePrevStays);
  const newLockDescriptors = collectStaysRoomLockIds(activeNextStays);

  const allLockIds = Array.from(
    new Set([
      ...oldLockDescriptors.map((l) => l.lockId),
      ...newLockDescriptors.map((l) => l.lockId),
    ])
  );
  const newLockIdsSet = new Set(newLockDescriptors.map((l) => l.lockId));
  const resRef = getTenantDoc(tenantId, "reservations", id);
  const nowIso = new Date().toISOString();

  await runTransaction(db, async (tx) => {
    const [resSnap, ...lockSnaps] = await Promise.all([
      tx.get(resRef),
      ...allLockIds.map(async (lockId) => {
        const ref = getTenantDoc(tenantId, "roomLocks", lockId);
        const snap = await tx.get(ref);
        return { lockId, ref, snap };
      }),
    ]);

    const lockMap = new Map(lockSnaps.map((l) => [l.lockId, l]));

    for (const nl of newLockDescriptors) {
      const read = lockMap.get(nl.lockId);
      if (read && read.snap.exists() && read.snap.data()?.reservationId !== id) {
        throw new Error(
          `Conflit de réservation : la chambre est déjà occupée pour la nuit du ${nl.nightYMD}.`
        );
      }
    }

    const latestRes = resSnap.exists()
      ? ({ id: resSnap.id, ...resSnap.data(), ...data } as Reservation)
      : merged;

    tx.update(resRef, cleanData({ ...data, updatedAt: nowIso }));

    for (const ol of oldLockDescriptors) {
      if (!newLockIdsSet.has(ol.lockId)) {
        const read = lockMap.get(ol.lockId);
        if (read && read.snap.exists() && read.snap.data()?.reservationId === id) {
          tx.delete(read.ref);
        }
      }
    }

    for (const nl of newLockDescriptors) {
      const read = lockMap.get(nl.lockId);
      if (read) {
        tx.set(
          read.ref,
          cleanData({
            reservationId: id,
            chambreId: nl.chambreId,
            date: nl.nightYMD,
            statut: latestRes.statut || "confirmee",
            tenantId,
            updatedAt: nowIso,
          })
        );
      }
    }
  });

  // Synchroniser STRICTEMENT avec les factures appartenant à cette réservation (requête ciblée sans scan complet)
  const facturesByRes = await fetchCollection<any>(tenantId, "factures", where("reservationId", "==", id));
  const stayInvoiceIds = (prev?.stays || []).map((s: any) => s.invoiceId).filter(Boolean);
  let extraFactures: any[] = [];
  if (stayInvoiceIds.length > 0) {
    const fetched = await Promise.all(
      stayInvoiceIds.map((invId: string) => fetchDoc<any>(tenantId, "factures", invId))
    );
    extraFactures = fetched.filter(Boolean);
  }
  const facturesMap = new Map<string, any>();
  facturesByRes.forEach((f) => facturesMap.set(f.id, f));
  extraFactures.forEach((f) => facturesMap.set(f.id, f));
  const facturesLies = Array.from(facturesMap.values());

  if (facturesLies && facturesLies.length > 0) {
    for (const f of facturesLies) {
      const supersedingOfficial = findSupersedingOfficialInvoice(f, facturesLies);
      if (supersedingOfficial && isProformaDocument(f) && f.statut !== "annulee") {
        try {
          await updateTenantDoc(tenantId, "factures", f.id, {
            statut: "annulee",
            notes: `Proforma remplacée par la Facture Définitive ${supersedingOfficial.numero}`,
          });
        } catch (e) {}
        continue;
      }
      if (f.statut === "payee") {
        continue;
      }
      const invUpdates: any = {};
      if (data.accompte !== undefined) {
        invUpdates.accompte = Number(data.accompte || 0);
      }
      if (data.methodePaiementAccompte) {
        invUpdates.methodePaiementAccompte = data.methodePaiementAccompte;
      }
      if (data.clientId && data.clientId !== f.clientId) {
        const cli = await fetchDoc<any>(tenantId, "clients", data.clientId);
        if (cli) {
          invUpdates.clientId = cli.id;
          invUpdates.clientNom = cli.nom || "Client";
          invUpdates.clientTelephone = cli.telephone || "";
          invUpdates.clientEmail = cli.email || "";
          invUpdates.clientAdresse = cli.adresse || "";
          invUpdates.agenceVoyage = cli.agenceVoyage || "";
        }
      }
      if (Object.keys(invUpdates).length > 0) {
        await updateTenantDoc(tenantId, "factures", f.id, invUpdates);
      }
    }
  }

  return { id, ...data };
}

export function useUpdateHebergementReservation() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Partial<Reservation> & { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeUpdateHebergementReservation(tenantId, payload, user?.email);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: reservationsKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "factures") });
    },
  });
}

export function useAssignTable() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ tableId, reservationId }: { tableId: string, reservationId: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return updateTenantDoc(tenantId, "reservations", reservationId, { tableId });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: reservationsKeys.all(tenantId, user?.uid) }),
  });
}

export async function executeDeleteHebergementReservation(
  tenantId: string,
  id: string
): Promise<string> {
  const facturesLies = await fetchCollection<any>(
    tenantId,
    "factures",
    where("reservationId", "==", id)
  );

  const officialOrPaid = facturesLies.find(
    (f) =>
      isOfficialInvoice(f) ||
      f.statut === "payee" ||
      (Number(f.accompte || 0) > 0 && f.statut !== "annulee")
  );
  if (officialOrPaid) {
    throw new Error(
      `Suppression impossible : la facture officielle ${officialOrPaid.numero} est rattachée à cette réservation. Pour respecter les normes comptables et fiscales, une facture officielle ne peut pas être supprimée. Veuillez annuler la réservation au lieu de la supprimer.`
    );
  }

  const prev = await fetchDoc<Reservation>(tenantId, "reservations", id);
  const lockDescriptors = prev ? collectStaysRoomLockIds(getReservationStays(prev)) : [];
  const resRef = getTenantDoc(tenantId, "reservations", id);

  await runTransaction(db, async (tx) => {
    const [resSnap, ...lockSnaps] = await Promise.all([
      tx.get(resRef),
      ...lockDescriptors.map(async (l) => {
        const ref = getTenantDoc(tenantId, "roomLocks", l.lockId);
        const snap = await tx.get(ref);
        return { ref, snap };
      }),
    ]);

    for (const facture of facturesLies) {
      tx.delete(getTenantDoc(tenantId, "factures", facture.id));
    }
    if (resSnap.exists()) {
      tx.delete(resRef);
    }
    for (const { ref, snap } of lockSnaps) {
      if (snap.exists() && (!snap.data()?.reservationId || snap.data()?.reservationId === id)) {
        tx.delete(ref);
      }
    }
  });

  return id;
}

export function useDeleteHebergementReservation() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeDeleteHebergementReservation(tenantId, id);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: reservationsKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "factures") });
    },
  });
}
