import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Chambre, ChambreMaintenance } from "@shared/api";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import { fetchCollection, createDoc, setDocWithId, deleteTenantDoc, updateTenantDoc } from "./utils";

export const chambresKeys = {
  all: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "chambres"),
  maintenance: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "roomMaintenance"),
};

export function sortChambres(list: Chambre[]): Chambre[] {
  return [...list].sort((a, b) => {
    if (a.ordre !== undefined && b.ordre !== undefined) return a.ordre - b.ordre;
    if (a.ordre !== undefined) return -1;
    if (b.ordre !== undefined) return 1;
    const numA = a.numero || "";
    const numB = b.numero || "";
    return numA.localeCompare(numB, undefined, { numeric: true, sensitivity: 'base' });
  });
}

export function useChambres() {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useQuery({
    queryKey: chambresKeys.all(tenantId, user?.uid),
    queryFn: async () => {
      if (!tenantId) return [];
      const list = await fetchCollection<Chambre>(tenantId, "chambres");
      return sortChambres(list);
    },
    enabled: !!tenantId,
  });
}

export function useCreateChambre() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Omit<Chambre, "id" | "tenantId">) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return createDoc<Chambre>(tenantId, "chambres", payload);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: chambresKeys.all(tenantId, user?.uid) }),
  });
}

export function useUpdateChambre() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Partial<Chambre> & { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const { id, ...data } = payload;
      await updateTenantDoc(tenantId, "chambres", id, data);
      return { id, ...data };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: chambresKeys.all(tenantId, user?.uid) }),
  });
}

export function useDeleteChambre() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      await deleteTenantDoc(tenantId, "chambres", id);
      return true;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: chambresKeys.all(tenantId, user?.uid) }),
  });
}

export function useRoomMaintenance() {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useQuery({
    queryKey: chambresKeys.maintenance(tenantId, user?.uid),
    queryFn: async () => {
      if (!tenantId) return [];
      return fetchCollection<ChambreMaintenance>(tenantId, "chambresMaintenance");
    },
    enabled: !!tenantId,
  });
}

export function useAddRoomMaintenance() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Pick<ChambreMaintenance, "chambreId" | "dateDebut" | "dateFin" | "notes">) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      // Mettre à jour le statut de la chambre
      await updateTenantDoc(tenantId, "chambres", payload.chambreId, { statut: "maintenance" });
      
      // Ajouter l'entrée de maintenance
      return createDoc<ChambreMaintenance>(tenantId, "chambresMaintenance", {
        ...payload,
        resolved: false
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: chambresKeys.maintenance(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: chambresKeys.all(tenantId, user?.uid) });
    },
  });
}

export function useRemoveRoomMaintenance() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (id: string) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      
      // Récupérer l'entrée pour avoir le chambreId
      const allMaint = await fetchCollection<ChambreMaintenance>(tenantId, "chambresMaintenance");
      const m = allMaint.find(x => x.id === id);
      
      if (m) {
        // Mettre à jour la chambre
        await updateTenantDoc(tenantId, "chambres", m.chambreId, { statut: "libre" });
        // Supprimer l'entrée de maintenance
        await deleteTenantDoc(tenantId, "chambresMaintenance", id);
      }
      return true;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: chambresKeys.maintenance(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: chambresKeys.all(tenantId, user?.uid) });
    },
  });
}
