import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FicheTechnique } from "@shared/fiche-technique";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import { fetchCollection, createDoc, deleteTenantDoc, getTenantDoc, cleanData } from "./utils";
import { runTransaction, where } from "firebase/firestore";
import { db } from "@/services/firebase";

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
      const f: any = { ...payload, version: 1 };
      return createDoc<FicheTechnique>(tenantId, "fiches-techniques", f);
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: fichesTechniquesKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: fichesTechniquesKeys.byMenuItem(tenantId, user?.uid, data.menuItemId) });
    },
  });
}

export async function executeUpdateFicheTechniqueMutation(
  tenantId: string,
  payload: Partial<FicheTechnique> & {
    id: string;
    expectedUpdatedAt?: string;
    expectedVersion?: number;
  }
) {
  const { id, expectedUpdatedAt, expectedVersion, ...data } = payload;
  const ficheRef = getTenantDoc(tenantId, "fiches-techniques", id);
  const nowIso = new Date().toISOString();

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ficheRef);
    if (!snap.exists()) {
      throw new Error("Fiche technique introuvable.");
    }
    const current = snap.data() as FicheTechnique;

    if (
      expectedVersion !== undefined &&
      current.version !== undefined &&
      expectedVersion !== current.version
    ) {
      throw new Error(
        "Conflit de modification : cette fiche technique a été modifiée par un autre utilisateur. Veuillez rafraîchir avant de réessayer."
      );
    }

    if (
      expectedUpdatedAt !== undefined &&
      current.updatedAt &&
      expectedUpdatedAt !== current.updatedAt
    ) {
      throw new Error(
        "Conflit de modification : cette fiche technique a été modifiée par un autre utilisateur. Veuillez rafraîchir avant de réessayer."
      );
    }

    const nextVersion = Number(current.version || 0) + 1;
    const updateData = cleanData({
      ...data,
      version: nextVersion,
      updatedAt: nowIso,
    });
    tx.update(ficheRef, updateData);
    return { id, ...updateData };
  });
}

export function useUpdateFicheTechnique() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (
      payload: Partial<FicheTechnique> & {
        id: string;
        expectedUpdatedAt?: string;
        expectedVersion?: number;
      }
    ) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeUpdateFicheTechniqueMutation(tenantId, payload);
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
