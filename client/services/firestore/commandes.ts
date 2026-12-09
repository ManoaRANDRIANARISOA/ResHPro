import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Commande } from "@shared/api";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import { fetchCollection, createDoc, updateTenantDoc, getTenantDoc, getTenantCollection, cleanData } from "./utils";
import { doc, runTransaction, where } from "firebase/firestore";
import { db } from "@/services/firebase";
import { MenuItem } from "@shared/api";
import { FicheTechnique } from "@shared/fiche-technique";
import {
  buildMouvementStockDoc,
  MOUVEMENTS_STOCK_COLLECTION,
  mouvementsStockKeys,
} from "./mouvementsStock";

export const commandesKeys = {
  all: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "commandes"),
  byReservation: (
    tenantId: string | null | undefined,
    uid: string | null | undefined,
    reservationId: string
  ) => tenantKey(tenantId, uid, "commandes", reservationId),
};

export function useReservationCommandes(reservationId: string) {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useQuery({
    queryKey: commandesKeys.byReservation(tenantId, user?.uid, reservationId),
    queryFn: async () => {
      if (!tenantId || !reservationId) return [];
      return fetchCollection<Commande>(tenantId, "commandes", where("reservationId", "==", reservationId));
    },
    enabled: !!tenantId && !!reservationId,
  });
}

export function useAddCommande() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Pick<Commande, "reservationId" | "menuItemId" | "quantite">) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const c: any = {
        statut: "saisie",
        ...payload,
      };
      return createDoc<Commande>(tenantId, "commandes", c);
    },
    onSuccess: (_d, v) =>
      qc.invalidateQueries({ queryKey: commandesKeys.byReservation(tenantId, user?.uid, v.reservationId) }),
  });
}

export function useSendBatch() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ reservationId }: { reservationId: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const commandes = await fetchCollection<Commande>(tenantId, "commandes", where("reservationId", "==", reservationId), where("statut", "==", "saisie"));
      
      const promises = commandes.map(c => 
        updateTenantDoc(tenantId, "commandes", c.id, { statut: "envoyee" })
      );
      
      await Promise.all(promises);
    },
    onSuccess: (_r, v) =>
      qc.invalidateQueries({ queryKey: commandesKeys.byReservation(tenantId, user?.uid, v.reservationId) }),
  });
}

export function useCancelCommande() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ id, motif }: { id: string, motif?: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      // Add motif to data if it's provided, otherwise just update statut
      const updateData: any = { statut: "annulee" };
      if (motif) {
        updateData.motif = motif;
      }
      await updateTenantDoc(tenantId, "commandes", id, updateData);
    },
    // We would need the reservationId to invalidate properly, assuming it's refetched or we invalidate all
    onSuccess: () => qc.invalidateQueries({ queryKey: commandesKeys.all(tenantId, user?.uid) }),
  });
}

export function useCancelPendingCommandesForReservation() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ reservationId }: { reservationId: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const commandes = await fetchCollection<Commande>(tenantId, "commandes", where("reservationId", "==", reservationId));
      
      const promises = commandes
        .filter(c => c.statut === "saisie" || c.statut === "envoyee")
        .map(c => updateTenantDoc(tenantId, "commandes", c.id, { statut: "annulee" }));
        
      await Promise.all(promises);
    },
    onSuccess: (_r, v) =>
      qc.invalidateQueries({ queryKey: commandesKeys.byReservation(tenantId, user?.uid, v.reservationId) }),
  });
}

export async function executeMarkCommandesServedMutation(
  tenantId: string,
  reservationId: string,
  userId?: string
): Promise<number> {
  const commandes = await fetchCollection<Commande>(
    tenantId,
    "commandes",
    where("reservationId", "==", reservationId),
    where("statut", "==", "envoyee")
  );
  if (commandes.length === 0) return 0;

  // Préchargement parallèle des plats et fiches techniques sans boucle N+1 séquentielle (M15)
  const uniqueMenuIds = Array.from(
    new Set(commandes.map((c) => c.menuItemId).filter(Boolean))
  );
  const menuSnaps = await Promise.all(
    uniqueMenuIds.map(async (mId) => {
      const m = await fetchCollection<MenuItem>(
        tenantId,
        "menu",
        where("__name__", "==", mId)
      ).catch(() => [] as MenuItem[]);
      return [mId, m[0]] as const;
    })
  );

  // Utiliser getDoc direct / fetchCollection fiches en parallèle
  const allFiches = await fetchCollection<FicheTechnique>(tenantId, "fiches-techniques");
  const fichesById = new Map(allFiches.map((f) => [f.id, f]));
  const fichesByMenuId = new Map(allFiches.map((f) => [f.menuItemId, f]));
  const menuById = new Map<string, MenuItem>();
  menuSnaps.forEach(([id, item]) => {
    if (item) menuById.set(id, item);
  });

  const deltas: Record<string, number> = {};
  for (const c of commandes) {
    if (!c.menuItemId) continue;
    const menuItem = menuById.get(c.menuItemId);
    const fiche = menuItem?.ficheTechniqueId
      ? fichesById.get(menuItem.ficheTechniqueId) || fichesByMenuId.get(c.menuItemId)
      : fichesByMenuId.get(c.menuItemId);
    if (!fiche || !fiche.ingredients) continue;

    const substitutions = c.substitutions || [];
    const removedIds = new Set(substitutions.map((s) => s.removedProduitId));

    for (const ing of fiche.ingredients) {
      if (removedIds.has(ing.produitId)) continue;
      const qtyToDeduct = (ing.quantite / (fiche.portions || 1)) * c.quantite;
      if (Number.isFinite(qtyToDeduct) && qtyToDeduct > 0) {
        deltas[ing.produitId] = (deltas[ing.produitId] || 0) + qtyToDeduct;
      }
    }

    for (const sub of substitutions) {
      const qtyToDeduct = sub.quantite * c.quantite;
      if (Number.isFinite(qtyToDeduct) && qtyToDeduct > 0) {
        deltas[sub.addedProduitId] = (deltas[sub.addedProduitId] || 0) + qtyToDeduct;
      }
    }
  }

  const deltaEntries = Object.entries(deltas);
  const nowIso = new Date().toISOString();

  await runTransaction(db, async (tx) => {
    const stockReads = await Promise.all(
      deltaEntries.map(async ([prodId, qty]) => {
        const ref = getTenantDoc(tenantId, "stock", prodId);
        const snap = await tx.get(ref);
        return { prodId, ref, snap, qty };
      })
    );
    const cmdReads = await Promise.all(
      commandes.map(async (c) => {
        const ref = getTenantDoc(tenantId, "commandes", c.id);
        const snap = await tx.get(ref);
        return { ref, snap };
      })
    );

    for (const { prodId, ref, snap, qty } of stockReads) {
      if (!snap.exists()) continue;
      const data = snap.data() as any;
      // E25 : si produit legacy sans stockTheorique, initialiser depuis stock réel avant déduction
      const currentTheory =
        typeof data?.stockTheorique === "number" && Number.isFinite(data.stockTheorique)
          ? data.stockTheorique
          : Number(data?.stock ?? 0);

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
            note: `Service table réservation ${reservationId}`,
            userId,
            date: nowIso,
          })
        )
      );
    }

    for (const { ref, snap } of cmdReads) {
      if (snap.exists() && snap.data()?.statut === "envoyee") {
        tx.update(ref, { statut: "servie", updatedAt: nowIso });
      }
    }
  });

  return commandes.length;
}

export function useMarkServed() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({ reservationId }: { reservationId: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeMarkCommandesServedMutation(
        tenantId,
        reservationId,
        user?.email || user?.uid
      );
    },
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: commandesKeys.byReservation(tenantId, user?.uid, v.reservationId) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "stock") });
      qc.invalidateQueries({ queryKey: mouvementsStockKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "factures") });
    },
  });
}

export function useEndOfService() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ reservationId }: { reservationId: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      // Mettre à jour le statut de la réservation à "terminee"
      await updateTenantDoc(tenantId, "reservations", reservationId, { statut: "terminee" });
    },
    onSuccess: (_r, _v) => {
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "reservations") });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "tables") });
    },
  });
}
