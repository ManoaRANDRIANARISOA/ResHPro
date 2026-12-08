import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { TableResto } from "@shared/api";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import { fetchCollection, getTenantDoc, cleanData } from "./utils";
import { writeBatch } from "firebase/firestore";
import { db } from "@/services/firebase";

export const tablesKeys = {
  all: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "tables"),
};

export const DEFAULT_TABLES: TableResto[] = Array.from({ length: 12 }, (_, i) => ({
  id: `T${i + 1}`,
  numero: `T${i + 1}`,
  capacite: (i % 3 === 0 ? 6 : i % 2 === 0 ? 4 : 2),
  statut: 'libre',
}));

/**
 * Génère un identifiant technique immuable pour une nouvelle table (M07).
 */
export function generateStableTableId(existingIds?: Set<string>): string {
  const makeCandidate = () => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `tbl_${crypto.randomUUID().slice(0, 8)}`;
    }
    return `tbl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  };
  let id = makeCandidate();
  while (existingIds && existingIds.has(id)) {
    id = makeCandidate();
  }
  return id;
}

/**
 * Crée une nouvelle table dotée d'un id technique stable tout en proposant un numéro lisible.
 */
export function createNewTable(index: number, existingTables: TableResto[]): TableResto {
  const existingIds = new Set((existingTables || []).map((t) => t.id));
  const existingNums = new Set((existingTables || []).map((t) => t.numero));
  let numIndex = index + 1;
  while (existingNums.has(`T${numIndex}`)) {
    numIndex += 1;
  }
  return {
    id: generateStableTableId(existingIds),
    numero: `T${numIndex}`,
    capacite: index % 3 === 0 ? 6 : index % 2 === 0 ? 4 : 2,
    statut: "libre",
  };
}

/**
 * Renomme une table en modifiant uniquement `numero` et en conservant son `id` technique intact (M07).
 */
export function renameTablePreserveId(
  tables: TableResto[],
  index: number,
  newNumero: string
): TableResto[] {
  return tables.map((table, i) =>
    i === index ? { ...table, numero: newNumero } : table
  );
}

export function useTables() {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useQuery({
    queryKey: tablesKeys.all(tenantId, user?.uid),
    queryFn: async () => {
      if (!tenantId) return DEFAULT_TABLES;
      const list = await fetchCollection<TableResto>(tenantId, "tables");
      return (list && list.length > 0) ? list : DEFAULT_TABLES;
    },
    enabled: !!tenantId,
  });
}

/**
 * Persiste atomiquement la liste des tables via writeBatch :
 * ne supprime jamais une table simplement renommée (même `id`).
 */
export async function executeSaveTablesMutation(
  tenantId: string,
  newTables: TableResto[]
): Promise<TableResto[]> {
  const existing = await fetchCollection<TableResto>(tenantId, "tables");
  const nextIds = new Set(newTables.map((t) => t.id));
  const batch = writeBatch(db);
  const nowIso = new Date().toISOString();

  for (const ex of existing) {
    if (!nextIds.has(ex.id)) {
      batch.delete(getTenantDoc(tenantId, "tables", ex.id));
    }
  }

  for (const t of newTables) {
    batch.set(
      getTenantDoc(tenantId, "tables", t.id),
      cleanData({ ...t, tenantId, updatedAt: nowIso })
    );
  }

  await batch.commit();
  return newTables;
}

export function useSaveTables() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (newTables: TableResto[]) => {
      if (!tenantId) throw new Error("Tenant ID required");
      return executeSaveTablesMutation(tenantId, newTables);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: tablesKeys.all(tenantId, user?.uid) });
    },
  });
}

export function getAvailableTimeSlots(date: Date, service: "midi" | "soir"): string[] {
  // Simplification - A déplacer potentiellement dans une cloud function 
  // ou à traiter via les réservations du jour côté client
  if (service === "midi") {
    return ["12:00", "12:30", "13:00", "13:30"];
  }
  return ["19:00", "19:30", "20:00", "20:30", "21:00"];
}

export function checkTableAvailability(
  tableId: string,
  date: Date,
  time: string,
  reservations: any[]
): boolean {
  // Helper basique - la logique complète nécessite d'analyser les réservations
  return true; 
}
