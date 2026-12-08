import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Utilisateur } from "@shared/api";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import { fetchCollection, createDoc } from "./utils";
import { auth } from "@/services/firebase-auth";
import { normalizeRole } from "@/hooks/useRBAC";

export const usersKeys = {
  all: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "users"),
};

const DEFAULT_USERS = (tenantId: string): Omit<Utilisateur, "id">[] => [
  { nom: "Administrateur Système", login: `admin@${tenantId}.com`, role: "admin" },
  { nom: "Direction Générale", login: `direction@${tenantId}.com`, role: "direction" },
  { nom: "Responsable Hébergement", login: `hebergement@${tenantId}.com`, role: "resp_hebergement" },
  { nom: "Réception / Accueil", login: `reception@${tenantId}.com`, role: "reception" },
  { nom: "Chef Cuisinier", login: `cuisine@${tenantId}.com`, role: "cuisine" },
  { nom: "Comptable / Trésorerie", login: `compta@${tenantId}.com`, role: "comptable" },
];

export function useUsers() {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useQuery({
    queryKey: usersKeys.all(tenantId, user?.uid),
    queryFn: async () => {
      if (!tenantId) return [];
      const list = await fetchCollection<Utilisateur>(tenantId, "utilisateurs");
      if (!list || list.length === 0) {
        return [];
      }
      
      // Déduplication de sécurité par login / email
      const uniqueMap = new Map<string, Utilisateur>();
      for (const u of list) {
        const key = u.login ? u.login.toLowerCase().trim() : u.id;
        if (!uniqueMap.has(key)) {
          uniqueMap.set(key, u);
        }
      }
      return Array.from(uniqueMap.values());
    },
    enabled: !!tenantId,
  });
}

export function useCreateUser() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Omit<Utilisateur, "id"> & { password?: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");

      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error("Session expirée : veuillez vous reconnecter pour créer un utilisateur");
      }

      const { password, ...userData } = payload;
      if (!password || password.trim().length < 6) {
        throw new Error("Un mot de passe d'au moins 6 caractères est obligatoire");
      }

      const cleanData = {
        ...userData,
        login: userData.login.toLowerCase().trim(),
        role: normalizeRole(userData.role),
      };

      const token = await currentUser.getIdToken();
      const response = await fetch("/api/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...cleanData,
          password: password.trim(),
          tenantId,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.success || !data?.user) {
        throw new Error(data?.error || "Erreur lors de la création de l'utilisateur");
      }

      return data.user as Utilisateur;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: usersKeys.all(tenantId, user?.uid) }),
  });
}

export function useUpdateUser() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Partial<Utilisateur> & { id: string; password?: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");

      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error("Session expirée : veuillez vous reconnecter pour modifier un utilisateur");
      }

      const { id, password, ...data } = payload;
      const cleanData: Record<string, unknown> = { ...data };
      if (typeof cleanData.login === "string") {
        cleanData.login = cleanData.login.toLowerCase().trim();
      }
      if (typeof cleanData.role === "string") {
        cleanData.role = normalizeRole(cleanData.role);
      }

      const token = await currentUser.getIdToken();
      const response = await fetch(`/api/users/${encodeURIComponent(id)}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...cleanData,
          ...(password !== undefined ? { password } : {}),
          tenantId,
        }),
      });

      const resData = await response.json().catch(() => ({}));
      if (!response.ok || !resData?.success || !resData?.user) {
        throw new Error(resData?.error || "Erreur lors de la modification de l'utilisateur");
      }

      return resData.user as Utilisateur;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: usersKeys.all(tenantId, user?.uid) }),
  });
}

export function useDeleteUser() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");

      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error("Session expirée : veuillez vous reconnecter pour supprimer un utilisateur");
      }

      const token = await currentUser.getIdToken();
      const response = await fetch(
        `/api/users/${encodeURIComponent(id)}?tenantId=${encodeURIComponent(tenantId)}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const resData = await response.json().catch(() => ({}));
      if (!response.ok || !resData?.success) {
        throw new Error(resData?.error || "Erreur lors de la suppression de l'utilisateur");
      }

      return true;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: usersKeys.all(tenantId, user?.uid) }),
  });
}

export function useGenerateDefaultUsers() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const seeded: Utilisateur[] = [];
      const defaults = DEFAULT_USERS(tenantId);
      for (const u of defaults) {
        try {
          const created = await createDoc<Utilisateur>(tenantId, "utilisateurs", u);
          seeded.push(created);
        } catch (e) {
          console.error("Generate default user error", e);
        }
      }
      return seeded;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: usersKeys.all(tenantId, user?.uid) }),
  });
}
