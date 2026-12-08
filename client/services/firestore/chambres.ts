import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { limit, where } from "firebase/firestore";
import { Chambre, ChambreMaintenance } from "@shared/api";
import { toHotelYMD } from "@shared/hotelDates";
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
    return numA.localeCompare(numB, undefined, { numeric: true, sensitivity: "base" });
  });
}

export function useChambres(options?: { includeArchived?: boolean }) {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  const includeArchived = Boolean(options?.includeArchived);
  return useQuery({
    queryKey: [
      ...chambresKeys.all(tenantId, user?.uid),
      includeArchived ? "all" : "active",
    ],
    queryFn: async () => {
      if (!tenantId) return [];
      // ADR-003 : jamais de where("archivedAt", "==", null) ; filtrage côté client après lecture
      const list = await fetchCollection<Chambre>(tenantId, "chambres");
      const filtered = includeArchived ? list : list.filter((c) => !c.archivedAt);
      return sortChambres(filtered);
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

/**
 * E24 : si la chambre possède des réservations historiques (requête bornée limit(1)),
 * archivage soft-delete (`archivedAt`, `archivedBy`) pour préserver l'historique du calendrier.
 */
export async function executeDeleteOrArchiveChambre(
  tenantId: string,
  id: string,
  archivedBy?: string
): Promise<{ id: string; archived: boolean }> {
  const [refsByArray, refsByLegacyField] = await Promise.all([
    fetchCollection<{ id: string }>(
      tenantId,
      "reservations",
      where("chambreIds", "array-contains", id),
      limit(1)
    ),
    fetchCollection<{ id: string }>(
      tenantId,
      "reservations",
      where("chambreId", "==", id),
      limit(1)
    ),
  ]);

  if (refsByArray.length > 0 || refsByLegacyField.length > 0) {
    await updateTenantDoc(tenantId, "chambres", id, {
      archivedAt: new Date().toISOString(),
      archivedBy: archivedBy || "system",
    });
    return { id, archived: true };
  }

  await deleteTenantDoc(tenantId, "chambres", id);
  return { id, archived: false };
}

export function useDeleteChambre() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeDeleteOrArchiveChambre(
        tenantId,
        id,
        user?.email || user?.uid || "system"
      );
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
    mutationFn: async (
      payload: Pick<ChambreMaintenance, "chambreId" | "dateDebut" | "dateFin" | "notes">
    ) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const startYMD = toHotelYMD(payload.dateDebut);
      const endYMD = toHotelYMD(payload.dateFin);
      if (!startYMD || !endYMD || endYMD <= startYMD) {
        throw new Error("La période de maintenance doit comporter une date de fin postérieure au début.");
      }

      // E26 : ne jamais basculer chambre.statut à "maintenance" lors de l'ajout d'une période datée
      return createDoc<ChambreMaintenance>(tenantId, "chambresMaintenance", {
        ...payload,
        resolved: false,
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
      // E26 : ne jamais forcer chambre.statut = "libre" lors de la suppression d'une période
      await deleteTenantDoc(tenantId, "chambresMaintenance", id);
      return true;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: chambresKeys.maintenance(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: chambresKeys.all(tenantId, user?.uid) });
    },
  });
}
