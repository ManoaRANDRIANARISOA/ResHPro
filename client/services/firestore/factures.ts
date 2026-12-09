import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Facture,
  FactureLigne,
  Paiement,
  isOfficialInvoice,
  isProformaDocument,
} from "@shared/api";
import { toHotelYMD } from "@shared/hotelDates";
import { computeFacturePaymentSummary } from "@shared/domain/paiements";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import { fetchCollection, fetchDoc, updateTenantDoc, getTenantDoc, getTenantCollection, deleteTenantDoc, cleanData } from "./utils";
import { addDays } from "date-fns";
import { FicheTechnique } from "@shared/fiche-technique";
import { limit, QueryConstraint, runTransaction, doc, where } from "firebase/firestore";
import { db } from "@/services/firebase";
import { z } from "zod";
import {
  buildMouvementStockDoc,
  MOUVEMENTS_STOCK_COLLECTION,
  mouvementsStockKeys,
} from "./mouvementsStock";

const substitutionSchema = z.object({
  removedProduitId: z.string(),
  addedProduitId: z.string(),
  removedNom: z.string(),
  addedNom: z.string(),
  quantite: z.number().finite().positive("La quantité de substitution doit être strictement positive"),
  unite: z.string(),
});

const factureLigneSchema = z.object({
  description: z.string(),
  qte: z.number().finite().positive("La quantité d'une ligne doit être strictement positive (> 0)"),
  pu: z.number().finite().min(0, "Le prix unitaire ne peut pas être négatif"),
  substitutions: z.array(substitutionSchema).optional(),
}).passthrough();

const factureAmountsSchema = z.object({
  lignes: z.array(factureLigneSchema),
  remisePourcentage: z.number().finite().min(0, "La remise doit être comprise entre 0 % et 100 %").max(100, "La remise doit être comprise entre 0 % et 100 %"),
  accompte: z.number().finite().min(0, "L'acompte ne peut pas être négatif"),
});

export function validateAndComputeFactureAmounts(
  lignes: FactureLigne[],
  remisePourcentage = 0,
  accompte = 0
) {
  const parsed = factureAmountsSchema.safeParse({
    lignes,
    remisePourcentage,
    accompte,
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || "Montants ou lignes de facture invalides");
  }

  const sousTotal = parsed.data.lignes.reduce((sum, l) => sum + l.qte * l.pu, 0);
  const remiseMontant = Math.round((sousTotal * parsed.data.remisePourcentage) / 100);
  const totalTTC = Math.max(0, sousTotal - remiseMontant);

  return {
    sousTotal,
    remisePourcentage: parsed.data.remisePourcentage,
    remiseMontant,
    totalTTC,
    accompte: parsed.data.accompte,
  };
}

export function assertFactureStatutTransition(
  currentStatut: Facture["statut"],
  nextStatut: Facture["statut"]
) {
  if (currentStatut === "annulee" && (nextStatut === "payee" || nextStatut === "emise")) {
    throw new Error(
      "Transition interdite : une facture annulée est comptablement terminale et ne peut pas redevenir payée ou émise."
    );
  }
}

export function assertFactureUpdateAllowed(
  currentDoc: Facture,
  updates: Partial<Facture>
) {
  const isOfficial = isOfficialInvoice(currentDoc) || (!isProformaDocument(currentDoc) && currentDoc.statut === "annulee");

  if (
    !isProformaDocument(currentDoc) &&
    updates.typeDocument !== undefined &&
    (updates.typeDocument === "proforma" || updates.typeDocument === "devis")
  ) {
    throw new Error(
      "Opération interdite : impossible de rétrograder une facture officielle en proforma ou devis."
    );
  }

  if (isProformaDocument(currentDoc) && updates.typeDocument === "facture") {
    throw new Error(
      "Utilisez la validation officielle (useValidateProforma) pour convertir une proforma ou un devis en facture définitive."
    );
  }

  if (isOfficial && (currentDoc.statut === "payee" || currentDoc.statut === "annulee")) {
    const forbiddenFieldsModified =
      updates.lignes !== undefined ||
      updates.sousTotal !== undefined ||
      updates.totalTTC !== undefined ||
      updates.remisePourcentage !== undefined ||
      updates.remiseMontant !== undefined ||
      updates.clientId !== undefined ||
      updates.clientNom !== undefined ||
      updates.accompte !== undefined;

    if (forbiddenFieldsModified) {
      throw new Error(
        `Modification interdite : la facture officielle ${currentDoc.numero} est déjà ${currentDoc.statut === "payee" ? "payée" : "annulée"}.`
      );
    }
  }
}

export const facturesKeys = {
  all: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "factures"),
};

export function useFactures(options?: {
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
          ...facturesKeys.all(tenantId, user?.uid),
          options?.dateFromISO || "",
          options?.dateToISO || "",
          String(options?.limitCount ?? ""),
        ]
      : facturesKeys.all(tenantId, user?.uid),
    queryFn: async () => {
      if (!tenantId) return [];
      const constraints: QueryConstraint[] = [];
      if (options?.dateFromISO) constraints.push(where("date", ">=", options.dateFromISO));
      if (options?.dateToISO) constraints.push(where("date", "<=", options.dateToISO));
      if (options?.limitCount) constraints.push(limit(options.limitCount));
      return fetchCollection<Facture>(tenantId, "factures", ...constraints);
    },
    enabled: !!tenantId,
  });
}

export interface CounterDescriptor {
  counterDocName: string;
  yearPrefix: string;
  counterRef: ReturnType<typeof doc>;
}

/**
 * Résout le document compteur et le préfixe légal pour une facture officielle ou un devis/proforma.
 */
export function resolveCounterDescriptor(
  tenantId: string,
  docType: "facture" | "proforma" | "devis",
  dateStr?: string,
  invoicePrefix = "RESI"
): CounterDescriptor {
  const dStart = dateStr ? new Date(dateStr) : new Date();
  const year = isNaN(dStart.getFullYear()) ? new Date().getFullYear() : dStart.getFullYear();
  const isProforma = docType === "proforma" || docType === "devis";
  const counterDocName = isProforma ? `proformas_${year}` : `factures_${year}`;
  const yearPrefix = isProforma ? `PRO-${year}-` : `${invoicePrefix}-${year}-`;
  const counterRef = doc(db, `tenants/${tenantId}/counters/${counterDocName}`);
  return { counterDocName, yearPrefix, counterRef };
}

/**
 * Génère un numéro séquentiel atomique distinct conforme aux normes comptables :
 * - Facture officielle : counters/factures_${year} (ex: RESI-2026-0001)
 * - Proforma / Devis : counters/proformas_${year} (ex: PRO-2026-0001)
 * Garantit qu'un devis ou une proforma ne consomme JAMAIS la numérotation officielle.
 */
export async function generateSequentialDocumentNumber(
  tenantId: string,
  docType: "facture" | "proforma" | "devis",
  dateStr?: string,
  invoicePrefix = "RESI"
): Promise<string> {
  const { yearPrefix, counterRef } = resolveCounterDescriptor(tenantId, docType, dateStr, invoicePrefix);

  let nextSequence = 1;
  try {
    await runTransaction(db, async (transaction) => {
      const counterDoc = await transaction.get(counterRef);
      if (!counterDoc.exists()) {
        transaction.set(counterRef, { current: 1 });
        nextSequence = 1;
      } else {
        nextSequence = Number(counterDoc.data()?.current || 0) + 1;
        transaction.update(counterRef, { current: nextSequence });
      }
    });
  } catch (err) {
    console.error("Erreur lors de la génération du numéro séquentiel:", err);
    throw new Error("Impossible de générer le numéro séquentiel légal.");
  }

  return `${yearPrefix}${String(nextSequence).padStart(4, "0")}`;
}

/**
 * Calcule les quantités cumulées par produit à décrémenter/restituer pour des lignes de facture Restaurant.
 */
export function computeStockDeltasForFactureLines(
  lignes: any[],
  fiches: FicheTechnique[]
): Record<string, number> {
  const deltas: Record<string, number> = {};
  if (!lignes || lignes.length === 0) return deltas;

  for (const ligne of lignes) {
    if (!ligne.menuItemId) continue;
    const fiche = fiches.find((f) => f.menuItemId === ligne.menuItemId);
    if (!fiche) continue;

    const ligneQte = Number(ligne.qte);
    if (!Number.isFinite(ligneQte) || ligneQte <= 0) continue;

    const substitutions = ligne.substitutions || [];
    const removedIds = new Set(substitutions.map((s: any) => s.removedProduitId));

    for (const ing of fiche.ingredients) {
      if (removedIds.has(ing.produitId)) continue;
      const ingQty = Number(ing.quantite);
      if (!Number.isFinite(ingQty) || ingQty <= 0) continue;
      deltas[ing.produitId] = (deltas[ing.produitId] || 0) + ingQty * ligneQte;
    }

    for (const sub of substitutions) {
      const subQty = Number(sub.quantite);
      if (!Number.isFinite(subQty) || subQty <= 0) continue;
      deltas[sub.addedProduitId] = (deltas[sub.addedProduitId] || 0) + subQty * ligneQte;
    }
  }

  return deltas;
}

/**
 * Résout de manière sûre la base de stock théorique (E25) :
 * si un produit legacy n'a pas encore `stockTheorique` défini, fallback sur son `stock` réel.
 */
export function resolveProductTheoreticalStock(data: any): number {
  if (typeof data?.stockTheorique === "number" && Number.isFinite(data.stockTheorique)) {
    return data.stockTheorique;
  }
  return Number(data?.stock ?? data?.quantite ?? 0);
}

async function applyStockDeltasInStandaloneTransaction(
  tenantId: string,
  lignes: any[],
  direction: -1 | 1
): Promise<boolean> {
  if (!lignes || lignes.length === 0) return false;
  const fiches = await fetchCollection<FicheTechnique>(tenantId, "fiches-techniques");
  const deltas = computeStockDeltasForFactureLines(lignes, fiches);
  const entries = Object.entries(deltas);
  if (entries.length === 0) return false;

  const nowIso = new Date().toISOString();
  return runTransaction(db, async (tx) => {
    const reads = await Promise.all(
      entries.map(async ([prodId, qty]) => {
        const ref = getTenantDoc(tenantId, "stock", prodId);
        const snap = await tx.get(ref);
        return { ref, snap, qty };
      })
    );
    const updates = reads.filter((r) => r.snap.exists());
    for (const { ref, snap, qty } of updates) {
      const current = resolveProductTheoreticalStock(snap.data());
      tx.update(ref, {
        stockTheorique: current + direction * qty,
        updatedAt: nowIso,
      });
    }
    return updates.length > 0;
  });
}

/**
 * Décrémente atomiquement les stocks théoriques associés aux ingrédients des fiches techniques.
 */
export async function decrementStockForFactureLines(tenantId: string, lignes: any[]): Promise<boolean> {
  return applyStockDeltasInStandaloneTransaction(tenantId, lignes, -1);
}

/**
 * Réincrémente atomiquement les stocks lors de l'annulation d'une facture officielle Restaurant.
 */
export async function restoreStockForFactureLines(tenantId: string, lignes: any[]): Promise<boolean> {
  return applyStockDeltasInStandaloneTransaction(tenantId, lignes, 1);
}

export async function executeCreateFactureMutation(
  tenantId: string,
  payload: Omit<Facture, "id" | "date" | "dueDate" | "statut" | "numero"> & {
    date?: string;
    dueDate?: string;
    [key: string]: unknown;
  },
  invoicePrefix = "RESI",
  userId?: string
) {
  const computed = validateAndComputeFactureAmounts(
    payload.lignes || [],
    payload.remisePourcentage ?? 0,
    payload.accompte ?? 0
  );

  const dStartRaw = payload.date ? new Date(payload.date) : new Date();
  const dStart = isNaN(dStartRaw.getTime()) ? new Date() : dStartRaw;
  const dateYMD = toHotelYMD(dStart);
  const moisYMD = dateYMD.slice(0, 7);
  const docType = ((payload.typeDocument as any) || "facture") as "facture" | "proforma" | "devis";
  const isOfficial = docType === "facture";

  let deltas: Record<string, number> = {};
  if (payload.source === "Restaurant" && isOfficial && payload.lignes && payload.lignes.length > 0) {
    const fiches = await fetchCollection<FicheTechnique>(tenantId, "fiches-techniques");
    deltas = computeStockDeltasForFactureLines(payload.lignes, fiches);
  }

  const counterDesc = resolveCounterDescriptor(tenantId, docType, payload.date, invoicePrefix);
  const newFactureRef = doc(getTenantCollection(tenantId, "factures"));
  const deltaEntries = Object.entries(deltas);
  const nowIso = new Date().toISOString();

  return runTransaction(db, async (tx) => {
    // 1. Toutes les lectures transactionnelles avant toute écriture
    const counterSnap = await tx.get(counterDesc.counterRef);
    const stockReads = await Promise.all(
      deltaEntries.map(async ([prodId, qty]) => {
        const ref = getTenantDoc(tenantId, "stock", prodId);
        const snap = await tx.get(ref);
        return { prodId, ref, snap, qty };
      })
    );

    // 2. Calculs déterministes
    const counterExists = counterSnap.exists();
    const nextSequence = counterExists ? Number(counterSnap.data()?.current || 0) + 1 : 1;
    const numero = `${counterDesc.yearPrefix}${String(nextSequence).padStart(4, "0")}`;

    const stockUpdates = stockReads.filter((r) => r.snap.exists());
    const stockDecremente = stockUpdates.length > 0;

    const hasInitialAccompte = computed.accompte > 0;
    const factureData: any = {
      ...payload,
      typeDocument: docType,
      numero,
      date: dStart.toISOString(),
      dateYMD,
      moisYMD,
      dueDate: payload.dueDate || addDays(dStart, 15).toISOString(),
      statut: "emise",
      stockDecremente,
      sousTotal: computed.sousTotal,
      remisePourcentage: computed.remisePourcentage,
      remiseMontant: computed.remiseMontant,
      totalTTC: computed.totalTTC,
      accompte: computed.accompte,
      ...(hasInitialAccompte
        ? { montantPaye: computed.accompte, hasPaymentLedger: true }
        : {}),
      tenantId,
      createdAt: nowIso,
    };
    const sanitized = cleanData(factureData);

    // 3. Toutes les écritures dans la même transaction atomique (compteur + stock + mouvements-stock + paiements + facture)
    if (!counterExists) {
      tx.set(counterDesc.counterRef, { current: 1 });
    } else {
      tx.update(counterDesc.counterRef, { current: nextSequence });
    }

    if (hasInitialAccompte) {
      const paiementRef = doc(getTenantCollection(tenantId, "paiements"));
      tx.set(
        paiementRef,
        cleanData({
          factureId: newFactureRef.id,
          factureNumero: numero,
          reservationId: payload.reservationId,
          clientId: payload.clientId,
          clientNom: payload.clientNom,
          type: "acompte",
          montant: computed.accompte,
          modePaiement:
            (payload.methodePaiementAccompte as string) ||
            (payload.modePaiement as string) ||
            "especes",
          datePaiement: dStart.toISOString(),
          dateYMD,
          moisYMD,
          note: isOfficial ? `Acompte facture ${numero}` : `Acompte proforma ${numero}`,
          createdAt: nowIso,
          createdBy: userId,
          tenantId,
        })
      );
    }

    for (const { prodId, ref, snap, qty } of stockUpdates) {
      const data = snap.data() as any;
      const currentTheory = resolveProductTheoreticalStock(data);
      tx.update(ref, {
        stockTheorique: currentTheory - qty,
        updatedAt: nowIso,
      });

      const mvtRef = doc(getTenantCollection(tenantId, MOUVEMENTS_STOCK_COLLECTION));
      tx.set(
        mvtRef,
        cleanData(
          buildMouvementStockDoc({
            produitId: prodId,
            produitNom: data?.nom,
            unite: data?.unite,
            type: "Consommation",
            quantite: qty,
            delta: -qty,
            factureId: newFactureRef.id,
            note: `Facture ${numero}`,
            userId,
            date: nowIso,
          })
        )
      );
    }

    tx.set(newFactureRef, sanitized);
    return { id: newFactureRef.id, ...sanitized } as Facture;
  });
}

export async function executeValidateProformaMutation(
  tenantId: string,
  { id, newDate }: { id: string; newDate?: string },
  invoicePrefix = "RESI",
  userId?: string
) {
  const initialDoc = await fetchDoc<Facture>(tenantId, "factures", id);
  if (!initialDoc) throw new Error("Document introuvable");
  if (initialDoc.statut === "annulee") {
    throw new Error("Impossible de valider un document annulé.");
  }
  if (!isProformaDocument(initialDoc)) {
    return initialDoc;
  }

  let deltas: Record<string, number> = {};
  if (initialDoc.source === "Restaurant" && !initialDoc.stockDecremente && initialDoc.lignes && initialDoc.lignes.length > 0) {
    const fiches = await fetchCollection<FicheTechnique>(tenantId, "fiches-techniques");
    deltas = computeStockDeltasForFactureLines(initialDoc.lignes, fiches);
  }

  const factureRef = getTenantDoc(tenantId, "factures", id);
  const counterDesc = resolveCounterDescriptor(tenantId, "facture", newDate || initialDoc.date, invoicePrefix);
  const deltaEntries = Object.entries(deltas);
  const nowIso = new Date().toISOString();

  return runTransaction(db, async (tx) => {
    // 1. Lectures atomiques
    const factureSnap = await tx.get(factureRef);
    if (!factureSnap.exists()) throw new Error("Document introuvable");
    const currentDoc = { id: factureSnap.id, ...factureSnap.data() } as Facture;

    if (currentDoc.statut === "annulee") {
      throw new Error("Impossible de valider un document annulé.");
    }
    if (!isProformaDocument(currentDoc)) {
      return currentDoc;
    }

    const counterSnap = await tx.get(counterDesc.counterRef);
    const shouldDecrementStock = currentDoc.source === "Restaurant" && !currentDoc.stockDecremente && deltaEntries.length > 0;
    const stockReads = shouldDecrementStock
      ? await Promise.all(
          deltaEntries.map(async ([prodId, qty]) => {
            const ref = getTenantDoc(tenantId, "stock", prodId);
            const snap = await tx.get(ref);
            return { prodId, ref, snap, qty };
          })
        )
      : [];

    // 2. Calculs
    const counterExists = counterSnap.exists();
    const nextSequence = counterExists ? Number(counterSnap.data()?.current || 0) + 1 : 1;
    const officialNumero = `${counterDesc.yearPrefix}${String(nextSequence).padStart(4, "0")}`;

    const stockUpdates = stockReads.filter((r) => r.snap.exists());
    const stockDecremented = Boolean(currentDoc.stockDecremente) || stockUpdates.length > 0;

    const effectiveDateIso = newDate || currentDoc.date;
    const effectiveDateYMD = toHotelYMD(effectiveDateIso);
    const updates: Partial<Facture> = {
      typeDocument: "facture",
      numero: officialNumero,
      numeroProformaInitiale: currentDoc.numeroProformaInitiale || currentDoc.numero,
      dateProformaInitiale: currentDoc.dateProformaInitiale || currentDoc.date,
      stockDecremente: stockDecremented,
      dateYMD: effectiveDateYMD,
      moisYMD: effectiveDateYMD.slice(0, 7),
      updatedAt: nowIso,
    };
    if (newDate) {
      updates.date = newDate;
    }

    // 3. Écritures atomiques
    if (!counterExists) {
      tx.set(counterDesc.counterRef, { current: 1 });
    } else {
      tx.update(counterDesc.counterRef, { current: nextSequence });
    }

    for (const { prodId, ref, snap, qty } of stockUpdates) {
      const data = snap.data() as any;
      const currentTheory = resolveProductTheoreticalStock(data);
      tx.update(ref, {
        stockTheorique: currentTheory - qty,
        updatedAt: nowIso,
      });

      const mvtRef = doc(getTenantCollection(tenantId, MOUVEMENTS_STOCK_COLLECTION));
      tx.set(
        mvtRef,
        cleanData(
          buildMouvementStockDoc({
            produitId: prodId,
            produitNom: data?.nom,
            unite: data?.unite,
            type: "Consommation",
            quantite: qty,
            delta: -qty,
            factureId: id,
            note: `Validation proforma -> ${officialNumero}`,
            userId,
            date: nowIso,
          })
        )
      );
    }

    tx.update(factureRef, cleanData(updates));
    return { ...currentDoc, ...updates, id };
  });
}

export async function executeUpdateFactureStatutMutation(
  tenantId: string,
  { id, statut }: { id: string; statut: Facture["statut"] },
  userId?: string
) {
  const initialDoc = await fetchDoc<Facture>(tenantId, "factures", id);
  if (!initialDoc) throw new Error("Document introuvable");
  assertFactureStatutTransition(initialDoc.statut, statut);

  let deltas: Record<string, number> = {};
  if (
    statut === "annulee" &&
    initialDoc.statut !== "annulee" &&
    initialDoc.source === "Restaurant" &&
    initialDoc.stockDecremente
  ) {
    // E11 : restituer prioritairement les quantités historiques enregistrées dans mouvements-stock
    const existingMvts = await fetchCollection<any>(
      tenantId,
      MOUVEMENTS_STOCK_COLLECTION,
      where("factureId", "==", id)
    ).catch(() => []);
    const consumedMvts = existingMvts.filter(
      (m) => m.type === "Consommation" && Number(m.quantite) > 0
    );

    if (consumedMvts.length > 0) {
      for (const m of consumedMvts) {
        deltas[m.produitId] = (deltas[m.produitId] || 0) + Number(m.quantite);
      }
    } else if (initialDoc.lignes && initialDoc.lignes.length > 0) {
      // Fallback ADR-003 pour factures legacy sans journal de mouvements
      const fiches = await fetchCollection<FicheTechnique>(tenantId, "fiches-techniques");
      deltas = computeStockDeltasForFactureLines(initialDoc.lignes, fiches);
    }
  }

  const existingPaiementsForFacture =
    statut === "payee"
      ? await fetchCollection<Paiement>(
          tenantId,
          "paiements",
          where("factureId", "==", id)
        ).catch(() => [] as Paiement[])
      : ([] as Paiement[]);

  const factureRef = getTenantDoc(tenantId, "factures", id);
  const deltaEntries = Object.entries(deltas);
  const nowIso = new Date().toISOString();
  const nowYMD = toHotelYMD(nowIso);

  await runTransaction(db, async (tx) => {
    const factureSnap = await tx.get(factureRef);
    if (!factureSnap.exists()) throw new Error("Document introuvable");
    const currentDoc = { id: factureSnap.id, ...factureSnap.data() } as Facture;

    assertFactureStatutTransition(currentDoc.statut, statut);

    const shouldRestoreStock =
      statut === "annulee" &&
      currentDoc.statut !== "annulee" &&
      currentDoc.source === "Restaurant" &&
      Boolean(currentDoc.stockDecremente) &&
      deltaEntries.length > 0;

    const stockReads = shouldRestoreStock
      ? await Promise.all(
          deltaEntries.map(async ([prodId, qty]) => {
            const ref = getTenantDoc(tenantId, "stock", prodId);
            const snap = await tx.get(ref);
            return { prodId, ref, snap, qty };
          })
        )
      : [];

    const stockUpdates = stockReads.filter((r) => r.snap.exists());
    for (const { prodId, ref, snap, qty } of stockUpdates) {
      const data = snap.data() as any;
      const currentTheory = resolveProductTheoreticalStock(data);
      tx.update(ref, {
        stockTheorique: currentTheory + qty,
        updatedAt: nowIso,
      });

      const mvtRef = doc(getTenantCollection(tenantId, MOUVEMENTS_STOCK_COLLECTION));
      tx.set(
        mvtRef,
        cleanData(
          buildMouvementStockDoc({
            produitId: prodId,
            produitNom: data?.nom,
            unite: data?.unite,
            type: "Restitution",
            quantite: qty,
            delta: qty,
            factureId: id,
            note: `Annulation facture ${currentDoc.numero}`,
            userId,
            date: nowIso,
          })
        )
      );
    }

    let paymentUpdates: Partial<Facture> = {};
    if (statut === "payee") {
      const totalTTC = Math.max(0, Number(currentDoc.totalTTC || 0));
      const hasExistingLedger =
        Boolean(currentDoc.hasPaymentLedger) || existingPaiementsForFacture.length > 0;

      let currentNetEncaisse = 0;
      let legacyAcompteToInit = 0;

      if (currentDoc.hasPaymentLedger && typeof currentDoc.montantPaye === "number") {
        currentNetEncaisse = Math.max(0, currentDoc.montantPaye);
      } else if (existingPaiementsForFacture.length > 0) {
        currentNetEncaisse = computeFacturePaymentSummary(
          currentDoc,
          existingPaiementsForFacture
        ).netEncaisse;
      } else {
        legacyAcompteToInit = Math.max(0, Number(currentDoc.accompte || 0));
        currentNetEncaisse = legacyAcompteToInit;
      }

      if (!hasExistingLedger && legacyAcompteToInit > 0) {
        const legacyDateIso = currentDoc.date || nowIso;
        const legacyYMD = currentDoc.dateYMD || toHotelYMD(legacyDateIso);
        const legacyRef = doc(getTenantCollection(tenantId, "paiements"));
        tx.set(
          legacyRef,
          cleanData({
            factureId: id,
            factureNumero: currentDoc.numero,
            reservationId: currentDoc.reservationId,
            clientId: currentDoc.clientId,
            clientNom: currentDoc.clientNom,
            type: "acompte",
            montant: legacyAcompteToInit,
            modePaiement:
              currentDoc.methodePaiementAccompte || currentDoc.modePaiement || "especes",
            datePaiement: legacyDateIso,
            dateYMD: legacyYMD,
            moisYMD: legacyYMD.slice(0, 7),
            note: "Reprise acompte historique lors du règlement",
            createdAt: nowIso,
            createdBy: userId,
            tenantId,
          })
        );
      }

      const resteAPayer = Math.max(0, totalTTC - currentNetEncaisse);
      if (resteAPayer > 0) {
        const reglementRef = doc(getTenantCollection(tenantId, "paiements"));
        tx.set(
          reglementRef,
          cleanData({
            factureId: id,
            factureNumero: currentDoc.numero,
            reservationId: currentDoc.reservationId,
            clientId: currentDoc.clientId,
            clientNom: currentDoc.clientNom,
            type: "reglement",
            montant: resteAPayer,
            modePaiement: currentDoc.modePaiement || "especes",
            datePaiement: nowIso,
            dateYMD: nowYMD,
            moisYMD: nowYMD.slice(0, 7),
            note: `Règlement complet facture ${currentDoc.numero}`,
            createdAt: nowIso,
            createdBy: userId,
            tenantId,
          })
        );
      }

      const finalPaid = Math.max(currentNetEncaisse, totalTTC);
      paymentUpdates = {
        datePaiement: nowIso,
        montantPaye: finalPaid,
        hasPaymentLedger: true,
        accompte: totalTTC,
      };
    }

    const updates: Partial<Facture> = {
      statut,
      updatedAt: nowIso,
      ...paymentUpdates,
      ...(shouldRestoreStock && stockUpdates.length > 0 ? { stockDecremente: false } : {}),
    };
    tx.update(factureRef, cleanData(updates));
  });

  return true;
}

export function useCreateFacture() {
  const qc = useQueryClient();
  const { tenantId, config } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Omit<Facture, "id" | "date" | "dueDate" | "statut" | "numero"> & { date?: string; dueDate?: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeCreateFactureMutation(
        tenantId,
        payload,
        config?.invoicePrefix || "RESI",
        user?.email || user?.uid
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: facturesKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "stock") });
      qc.invalidateQueries({ queryKey: mouvementsStockKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "paiements") });
    },
  });
}

export function useUpdateFactureStatut() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ id, statut }: { id: string; statut: Facture["statut"] }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeUpdateFactureStatutMutation(
        tenantId,
        { id, statut },
        user?.email || user?.uid
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: facturesKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "stock") });
      qc.invalidateQueries({ queryKey: mouvementsStockKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "paiements") });
    },
  });
}

export function useUpdateFacture() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Partial<Facture> & { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const { id, ...data } = payload;

      const currentDoc = await fetchDoc<Facture>(tenantId, "factures", id);
      if (!currentDoc) throw new Error("Document introuvable");

      assertFactureUpdateAllowed(currentDoc, data);
      if (data.statut !== undefined) {
        assertFactureStatutTransition(currentDoc.statut, data.statut);
      }

      let safeData: Partial<Facture> = { ...data };
      if (
        data.lignes !== undefined ||
        data.remisePourcentage !== undefined ||
        data.accompte !== undefined
      ) {
        const nextLignes = data.lignes ?? currentDoc.lignes ?? [];
        const nextRemise = data.remisePourcentage ?? currentDoc.remisePourcentage ?? 0;
        const nextAccompte = data.accompte ?? currentDoc.accompte ?? 0;
        const computed = validateAndComputeFactureAmounts(
          nextLignes,
          nextRemise,
          nextAccompte
        );
        safeData = {
          ...safeData,
          sousTotal: computed.sousTotal,
          remisePourcentage: computed.remisePourcentage,
          remiseMontant: computed.remiseMontant,
          totalTTC: computed.totalTTC,
          accompte: computed.accompte,
        };
      }

      const safeDataWithMeta =
        safeData.date !== undefined
          ? {
              ...safeData,
              dateYMD: toHotelYMD(safeData.date),
              moisYMD: toHotelYMD(safeData.date).slice(0, 7),
            }
          : safeData;

      await updateTenantDoc(tenantId, "factures", id, safeDataWithMeta);
      return { id, ...safeDataWithMeta };
    },
    onSuccess: (updated) => {
      qc.setQueryData<Facture[]>(facturesKeys.all(tenantId, user?.uid), (old) =>
        old ? old.map((f) => (f.id === updated.id ? { ...f, ...updated } : f)) : old
      );
      qc.invalidateQueries({ queryKey: facturesKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "reservations") });
    },
  });
}

export function useDeleteFacture() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (id: string) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const currentDoc = await fetchDoc<Facture>(tenantId, "factures", id);
      if (currentDoc) {
        if (!isProformaDocument(currentDoc)) {
          throw new Error(
            `Suppression impossible : La facture officielle ${currentDoc.numero} est un document comptable légal. Conformément aux normes fiscales et comptables, une facture officielle ne peut pas être supprimée. Pour annuler une facture émise, utilisez l'action « Annuler » afin de conserver la piste d'audit légale.`
          );
        }
        if (currentDoc.statut === "payee" || (Number(currentDoc.accompte || 0) > 0 && currentDoc.statut !== "annulee")) {
          throw new Error(
            `Suppression impossible : Ce document comporte un règlement ou un acompte encaissé. Vous devez régulariser ou annuler comptablement.`
          );
        }
      }
      await deleteTenantDoc(tenantId, "factures", id);
      return id;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: facturesKeys.all(tenantId, user?.uid) }),
  });
}

export function useValidateProforma() {
  const qc = useQueryClient();
  const { tenantId, config } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ id, newDate }: { id: string; newDate?: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeValidateProformaMutation(
        tenantId,
        { id, newDate },
        config?.invoicePrefix || "RESI",
        user?.email || user?.uid
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: facturesKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "stock") });
      qc.invalidateQueries({ queryKey: mouvementsStockKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "paiements") });
    },
  });
}
