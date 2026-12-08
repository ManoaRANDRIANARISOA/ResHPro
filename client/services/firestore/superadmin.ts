import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/services/firebase";
import { auth } from "@/services/firebase-auth";
import { TenantConfig, TenantPublicConfig, TenantSubscription } from "@shared/tenant";

export function useAllTenants() {
  return useQuery({
    queryKey: ["superadmin", "tenants"],
    queryFn: async () => {
      const snap = await getDocs(collection(db, "tenants"));
      const tenantIds = new Set<string>(snap.docs.map((d) => d.id));

      // Assurer que "demo" et les tenants historiques sont vérifiés
      tenantIds.add("demo");
      tenantIds.add("kanana");
      tenantIds.add("okalodge");

      const tenantsData = [];
      for (const tId of tenantIds) {
        try {
          const publicSnap = await getDocs(
            collection(db, `tenants/${tId}/publicConfig`)
          );
          const publicConf = publicSnap.docs
            .find((d) => d.id === "main")
            ?.data() as TenantPublicConfig | undefined;

          if (!publicConf && !snap.docs.some((d) => d.id === tId)) {
            continue;
          }

          const confSnap = await getDocs(collection(db, `tenants/${tId}/config`));
          const conf = confSnap.docs.find((d) => d.id === "main")?.data() as
            | TenantConfig
            | undefined;

          tenantsData.push({
            id: tId,
            publicConfig: publicConf,
            config: conf,
          });
        } catch (err) {
          console.warn(`Erreur lors de la récupération du tenant ${tId}:`, err);
        }
      }
      return tenantsData;
    },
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
