import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "@/services/firebase";
import { auth } from "@/services/firebase-auth";
import { TenantConfig, TenantPublicConfig, TenantSubscription } from "@shared/tenant";

export async function fetchAllTenantsSummary() {
  const snap = await getDocs(collection(db, "tenants"));
  const listedIds = new Set<string>(snap.docs.map((d) => d.id));
  const tenantIds = new Set<string>(listedIds);

  // Assurer que "demo" et les tenants historiques sont vérifiés
  tenantIds.add("demo");
  tenantIds.add("kanana");
  tenantIds.add("okalodge");

  const results = await Promise.all(
    Array.from(tenantIds).map(async (tId) => {
      try {
        const [publicSnap, confSnap] = await Promise.all([
          getDoc(doc(db, "tenants", tId, "publicConfig", "main")),
          getDoc(doc(db, "tenants", tId, "config", "main")),
        ]);

        const publicConf = publicSnap.exists()
          ? (publicSnap.data() as TenantPublicConfig)
          : undefined;
        const conf = confSnap.exists()
          ? (confSnap.data() as TenantConfig)
          : undefined;

        if (!publicConf && !listedIds.has(tId)) {
          return null;
        }

        return {
          id: tId,
          publicConfig: publicConf,
          config: conf,
        };
      } catch (err) {
        console.warn(`Erreur lors de la récupération du tenant ${tId}:`, err);
        return null;
      }
    })
  );

  return results.filter((t): t is NonNullable<typeof t> => t !== null);
}

export function useAllTenants(enabled = true) {
  return useQuery({
    queryKey: ["superadmin", "tenants"],
    queryFn: fetchAllTenantsSummary,
    enabled,
  });
}

interface ProvisionPayload {
  tenantId: string;
  nom: string;
  themePrimary: string;
  themeSecondary: string;
  logoUrl: string;
  nif?: string;
  stat?: string;
  rcs?: string;
  adresse?: string;
  telephone?: string;
  email?: string;
  modules: {
    hebergement: boolean;
    restaurant: boolean;
    stock: boolean;
    fichesTechniques: boolean;
    analyseEcarts: boolean;
    rhPlanningPaie?: boolean;
  };
  invoicePrefix: string;
  subscription?: TenantSubscription;
}

async function callSuperAdminApi<T>(path: string, body: unknown): Promise<T> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Session Super-Admin expirée : veuillez vous reconnecter.");
  }

  const token = await currentUser.getIdToken();
  const response = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.success) {
    throw new Error(data?.error || `Erreur serveur (${response.status})`);
  }

  return data as T;
}

export function useProvisionTenant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: ProvisionPayload) => {
      const data = await callSuperAdminApi<{ success: true; tenantId: string }>(
        "/api/superadmin/provision",
        payload
      );
      return data.tenantId;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["superadmin", "tenants"] });
    },
  });
}

/**
 * Renouveler ou modifier la souscription d'un locataire
 */
export function useUpdateTenantSubscription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      tenantId,
      subscription,
    }: {
      tenantId: string;
      subscription: TenantSubscription;
    }) => {
      await callSuperAdminApi("/api/superadmin/subscription", {
        tenantId,
        subscription,
      });
      return { tenantId, subscription };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["superadmin", "tenants"] });
    },
  });
}

/**
 * Modifier les modules actifs d'un locataire (config/main uniquement)
 */
export function useUpdateTenantModules() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      tenantId,
      modules,
    }: {
      tenantId: string;
      modules: TenantConfig["modules"];
    }) => {
      await callSuperAdminApi("/api/superadmin/modules", {
        tenantId,
        modules,
      });
      return { tenantId, modules };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["superadmin", "tenants"] });
    },
  });
}

/**
 * Suspendre ou Réactiver un locataire en 1 clic (statut lu côté serveur en transaction)
 */
export function useToggleTenantSuspension() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      tenantId,
    }: {
      tenantId: string;
      currentStatus?: string;
      currentEndDate?: string;
    }) => {
      const data = await callSuperAdminApi<{
        success: true;
        newStatus: "active" | "suspended";
      }>("/api/superadmin/suspension", { tenantId });
      return { tenantId, newStatus: data.newStatus };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["superadmin", "tenants"] });
    },
  });
}
