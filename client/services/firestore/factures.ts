import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Facture, isProformaDocument } from "@shared/api";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import { fetchCollection, fetchDoc, createDoc, updateTenantDoc, getTenantDoc, deleteTenantDoc } from "./utils";
import { addDays } from "date-fns";
import { FicheTechnique } from "@shared/fiche-technique";
import { writeBatch, increment, runTransaction, doc } from "firebase/firestore";
import { db } from "@/services/firebase";

export const facturesKeys = {
  all: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "factures"),
};

export function useFactures() {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useQuery({
    queryKey: facturesKeys.all(tenantId, user?.uid),
    queryFn: async () => {
      if (!tenantId) return [];
      return fetchCollection<Facture>(tenantId, "factures");
    },
    enabled: !!tenantId,
  });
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
  const dStart = dateStr ? new Date(dateStr) : new Date();
  const year = isNaN(dStart.getFullYear()) ? new Date().getFullYear() : dStart.getFullYear();
  const isProforma = docType === "proforma" || docType === "devis";
  const counterDocName = isProforma ? `proformas_${year}` : `factures_${year}`;
  const yearPrefix = isProforma ? `PRO-${year}-` : `${invoicePrefix}-${year}-`;
  const counterRef = doc(db, `tenants/${tenantId}/counters/${counterDocName}`);

  let nextSequence = 1;
  try {
    await runTransaction(db, async (transaction) => {
      const counterDoc = await transaction.get(counterRef);
      if (!counterDoc.exists()) {
        transaction.set(counterRef, { current: 1 });
        nextSequence = 1;
      } else {
        nextSequence = counterDoc.data().current + 1;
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
 * Décrémente les stocks théoriques associés aux ingrédients des fiches techniques
 * pour les lignes d'une facture officielle Restaurant.
 */
export async function decrementStockForFactureLines(tenantId: string, lignes: any[]): Promise<boolean> {
  if (!lignes || lignes.length === 0) return false;
  try {
    const fiches = await fetchCollection<FicheTechnique>(tenantId, "fiches-techniques");
    const batch = writeBatch(db);
    let hasDecrement = false;

    // Calculer les quantités à décrémenter par produit
    const decrements: Record<string, number> = {};

    for (const ligne of lignes) {
      if (!ligne.menuItemId) continue;
      const fiche = fiches.find((f) => f.menuItemId === ligne.menuItemId);
      if (!fiche) continue;

      const substitutions = ligne.substitutions || [];
      const removedIds = new Set(substitutions.map((s: any) => s.removedProduitId));

      for (const ing of fiche.ingredients) {
        if (removedIds.has(ing.produitId)) continue;
        const qty = ing.quantite * (ligne.qte || 1);
        decrements[ing.produitId] = (decrements[ing.produitId] || 0) + qty;
      }

      for (const sub of substitutions) {
        const qty = sub.quantite * (ligne.qte || 1);
        decrements[sub.addedProduitId] = (decrements[sub.addedProduitId] || 0) + qty;
      }
    }

    if (Object.keys(decrements).length > 0) {
      const stockProduits = await fetchCollection<any>(tenantId, "stock");
      for (const [prodId, qtyToDecrement] of Object.entries(decrements)) {
        const prod = stockProduits.find((p) => p.id === prodId);
        if (prod) {
          const docRef = getTenantDoc(tenantId, "stock", prodId);
          batch.update(docRef, {
            stockTheorique: increment(-qtyToDecrement),
            updatedAt: new Date().toISOString(),
          });
          hasDecrement = true;
        }
      }
      if (hasDecrement) {
        await batch.commit();
        return true;
      }
    }
  } catch (err) {
    console.error("Erreur lors de la décrémentation du stock:", err);
  }
  return false;
}

/**
 * Réincrémente (restitue) les stocks lors de l'annulation d'une facture officielle Restaurant.
 */
export async function restoreStockForFactureLines(tenantId: string, lignes: any[]): Promise<boolean> {
  if (!lignes || lignes.length === 0) return false;
  try {
    const fiches = await fetchCollection<FicheTechnique>(tenantId, "fiches-techniques");
    const batch = writeBatch(db);
    let hasIncrement = false;

    const increments: Record<string, number> = {};

    for (const ligne of lignes) {
      if (!ligne.menuItemId) continue;
      const fiche = fiches.find((f) => f.menuItemId === ligne.menuItemId);
      if (!fiche) continue;

      const substitutions = ligne.substitutions || [];
      const removedIds = new Set(substitutions.map((s: any) => s.removedProduitId));

      for (const ing of fiche.ingredients) {
        if (removedIds.has(ing.produitId)) continue;
        const qty = ing.quantite * (ligne.qte || 1);
        increments[ing.produitId] = (increments[ing.produitId] || 0) + qty;
      }

      for (const sub of substitutions) {
        const qty = sub.quantite * (ligne.qte || 1);
        increments[sub.addedProduitId] = (increments[sub.addedProduitId] || 0) + qty;
      }
    }

    if (Object.keys(increments).length > 0) {
      const stockProduits = await fetchCollection<any>(tenantId, "stock");
      for (const [prodId, qtyToRestore] of Object.entries(increments)) {
        const prod = stockProduits.find((p) => p.id === prodId);
        if (prod) {
          const docRef = getTenantDoc(tenantId, "stock", prodId);
          batch.update(docRef, {
            stockTheorique: increment(qtyToRestore),
            updatedAt: new Date().toISOString(),
          });
          hasIncrement = true;
        }
      }
      if (hasIncrement) {
        await batch.commit();
        return true;
      }
    }
  } catch (err) {
    console.error("Erreur lors de la réincrémentation du stock:", err);
  }
  return false;
}

export function useCreateFacture() {
  const qc = useQueryClient();
  const { tenantId, config } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Omit<Facture, "id" | "date" | "dueDate" | "statut" | "numero"> & { date?: string; dueDate?: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      
      const dStart = payload.date ? new Date(payload.date) : new Date();
      const prefix = config?.invoicePrefix || "RESI";
      const docType = (payload.typeDocument as any) || "facture";
      const isOfficial = docType === "facture";

      // Numérotation séquentielle stricte
      const numero = await generateSequentialDocumentNumber(
        tenantId,
        docType,
        payload.date,
        prefix
      );

      // Décrémentation automatique du stock pour les factures officielles Restaurant
      let stockDecremente = false;
      if (payload.source === "Restaurant" && isOfficial && payload.lignes && payload.lignes.length > 0) {
        stockDecremente = await decrementStockForFactureLines(tenantId, payload.lignes);
      }
      
      const f: any = {
        numero,
        date: dStart.toISOString(),
        dueDate: payload.dueDate || addDays(dStart, 15).toISOString(),
        statut: "emise",
        stockDecremente,
        ...payload,
      };
      
      const createdFacture = await createDoc<Facture>(tenantId, "factures", f);
      return createdFacture;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: facturesKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "stock") });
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
      const currentDoc = await fetchDoc<Facture>(tenantId, "factures", id);
      
      // Si la facture était une facture officielle Restaurant dont les stocks avaient été décrémentés,
      // et qu'elle est maintenant annulée, on restitue les stocks automatiquement !
      let stockRestored = false;
      if (
        statut === "annulee" &&
        currentDoc &&
        currentDoc.source === "Restaurant" &&
        currentDoc.stockDecremente &&
        currentDoc.lignes &&
        currentDoc.lignes.length > 0
      ) {
        stockRestored = await restoreStockForFactureLines(tenantId, currentDoc.lignes);
      }

      await updateTenantDoc(tenantId, "factures", id, { 
        statut,
        ...(statut === "payee" && !currentDoc?.datePaiement ? { datePaiement: new Date().toISOString() } : {}),
        ...(stockRestored ? { stockDecremente: false } : {})
      });
      return true;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: facturesKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "stock") });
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
      await updateTenantDoc(tenantId, "factures", id, data);
      return { id, ...data };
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
      const currentDoc = await fetchDoc<Facture>(tenantId, "factures", id);
      if (!currentDoc) throw new Error("Document introuvable");

      // Si c'est un devis ou une proforma, attribution d'un numéro officiel séquentiel officiel
      let officialNumero = currentDoc.numero;
      if (isProformaDocument(currentDoc)) {
        officialNumero = await generateSequentialDocumentNumber(
          tenantId,
          "facture",
          newDate || currentDoc.date,
          config?.invoicePrefix || "RESI"
        );
      }

      // Si c'est une facture restaurant dont le stock n'avait pas encore été décompté :
      let stockDecremented = currentDoc.stockDecremente || false;
      if (currentDoc.source === "Restaurant" && !stockDecremented && currentDoc.lignes && currentDoc.lignes.length > 0) {
        const didDec = await decrementStockForFactureLines(tenantId, currentDoc.lignes);
        if (didDec) stockDecremented = true;
      }

      const updates: Partial<Facture> = {
        typeDocument: "facture",
        numero: officialNumero,
        numeroProformaInitiale: currentDoc.numeroProformaInitiale || currentDoc.numero,
        dateProformaInitiale: currentDoc.dateProformaInitiale || currentDoc.date,
        stockDecremente: stockDecremented,
        updatedAt: new Date().toISOString(),
      };
      if (newDate) {
        updates.date = newDate;
      }
      await updateTenantDoc(tenantId, "factures", id, updates);
      return { id, ...updates };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: facturesKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "stock") });
    },
  });
}
