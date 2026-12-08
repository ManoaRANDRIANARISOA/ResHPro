import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Evenement } from "@shared/api";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import { fetchCollection, createDoc, updateTenantDoc, deleteTenantDoc } from "./utils";

export const eventsKeys = {
  all: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "events"),
};

export function useEvenements() {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useQuery({
    queryKey: eventsKeys.all(tenantId, user?.uid),
    queryFn: async () => {
      if (!tenantId) return [];
      return fetchCollection<Evenement>(tenantId, "evenements");
    },
    enabled: !!tenantId,
  });
}

export function useCreateEvenement() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Omit<Evenement, "id">) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return createDoc<Evenement>(tenantId, "evenements", payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: eventsKeys.all(tenantId, user?.uid) });
      // Invalidation des factures si besoin dans un contexte global
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "factures") });
    },
  });
}

export function useUpdateEvenement() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Partial<Evenement> & { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const { id, ...data } = payload;
      await updateTenantDoc(tenantId, "evenements", id, data);
      return { id, ...data };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: eventsKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "factures") });
    },
  });
}

export function useDeleteEvenement() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (id: string) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      await deleteTenantDoc(tenantId, "evenements", id);
      return id;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: eventsKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: tenantKey(tenantId, user?.uid, "factures") });
    },
  });
}

