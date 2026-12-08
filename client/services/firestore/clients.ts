import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import { fetchCollection, createDoc, updateTenantDoc, deleteTenantDoc } from "./utils";
import { limit, where } from "firebase/firestore";
import { Client } from "@shared/api";

export const clientsKeys = {
  all: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "clients"),
};

export function normalizeClientName(nom?: string | null): string {
  return (nom || "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizeClientPhone(tel?: string | null): string {
  return (tel || "").replace(/\s+/g, "").toLowerCase();
}

export function normalizeClientEmail(email?: string | null): string {
  return (email || "").trim().toLowerCase();
}

export function isGenericWalkInName(nom?: string | null): boolean {
  const n = normalizeClientName(nom);
  return n === "" || n === "-" || n === "client de passage" || n === "client";
}

export interface DuplicateClientCheckResult {
  exactMatch: Client | null;
  homonyms: Client[];
}

/**
 * Analyse les doublons clients selon E23 :
 * - Doublon exact : même nom normalisé ET (même téléphone non vide OU même email non vide)
 * - Homonyme : même nom normalisé (hors noms génériques "-" / "client de passage"), mais sans coordonnée identique -> jamais fusionné silencieusement
 */
export function findPotentialDuplicateClients(
  candidate: { nom: string; telephone?: string; email?: string },
  existingClients: Client[]
): DuplicateClientCheckResult {
  const cleanNom = normalizeClientName(candidate.nom);
  const cleanTel = normalizeClientPhone(candidate.telephone);
  const cleanEmail = normalizeClientEmail(candidate.email);

  if (!cleanNom) {
    return { exactMatch: null, homonyms: [] };
  }

  const activeClients = (existingClients || []).filter((c) => !c.archivedAt);
  const sameNameClients = activeClients.filter(
    (c) => normalizeClientName(c.nom) === cleanNom
  );

  let exactMatch: Client | null = null;
  for (const c of sameNameClients) {
    const cTel = normalizeClientPhone(c.telephone);
    const cEmail = normalizeClientEmail(c.email);
    const sameTel = Boolean(cleanTel && cTel && cleanTel === cTel);
    const sameEmail = Boolean(cleanEmail && cEmail && cleanEmail === cEmail);
    if (sameTel || sameEmail) {
      exactMatch = c;
      break;
    }
  }

  const homonyms = isGenericWalkInName(cleanNom)
    ? []
    : sameNameClients.filter((c) => c.id !== exactMatch?.id);

  return { exactMatch, homonyms };
}

export function useClients(options?: { includeArchived?: boolean }) {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  const includeArchived = Boolean(options?.includeArchived);
  return useQuery({
    queryKey: includeArchived
      ? [...clientsKeys.all(tenantId, user?.uid), "includeArchived"]
      : clientsKeys.all(tenantId, user?.uid),
    queryFn: async () => {
      if (!tenantId) return [];
      const rows = await fetchCollection<Client>(tenantId, "clients");
      return includeArchived ? rows : rows.filter((c) => !c.archivedAt);
    },
    enabled: !!tenantId,
  });
}

export async function executeCreateClientMutation(
  tenantId: string,
  payload: Partial<Client> & { nom: string; telephone?: string; forceCreate?: boolean }
): Promise<Client> {
  const cleanNom = payload.nom.trim();
  const cleanTel = (payload.telephone || "").trim();
  const cleanEmail = (payload.email || "").trim();
  const { forceCreate, ...clientFields } = payload;

  if (!forceCreate) {
    const existingClients = await fetchCollection<Client>(tenantId, "clients");
    const { exactMatch } = findPotentialDuplicateClients(
      { nom: cleanNom, telephone: cleanTel, email: cleanEmail },
      existingClients
    );

    if (exactMatch) {
      const updates: Partial<Client> = {};
      if (!exactMatch.telephone && cleanTel) updates.telephone = cleanTel;
      if (!exactMatch.email && cleanEmail) updates.email = cleanEmail;
      if (!exactMatch.agenceVoyage && payload.agenceVoyage) {
        updates.agenceVoyage = payload.agenceVoyage.trim();
      }
      if (!exactMatch.origine && payload.origine) {
        updates.origine = payload.origine.trim();
      }

      if (Object.keys(updates).length > 0) {
        await updateTenantDoc(tenantId, "clients", exactMatch.id, updates);
        return { ...exactMatch, ...updates };
      }
      return exactMatch;
    }
  }

  return createDoc<Client>(tenantId, "clients", {
    ...clientFields,
    nom: cleanNom,
    telephone: cleanTel || undefined,
    email: cleanEmail || undefined,
  });
}

export function useCreateClient() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (
      payload: Partial<Client> & { nom: string; telephone?: string; forceCreate?: boolean }
    ) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeCreateClientMutation(tenantId, payload);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: clientsKeys.all(tenantId, user?.uid) }),
  });
}

export function useUpdateClient() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ id, ...data }: Partial<Client> & { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      await updateTenantDoc(tenantId, "clients", id, data);
      return { id, ...data };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: clientsKeys.all(tenantId, user?.uid) }),
  });
}

export async function executeDeleteOrArchiveClientMutation(
  tenantId: string,
  clientId: string,
  archivedBy?: string
): Promise<{ id: string; action: "archived" | "deleted" }> {
  const [resMatch, facMatch] = await Promise.all([
    fetchCollection<any>(tenantId, "reservations", where("clientId", "==", clientId), limit(1)),
    fetchCollection<any>(tenantId, "factures", where("clientId", "==", clientId), limit(1)),
  ]);

  if (resMatch.length > 0 || facMatch.length > 0) {
    await updateTenantDoc(tenantId, "clients", clientId, {
      archivedAt: new Date().toISOString(),
      ...(archivedBy ? { archivedBy } : {}),
    });
    return { id: clientId, action: "archived" };
  }

  await deleteTenantDoc(tenantId, "clients", clientId);
  return { id: clientId, action: "deleted" };
}

export function useDeleteClient() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (clientId: string) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeDeleteOrArchiveClientMutation(
        tenantId,
        clientId,
        user?.email || user?.uid || undefined
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: clientsKeys.all(tenantId, user?.uid) }),
  });
}
