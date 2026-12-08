import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FicheTechnique } from "@shared/fiche-technique";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import { fetchCollection, fetchDoc, createDoc, updateTenantDoc, deleteTenantDoc } from "./utils";
import { where } from "firebase/firestore";

export const fichesTechniquesKeys = {
  all: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "fiches-techniques"),
  byMenuItem: (tenantId: string | null | undefined, uid: string | null | undefined, menuItemId: string) =>
    tenantKey(tenantId, uid, "fiches-techniques", menuItemId),
};

export function useFichesTechniques() {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useQuery({
    queryKey: fichesTechniquesKeys.all(tenantId, user?.uid),
    queryFn: async () => {
      if (!tenantId) return [];
      return fetchCollection<FicheTechnique>(tenantId, "fiches-techniques");
    },
    enabled: !!tenantId,
  });
}

export function useFicheTechnique(menuItemId: string | null) {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useQuery({
    queryKey: fichesTechniquesKeys.byMenuItem(tenantId, user?.uid, menuItemId || ""),
    queryFn: async () => {
      if (!tenantId || !menuItemId) return null;
      const fiches = await fetchCollection<FicheTechnique>(
        tenantId,
        "fiches-techniques",
        where("menuItemId", "==", menuItemId)
      );
      return fiches.length > 0 ? fiches[0] : null;
    },
    enabled: !!tenantId && !!menuItemId,
  });
}

export function useCreateFicheTechnique() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Omit<FicheTechnique, "id" | "createdAt" | "updatedAt">) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const f: any = { ...payload };
      return createDoc<FicheTechnique>(tenantId, "fiches-techniques", f);
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: fichesTechniquesKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: fichesTechniquesKeys.byMenuItem(tenantId, user?.uid, data.menuItemId) });
    },
  });
}

export function useUpdateFicheTechnique() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Partial<FicheTechnique> & { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const { id, ...data } = payload;
      await updateTenantDoc(tenantId, "fiches-techniques", id, data);
      return { id, ...data };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: fichesTechniquesKeys.all(tenantId, user?.uid) });
    },
  });
}

export function useDeleteFicheTechnique() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      await deleteTenantDoc(tenantId, "fiches-techniques", id);
      return true;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: fichesTechniquesKeys.all(tenantId, user?.uid) }),
  });
}
