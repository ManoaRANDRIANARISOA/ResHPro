import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { StockProduit } from "@shared/api";
import { convertStockValuesForUnitChange, getUnitConversionFactor } from "@shared/domain/stockUnits";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import {
  fetchCollection,
  fetchDoc,
  updateTenantDoc,
  deleteTenantDoc,
  getTenantCollection,
  getTenantDoc,
  cleanData,
} from "./utils";
import { doc, limit, runTransaction, where } from "firebase/firestore";
import { db } from "@/services/firebase";
import { FicheTechnique } from "@shared/fiche-technique";
import {
  buildMouvementStockDoc,
  MOUVEMENTS_STOCK_COLLECTION,
  mouvementsStockKeys,
} from "./mouvementsStock";

export const stockKeys = {
  all: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "stock"),
};

export function useStockProduits(options?: { includeArchived?: boolean }) {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  const includeArchived = Boolean(options?.includeArchived);
  return useQuery({
    queryKey: includeArchived
      ? [...stockKeys.all(tenantId, user?.uid), "includeArchived"]
      : stockKeys.all(tenantId, user?.uid),
    queryFn: async () => {
      if (!tenantId) return [];
      const rows = await fetchCollection<StockProduit>(tenantId, "stock");
      return includeArchived ? rows : rows.filter((p) => !p.archivedAt);
    },
    enabled: !!tenantId,
  });
}

// Alias for backward compatibility
export const useStock = useStockProduits;

export async function executeCreateStockProduit(
  tenantId: string,
  payload: Omit<StockProduit, "id">,
  userId?: string
): Promise<StockProduit> {
  const stockQty = Math.max(0, Number(payload.stock ?? 0));
  const stockTheorique =
    typeof payload.stockTheorique === "number" && Number.isFinite(payload.stockTheorique)
      ? Math.max(0, payload.stockTheorique)
      : stockQty;
  const nowIso = new Date().toISOString();

  const newStockRef = doc(getTenantCollection(tenantId, "stock"));
  const docData: any = cleanData({
    ...payload,
    stock: stockQty,
    stockTheorique,
    ...(stockQty > 0 && !payload.dernierInventaire ? { dernierInventaire: nowIso } : {}),
    tenantId,
    createdAt: nowIso,
  });

  await runTransaction(db, async (tx) => {
    tx.set(newStockRef, docData);
    if (stockQty > 0) {
      const mvtRef = doc(getTenantCollection(tenantId, MOUVEMENTS_STOCK_COLLECTION));
      tx.set(
        mvtRef,
        cleanData(
          buildMouvementStockDoc({
            produitId: newStockRef.id,
            produitNom: payload.nom,
            unite: payload.unite,
            type: "Achat",
            quantite: stockQty,
            note: "Stock initial à la création",
            userId,
            date: nowIso,
          })
        )
      );
    }
  });

  return { id: newStockRef.id, ...docData } as StockProduit;
}

export function useCreateStockProduit() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Omit<StockProduit, "id">) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeCreateStockProduit(tenantId, payload, user?.email || user?.uid);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: stockKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: mouvementsStockKeys.all(tenantId, user?.uid) });
    },
  });
}

export async function executeUpdateStockProduit(
  tenantId: string,
  payload: Partial<StockProduit> & { id: string; confirmUnitConversion?: boolean },
  userId?: string
): Promise<Partial<StockProduit> & { id: string }> {
  const { id, confirmUnitConversion, ...rawData } = payload;
  const data: Partial<StockProduit> = { ...rawData };

  const current = await fetchDoc<StockProduit>(tenantId, "stock", id);
  if (!current) throw new Error("Produit de stock introuvable.");

  let referencingFiches: FicheTechnique[] = [];
  let unitFactor = 1;
  const isUnitChanging = Boolean(data.unite && data.unite !== current.unite);

  if (isUnitChanging && data.unite) {
    try {
      const allFiches = await fetchCollection<FicheTechnique>(tenantId, "fiches-techniques");
      referencingFiches = allFiches.filter((f) =>
        f.ingredients?.some((ing) => ing.produitId === id)
      );
    } catch {
      referencingFiches = [];
    }

    const conv = getUnitConversionFactor(current.unite, data.unite);
    if (referencingFiches.length > 0) {
      if (!conv.compatible || conv.factor === null) {
        throw new Error(
          `Changement d'unité impossible (${current.unite} → ${data.unite}) : ce produit est référencé dans ${referencingFiches.length} fiche(s) technique(s). Archivez-le ou mettez à jour les recettes manuellement.`
        );
      }
      unitFactor = conv.factor;
      if (unitFactor !== 1 && confirmUnitConversion === false) {
        throw new Error(
          `Confirmation requise pour convertir les quantités (${current.unite} → ${data.unite}) sur ${referencingFiches.length} fiche(s) technique(s).`
        );
      }
    } else if (conv.compatible && conv.factor !== null) {
      unitFactor = conv.factor;
    }
  }

  const nowIso = new Date().toISOString();

  await runTransaction(db, async (tx) => {
    const stockRef = getTenantDoc(tenantId, "stock", id);
    const stockSnap = await tx.get(stockRef);
    const latestCurrent = stockSnap.exists()
      ? ({ id: stockSnap.id, ...stockSnap.data() } as StockProduit)
      : current;

    const ficheSnaps = await Promise.all(
      referencingFiches.map(async (f) => {
        const ref = getTenantDoc(tenantId, "fiches-techniques", f.id);
        const snap = await tx.get(ref);
        return { ref, snap, fallback: f };
      })
    );

    const updateFields: Partial<StockProduit> & { updatedAt: string } = {
      ...data,
      updatedAt: nowIso,
    };

    if (isUnitChanging && unitFactor !== 1 && referencingFiches.length > 0) {
      const converted = convertStockValuesForUnitChange(latestCurrent, unitFactor);
      if (data.stock === undefined || data.stock === latestCurrent.stock) {
        updateFields.stock = converted.stock;
      }
      if (data.stockTheorique === undefined) {
        updateFields.stockTheorique = converted.stockTheorique;
      }
      if (data.seuilMin === undefined || data.seuilMin === latestCurrent.seuilMin) {
        updateFields.seuilMin = converted.seuilMin;
      }
      if (
        (data.prixUnitaire === undefined || data.prixUnitaire === latestCurrent.prixUnitaire) &&
        converted.prixUnitaire !== undefined
      ) {
        updateFields.prixUnitaire = converted.prixUnitaire;
      }
    }

    const oldPhysical = Number(latestCurrent.stock ?? 0);
    const expectedOldPhysicalInNewUnit =
      isUnitChanging && unitFactor !== 1
        ? Math.round(oldPhysical * unitFactor * 1_000_000) / 1_000_000
        : oldPhysical;
    const nextPhysical =
      updateFields.stock !== undefined
        ? Number(updateFields.stock)
        : expectedOldPhysicalInNewUnit;
    const physicalDelta = nextPhysical - expectedOldPhysicalInNewUnit;
    const physicalChanged =
      updateFields.stock !== undefined &&
      Number.isFinite(nextPhysical) &&
      Math.abs(physicalDelta) > 1e-6;

    if (physicalChanged) {
      updateFields.dernierInventaire = nowIso;
    }

    tx.update(stockRef, cleanData(updateFields));

    if (isUnitChanging && unitFactor !== 1 && data.unite && referencingFiches.length > 0) {
      for (const { ref, snap, fallback } of ficheSnaps) {
        const ficheData = snap.exists() ? (snap.data() as FicheTechnique) : fallback;
        const nextIngredients = (ficheData.ingredients || []).map((ing) =>
          ing.produitId === id
            ? {
                ...ing,
                quantite: Math.round(Number(ing.quantite) * unitFactor * 1_000_000) / 1_000_000,
                unite: data.unite!,
              }
            : ing
        );
        tx.update(
          ref,
          cleanData({
            ingredients: nextIngredients,
            version: Number((ficheData as any).version || 0) + 1,
            updatedAt: nowIso,
          })
        );
      }
    }

    if (physicalChanged) {
      const mvtRef = doc(getTenantCollection(tenantId, MOUVEMENTS_STOCK_COLLECTION));
      tx.set(
        mvtRef,
        cleanData(
          buildMouvementStockDoc({
            produitId: id,
            produitNom: updateFields.nom || latestCurrent.nom,
            unite: updateFields.unite || latestCurrent.unite,
            type: "Ajustement",
            quantite: Math.abs(physicalDelta),
            delta: physicalDelta,
            note: "Ajustement / inventaire physique",
            userId,
            date: nowIso,
          })
        )
      );
    }
  });

  return { id, ...data };
}

export function useUpdateStockProduit() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (
      payload: Partial<StockProduit> & { id: string; confirmUnitConversion?: boolean }
    ) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeUpdateStockProduit(tenantId, payload, user?.email || user?.uid);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: stockKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: mouvementsStockKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "fiches-techniques") });
    },
  });
}

export async function executeAddJustificationMutation(
  tenantId: string,
  {
    id,
    justification,
  }: {
    id: string;
    justification: { quantite: number; motif: string; date: string };
  },
  userId?: string
): Promise<{ id: string; perteId: string }> {
  const qty = Number(justification.quantite);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error("La quantité de perte justifiée doit être strictement positive.");
  }

  const lossId = `loss_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const nowIso = new Date().toISOString();
  const stockRef = getTenantDoc(tenantId, "stock", id);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(stockRef);
    if (!snap.exists()) {
      throw new Error("Produit de stock introuvable.");
    }
    const current = snap.data() as StockProduit;
    const existingPertes = Array.isArray(current.pertesJustifiees)
      ? current.pertesJustifiees
      : [];

    const newEntry = {
      id: lossId,
      quantite: qty,
      motif: justification.motif,
      date: justification.date || nowIso,
    };

    tx.update(
      stockRef,
      cleanData({
        pertesJustifiees: [...existingPertes, newEntry],
        updatedAt: nowIso,
      })
    );

    const mvtRef = doc(getTenantCollection(tenantId, MOUVEMENTS_STOCK_COLLECTION));
    tx.set(
      mvtRef,
      cleanData(
        buildMouvementStockDoc({
          produitId: id,
          produitNom: current.nom,
          unite: current.unite,
          type: "Perte",
          quantite: qty,
          delta: -qty,
          note: justification.motif || "Perte justifiée",
          userId,
          date: justification.date || nowIso,
        })
      )
    );
  });

  return { id, perteId: lossId };
}

export async function executeDeleteOrArchiveStockProduit(
  tenantId: string,
  id: string,
  archivedBy?: string
): Promise<{ id: string; action: "archived" | "deleted" }> {
  const current = await fetchDoc<StockProduit>(tenantId, "stock", id);
  let hasReferences =
    Boolean(current && Number(current.stockTheorique || 0) > 0) ||
    Boolean(current?.pertesJustifiees && current.pertesJustifiees.length > 0);

  if (!hasReferences) {
    try {
      const mvtMatch = await fetchCollection<any>(
        tenantId,
        "mouvements-stock",
        where("produitId", "==", id),
        limit(1)
      );
      if (mvtMatch.length > 0) hasReferences = true;
    } catch {
      // Ignorer si le rôle courant ne lit pas le journal des mouvements
    }
  }

  if (!hasReferences) {
    try {
      const fiches = await fetchCollection<FicheTechnique>(tenantId, "fiches-techniques");
      if (fiches.some((f) => f.ingredients?.some((ing) => ing.produitId === id))) {
        hasReferences = true;
      }
    } catch {
      // Ignorer si le rôle courant (ex. hébergement) ne lit pas fiches-techniques
    }
  }

  if (hasReferences) {
    await updateTenantDoc(tenantId, "stock", id, {
      archivedAt: new Date().toISOString(),
      ...(archivedBy ? { archivedBy } : {}),
    });
    return { id, action: "archived" };
  }

  await deleteTenantDoc(tenantId, "stock", id);
  return { id, action: "deleted" };
}

export function useDeleteStockProduit() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeDeleteOrArchiveStockProduit(
        tenantId,
        id,
        user?.email || user?.uid || undefined
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: stockKeys.all(tenantId, user?.uid) }),
  });
}

export function useAddJustification() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({
      id,
      justification,
    }: {
      id: string;
      justification: { quantite: number; motif: string; date: string };
      currentPertes?: any[];
    }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeAddJustificationMutation(
        tenantId,
        { id, justification },
        user?.email || user?.uid
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: stockKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: mouvementsStockKeys.all(tenantId, user?.uid) });
    },
  });
}

