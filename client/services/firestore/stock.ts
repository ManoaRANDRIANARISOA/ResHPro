import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { StockProduit } from "@shared/api";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import { fetchCollection, fetchDoc, createDoc, updateTenantDoc, deleteTenantDoc } from "./utils";
import { limit, where } from "firebase/firestore";
import { FicheTechnique } from "@shared/fiche-technique";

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

export function useCreateStockProduit() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Omit<StockProduit, "id">) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return createDoc<StockProduit>(tenantId, "stock", payload);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: stockKeys.all(tenantId, user?.uid) }),
  });
}

export function useUpdateStockProduit() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Partial<StockProduit> & { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const { id, ...data } = payload;
      await updateTenantDoc(tenantId, "stock", id, data);
      return { id, ...data };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: stockKeys.all(tenantId, user?.uid) }),
  });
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
    mutationFn: async ({ id, justification, currentPertes }: { id: string; justification: { quantite: number; motif: string; date: string }; currentPertes: any[] }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const updatedPertes = [...(currentPertes || []), justification];
      await updateTenantDoc(tenantId, "stock", id, { pertesJustifiees: updatedPertes });
      return true;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: stockKeys.all(tenantId, user?.uid) }),
  });
}

