import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Employe,
  PlanningShift,
  PointagePresence,
  AvanceSalaire,
  BulletinPaie,
  PrimeItem,
  CotisationItem,
} from "@shared/api";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import {
  fetchCollection,
  createDoc,
  updateTenantDoc,
  deleteTenantDoc,
  setDocWithId,
  getTenantDoc,
  cleanData,
} from "./utils";
import { where, QueryConstraint, runTransaction, deleteField } from "firebase/firestore";
import { db } from "@/services/firebase";
import {
  computeEmployeePayroll,
  filterEligibleAvancesForPayroll,
  validateAvanceSalaireCreate,
  validateAvanceSalaireUpdate,
} from "@shared/domain/rhPayroll";
import { addDays, format, parseISO, startOfWeek } from "date-fns";

export const rhKeys = {
  root: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "rh"),
  employes: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "rh", "employes"),
  shiftsPrefix: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "rh", "shifts"),
  shifts: (tenantId?: string | null, uid?: string | null, filters?: any) =>
    tenantKey(tenantId, uid, "rh", "shifts", filters),
  pointagesPrefix: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "rh", "pointages"),
  pointages: (tenantId?: string | null, uid?: string | null, mois?: string | string[]) =>
    tenantKey(
      tenantId,
      uid,
      "rh",
      "pointages",
      Array.isArray(mois) ? [...new Set(mois)].sort().join(",") : mois
    ),
  avancesPrefix: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "rh", "avances"),
  avances: (tenantId?: string | null, uid?: string | null, mois?: string) =>
    tenantKey(tenantId, uid, "rh", "avances", mois),
  bulletinsPrefix: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "rh", "bulletins"),
  bulletins: (tenantId?: string | null, uid?: string | null, mois?: string) =>
    tenantKey(tenantId, uid, "rh", "bulletins", mois),
};

// ==========================================
// 1. GESTION DES EMPLOYÉS
// ==========================================

export function useEmployes() {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useQuery({
    queryKey: rhKeys.employes(tenantId, user?.uid),
    queryFn: async () => {
      if (!tenantId) return [];
      const list = await fetchCollection<Employe>(tenantId, "employes");
      return (list || []).sort((a, b) => (a.nom || "").localeCompare(b.nom || ""));
    },
    enabled: !!tenantId,
  });
}

export function useCreateEmploye() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Omit<Employe, "id">) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return await createDoc<Employe>(tenantId, "employes", payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.employes(tenantId, user?.uid) });
    },
  });
}

export function useUpdateEmploye() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ id, ...data }: Partial<Employe> & { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      await updateTenantDoc(tenantId, "employes", id, data);
      return { id, ...data };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.employes(tenantId, user?.uid) });
    },
  });
}

export function useDeleteEmploye() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (id: string) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      await deleteTenantDoc(tenantId, "employes", id);
      return id;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.employes(tenantId, user?.uid) });
    },
  });
}

// ==========================================
// 2. PLANNING & SHIFTS DES ÉQUIPES
// ==========================================

export function usePlanningShifts(filters?: {
  dateDebut?: string;
  dateFin?: string;
  departement?: string;
  employeId?: string;
}) {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useQuery({
    queryKey: rhKeys.shifts(tenantId, user?.uid, filters),
    queryFn: async () => {
      if (!tenantId) return [];
      const constraints: QueryConstraint[] = [];
      if (filters?.dateDebut) {
        constraints.push(where("date", ">=", filters.dateDebut));
      }
      if (filters?.dateFin) {
        constraints.push(where("date", "<=", filters.dateFin));
      }
      const list = await fetchCollection<PlanningShift>(
        tenantId,
        "planning_shifts",
        ...constraints
      );

      let filtered = list || [];
      if (filters?.departement && filters.departement !== "tous" && filters.departement !== "all") {
        filtered = filtered.filter((s) => s.departement === filters.departement);
      }
      if (filters?.employeId && filters.employeId !== "tous" && filters.employeId !== "all") {
        filtered = filtered.filter((s) => s.employeId === filters.employeId);
      }

      return filtered;
    },
    enabled: !!tenantId,
  });
}

export function useCreatePlanningShift() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Omit<PlanningShift, "id">) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return await createDoc<PlanningShift>(tenantId, "planning_shifts", payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.shiftsPrefix(tenantId, user?.uid) });
    },
  });
}

export function useBatchCreatePlanningShifts() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (shifts: Omit<PlanningShift, "id">[]) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const createdList: PlanningShift[] = [];
      for (const s of shifts) {
        const created = await createDoc<PlanningShift>(tenantId, "planning_shifts", s);
        createdList.push(created);
      }
      return createdList;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.shiftsPrefix(tenantId, user?.uid) });
    },
  });
}

export function useUpdatePlanningShift() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({
      id,
      ...data
    }: Partial<PlanningShift> & { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      await updateTenantDoc(tenantId, "planning_shifts", id, data);
      return { id, ...data };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.shiftsPrefix(tenantId, user?.uid) });
    },
  });
}

export function useDeletePlanningShift() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (id: string) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      await deleteTenantDoc(tenantId, "planning_shifts", id);
      return id;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.shiftsPrefix(tenantId, user?.uid) });
    },
  });
}

export interface CopyWeekPlanningResult {
  createdCount: number;
  skippedCount: number;
}

function makeShiftDedupKey(
  employeId: string,
  date: string,
  heureDebut: string,
  heureFin: string
): string {
  return `${employeId}::${date}::${heureDebut}::${heureFin}`;
}

export async function executeCopyWeekPlanningMutation(
  tenantId: string,
  {
    sourceStart,
    targetStart,
  }: {
    sourceStart: string; // YYYY-MM-DD (lundi source)
    targetStart: string; // YYYY-MM-DD (lundi cible)
  }
): Promise<CopyWeekPlanningResult> {
  if (!tenantId) throw new Error("Tenant ID is required");

  const sourceStartDate = parseISO(sourceStart);
  const sourceEndDate = addDays(sourceStartDate, 6);
  const targetStartDate = parseISO(targetStart);
  const targetEndDate = addDays(targetStartDate, 6);

  const [sourceShifts, existingTargetShifts] = await Promise.all([
    fetchCollection<PlanningShift>(
      tenantId,
      "planning_shifts",
      where("date", ">=", format(sourceStartDate, "yyyy-MM-dd")),
      where("date", "<=", format(sourceEndDate, "yyyy-MM-dd"))
    ),
    fetchCollection<PlanningShift>(
      tenantId,
      "planning_shifts",
      where("date", ">=", format(targetStartDate, "yyyy-MM-dd")),
      where("date", "<=", format(targetEndDate, "yyyy-MM-dd"))
    ),
  ]);

  if (!sourceShifts || sourceShifts.length === 0) {
    throw new Error("Aucun shift trouvé sur la semaine source sélectionnée.");
  }

  const existingKeys = new Set<string>(
    (existingTargetShifts || []).map((s) =>
      makeShiftDedupKey(s.employeId, s.date, s.heureDebut, s.heureFin)
    )
  );

  const shiftsToCreate: Omit<PlanningShift, "id">[] = [];
  let skippedCount = 0;

  for (const s of sourceShifts) {
    const shiftDate = parseISO(s.date);
    const dayOffset = Math.round(
      (shiftDate.getTime() - sourceStartDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    const targetDateStr = format(addDays(targetStartDate, dayOffset), "yyyy-MM-dd");
    const dedupKey = makeShiftDedupKey(
      s.employeId,
      targetDateStr,
      s.heureDebut,
      s.heureFin
    );

    if (existingKeys.has(dedupKey)) {
      skippedCount++;
      continue;
    }

    existingKeys.add(dedupKey);
    const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = s;
    shiftsToCreate.push({
      ...rest,
      date: targetDateStr,
      statut: "planifie",
    });
  }

  for (const shift of shiftsToCreate) {
    await createDoc<PlanningShift>(tenantId, "planning_shifts", shift);
  }

  return {
    createdCount: shiftsToCreate.length,
    skippedCount,
  };
}

export function useCopyWeekPlanning() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (params: {
      sourceStart: string;
      targetStart: string;
    }) => executeCopyWeekPlanningMutation(tenantId!, params),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.shiftsPrefix(tenantId, user?.uid) });
    },
  });
}

// ==========================================
// 3. POINTAGES & PRÉSENCES
// ==========================================

export function normalizePointageMonths(mois?: string | string[]): string[] {
  if (!mois) return [];
  const raw = Array.isArray(mois) ? mois : [mois];
  return Array.from(new Set(raw.filter((m) => typeof m === "string" && /^\d{4}-\d{2}$/.test(m)))).sort();
}

export function usePointages(mois?: string | string[]) {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  const months = normalizePointageMonths(mois);
  return useQuery({
    queryKey: rhKeys.pointages(tenantId, user?.uid, months.length > 0 ? months : undefined),
    queryFn: async () => {
      if (!tenantId) return [];
      const constraints: QueryConstraint[] = [];
      if (months.length === 1) {
        constraints.push(where("date", ">=", `${months[0]}-01`));
        constraints.push(where("date", "<=", `${months[0]}-31`));
      } else if (months.length > 1) {
        constraints.push(where("date", ">=", `${months[0]}-01`));
        constraints.push(where("date", "<=", `${months[months.length - 1]}-31`));
      }
      const list = await fetchCollection<PointagePresence>(
        tenantId,
        "pointages",
        ...constraints
      );
      if (months.length > 1) {
        return (list || []).filter((p) => months.some((m) => (p.date || "").startsWith(m)));
      }
      return list || [];
    },
    enabled: !!tenantId,
  });
}

export function useSavePointage() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (pointage: Partial<PointagePresence> & { employeId: string; date: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      const docId = `${pointage.employeId}_${pointage.date}`;
      const saved = await setDocWithId<PointagePresence>(
        tenantId,
        "pointages",
        docId,
        pointage
      );
      return saved;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.pointagesPrefix(tenantId, user?.uid) });
    },
  });
}

// ==========================================
// 4. AVANCES & ACOMPTES SUR SALAIRE
// ==========================================

export function useAvancesSalaire(mois?: string) {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useQuery({
    queryKey: rhKeys.avances(tenantId, user?.uid, mois),
    queryFn: async () => {
      if (!tenantId) return [];
      const constraints: QueryConstraint[] = [];
      if (mois) {
        constraints.push(where("moisConcerne", "==", mois));
      }
      const list = await fetchCollection<AvanceSalaire>(
        tenantId,
        "avances_salaire",
        ...constraints
      );
      return (list || []).sort((a, b) => (b.dateDemande || "").localeCompare(a.dateDemande || ""));
    },
    enabled: !!tenantId,
  });
}

export async function executeCreateAvanceSalaireMutation(
  tenantId: string,
  payload: Omit<AvanceSalaire, "id">
): Promise<AvanceSalaire> {
  if (!tenantId) throw new Error("Tenant ID is required");
  const validated = validateAvanceSalaireCreate(payload);
  return await createDoc<AvanceSalaire>(tenantId, "avances_salaire", validated);
}

export function useCreateAvanceSalaire() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Omit<AvanceSalaire, "id">) =>
      executeCreateAvanceSalaireMutation(tenantId!, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.avancesPrefix(tenantId, user?.uid) });
    },
  });
}

export async function executeUpdateAvanceSalaireMutation(
  tenantId: string,
  { id, ...data }: Partial<AvanceSalaire> & { id: string }
): Promise<Partial<AvanceSalaire> & { id: string }> {
  if (!tenantId) throw new Error("Tenant ID is required");
  const validated = validateAvanceSalaireUpdate(data);
  await updateTenantDoc(tenantId, "avances_salaire", id, validated);
  return { id, ...validated };
}

export function useUpdateAvanceSalaire() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Partial<AvanceSalaire> & { id: string }) =>
      executeUpdateAvanceSalaireMutation(tenantId!, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.avancesPrefix(tenantId, user?.uid) });
    },
  });
}

export function useDeleteAvanceSalaire() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (id: string) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      await deleteTenantDoc(tenantId, "avances_salaire", id);
      return id;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.avancesPrefix(tenantId, user?.uid) });
    },
  });
}

// ==========================================
// 5. GESTION DE LA PAIE & BULLETINS
// ==========================================

export function useBulletinsPaie(mois?: string) {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useQuery({
    queryKey: rhKeys.bulletins(tenantId, user?.uid, mois),
    queryFn: async () => {
      if (!tenantId) return [];
      const constraints: QueryConstraint[] = [];
      if (mois) {
        constraints.push(where("periode", "==", mois));
      }
      const list = await fetchCollection<BulletinPaie>(
        tenantId,
        "bulletins_paie",
        ...constraints
      );
      return (list || []).sort((a, b) => (a.employeNom || "").localeCompare(b.employeNom || ""));
    },
    enabled: !!tenantId,
  });
}

export function useCreateBulletinPaie() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (payload: Omit<BulletinPaie, "id">) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return await createDoc<BulletinPaie>(tenantId, "bulletins_paie", payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.bulletinsPrefix(tenantId, user?.uid) });
    },
  });
}

export function useUpdateBulletinPaie() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({
      id,
      ...data
    }: Partial<BulletinPaie> & { id: string }) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      await updateTenantDoc(tenantId, "bulletins_paie", id, data);
      return { id, ...data };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.bulletinsPrefix(tenantId, user?.uid) });
    },
  });
}

export function buildDeterministicBulletinId(
  periode: string,
  employeId: string
): string {
  return `${periode}_${employeId}`;
}

export async function executeDeleteBulletinPaieMutation(
  tenantId: string,
  id: string
): Promise<string> {
  if (!tenantId) throw new Error("Tenant ID is required");

  // Pré-recherche défensive des avances pointant vers ce bulletin (y compris si avanceIdsDeduites absent)
  const linkedByQuery = await fetchCollection<AvanceSalaire>(
    tenantId,
    "avances_salaire",
    where("bulletinPaieId", "==", id)
  );

  await runTransaction(db, async (transaction) => {
    const bulletinRef = getTenantDoc(tenantId, "bulletins_paie", id);
    const bulletinSnap = await transaction.get(bulletinRef);
    if (!bulletinSnap.exists()) {
      return;
    }

    const bulletin = bulletinSnap.data() as BulletinPaie;
    if (bulletin.statut === "paye") {
      throw new Error(
        "Impossible de supprimer un bulletin de paie déjà marqué comme payé."
      );
    }

    const candidateAvanceIds = Array.from(
      new Set([
        ...(Array.isArray(bulletin.avanceIdsDeduites)
          ? bulletin.avanceIdsDeduites
          : []),
        ...(linkedByQuery || []).map((a) => a.id),
      ].filter((avId): avId is string => Boolean(avId)))
    );

    const avanceRefs = candidateAvanceIds.map((avId) =>
      getTenantDoc(tenantId, "avances_salaire", avId)
    );
    const avanceSnaps = await Promise.all(
      avanceRefs.map((ref) => transaction.get(ref))
    );

    const nowIso = new Date().toISOString();
    avanceSnaps.forEach((avSnap, idx) => {
      if (!avSnap.exists()) return;
      const avData = avSnap.data() as AvanceSalaire;
      if (avData.statut === "deduit" || avData.bulletinPaieId === id) {
        transaction.update(
          avanceRefs[idx],
          cleanData({
            statut: "approuve",
            bulletinPaieId: deleteField(),
            updatedAt: nowIso,
          })
        );
      }
    });

    transaction.delete(bulletinRef);
  });

  return id;
}

export function useDeleteBulletinPaie() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (id: string) =>
      executeDeleteBulletinPaieMutation(tenantId!, id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.bulletinsPrefix(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: rhKeys.avancesPrefix(tenantId, user?.uid) });
    },
  });
}

export async function executeGenerateBulletinsBatchMutation(
  tenantId: string,
  {
    periode,
    employes,
    avances,
    pointages,
  }: {
    periode: string;
    employes: Employe[];
    avances: AvanceSalaire[];
    pointages: PointagePresence[];
  }
): Promise<BulletinPaie[]> {
  if (!tenantId) throw new Error("Tenant ID is required");

  const existingBulletins = await fetchCollection<BulletinPaie>(
    tenantId,
    "bulletins_paie",
    where("periode", "==", periode)
  );

  const existingByEmpMap = new Map<string, BulletinPaie>();
  (existingBulletins || []).forEach((b) => existingByEmpMap.set(b.employeId, b));

  const activeEmployes = (employes || []).filter((e) => e.statut === "actif");
  const generatedList: BulletinPaie[] = [];
  let seq = (existingBulletins || []).length + 1;

  for (const emp of activeEmployes) {
    if (existingByEmpMap.has(emp.id)) {
      continue;
    }

    const deterministicId = buildDeterministicBulletinId(periode, emp.id);
    const candidateAvances = filterEligibleAvancesForPayroll(
      avances,
      emp.id,
      periode
    );
    const numeroSeq = String(seq).padStart(3, "0");
    const numero = `PAY-${periode.replace("-", "")}-${numeroSeq}`;

    const createdBulletin = await runTransaction<BulletinPaie | null>(
      db,
      async (transaction) => {
        const bulletinRef = getTenantDoc(tenantId, "bulletins_paie", deterministicId);
        const existingSnap = await transaction.get(bulletinRef);
        if (existingSnap.exists()) {
          // Idempotent : déjà généré en parallèle
          return null;
        }

        const candidateRefs = candidateAvances
          .filter((a): a is AvanceSalaire & { id: string } => Boolean(a.id))
          .map((a) => ({
            avance: a,
            ref: getTenantDoc(tenantId, "avances_salaire", a.id),
          }));

        const avanceSnaps = await Promise.all(
          candidateRefs.map((entry) => transaction.get(entry.ref))
        );

        const verifiedAvances: AvanceSalaire[] = [];
        const refsToMarkDeduit: ReturnType<typeof getTenantDoc>[] = [];

        avanceSnaps.forEach((snap, idx) => {
          if (!snap.exists()) return;
          const data = snap.data() as AvanceSalaire;
          if (
            data.employeId === emp.id &&
            data.moisConcerne === periode &&
            data.statut === "approuve" &&
            !data.bulletinPaieId &&
            typeof data.montant === "number" &&
            Number.isFinite(data.montant) &&
            data.montant > 0
          ) {
            verifiedAvances.push({ ...data, id: candidateRefs[idx].avance.id });
            refsToMarkDeduit.push(candidateRefs[idx].ref);
          }
        });

        const nowIso = new Date().toISOString();
        const payrollPayload = computeEmployeePayroll({
          employe: emp,
          periode,
          pointages,
          avances: verifiedAvances,
          numero,
          dateEmission: nowIso,
        });

        const docData = cleanData({
          ...payrollPayload,
          tenantId,
          createdAt: nowIso,
        });

        transaction.set(bulletinRef, docData);
        for (const avRef of refsToMarkDeduit) {
          transaction.update(
            avRef,
            cleanData({
              statut: "deduit",
              bulletinPaieId: deterministicId,
              updatedAt: nowIso,
            })
          );
        }

        return { id: deterministicId, ...docData } as BulletinPaie;
      }
    );

    if (createdBulletin) {
      generatedList.push(createdBulletin);
      existingByEmpMap.set(emp.id, createdBulletin);
      seq++;
    }
  }

  return generatedList;
}

/**
 * Générateur en lot (Batch) des bulletins de paie pour un mois donné (E14, E15, E16)
 */
export function useGenerateBulletinsBatch() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (params: {
      periode: string;
      employes: Employe[];
      avances: AvanceSalaire[];
      pointages: PointagePresence[];
    }) => executeGenerateBulletinsBatchMutation(tenantId!, params),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.bulletinsPrefix(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: rhKeys.avancesPrefix(tenantId, user?.uid) });
    },
  });
}

// ==========================================
// 6. DONNÉES DE DÉMONSTRATION (SEED RH)
// ==========================================

const DEFAULT_EMPLOYES: Omit<Employe, "id">[] = [
  {
    matricule: "EMP-001",
    nom: "RAZAFY",
    prenom: "Jean Claude",
    departement: "restaurant",
    poste: "Chef de Rang / Maître d'Hôtel",
    typeContrat: "CDI",
    dateEmbauche: "2024-01-15",
    statut: "actif",
    telephone: "034 12 345 67",
    email: "jean.razafy@hotel.mg",
    cin: "101 234 567 890",
    adresse: "Lot IV B 12 Ambohipo",
    salaireBase: 650000,
    tauxHoraire: 3750,
    modePaiement: "mobile_money",
    coordonneesPaiement: {
      fournisseurMobile: "MVola",
      numeroMobile: "034 12 345 67",
    },
    assujettiCnaps: true,
    tauxCnapsSalarial: 0.01,
    cnapsNumber: "CN-987654",
    assujettiOstie: true,
    tauxOstieSalarial: 0.01,
    ostieNumber: "OST-112233",
    assujettiIrsa: true,
    nbEnfantsCharge: 2,
  },
  {
    matricule: "EMP-002",
    nom: "ANDRIANINA",
    prenom: "Fara Mialy",
    departement: "cuisine",
    poste: "Chef de Partie / Cuisine Chaude",
    typeContrat: "CDI",
    dateEmbauche: "2023-06-01",
    statut: "actif",
    telephone: "033 98 765 43",
    email: "fara.andrianina@hotel.mg",
    cin: "101 456 789 012",
    adresse: "Lot II K 45 Itaosy",
    salaireBase: 750000,
    tauxHoraire: 4330,
    modePaiement: "virement",
    coordonneesPaiement: {
      banque: "BNI Madagascar",
      rib: "00004 00123 98765432101 45",
    },
    assujettiCnaps: true,
    tauxCnapsSalarial: 0.01,
    cnapsNumber: "CN-445566",
    assujettiOstie: true,
    tauxOstieSalarial: 0.01,
    ostieNumber: "OST-778899",
    assujettiIrsa: true,
    nbEnfantsCharge: 1,
  },
  {
    matricule: "EMP-003",
    nom: "RABENASOLO",
    prenom: "Hery",
    departement: "reception",
    poste: "Réceptionniste Polyvalent",
    typeContrat: "CDI",
    dateEmbauche: "2024-03-01",
    statut: "actif",
    telephone: "032 55 444 33",
    email: "hery.rabenasolo@hotel.mg",
    cin: "101 789 012 345",
    adresse: "Lot VB 32 Ankadifotsy",
    salaireBase: 600000,
    tauxHoraire: 3460,
    modePaiement: "mobile_money",
    coordonneesPaiement: {
      fournisseurMobile: "Orange Money",
      numeroMobile: "032 55 444 33",
    },
    assujettiCnaps: true,
    tauxCnapsSalarial: 0.01,
    cnapsNumber: "CN-112233",
    assujettiOstie: true,
    tauxOstieSalarial: 0.01,
    ostieNumber: "OST-445566",
    assujettiIrsa: true,
    nbEnfantsCharge: 0,
  },
  {
    matricule: "EMP-004",
    nom: "RAKOTOMALALA",
    prenom: "Soa Marie",
    departement: "hebergement",
    poste: "Gouvernante / Femme de chambre",
    typeContrat: "CDI",
    dateEmbauche: "2024-02-10",
    statut: "actif",
    telephone: "034 77 888 99",
    email: "soa.rakoto@hotel.mg",
    cin: "101 999 888 777",
    adresse: "Lot IA 18 Talatamaty",
    salaireBase: 500000,
    tauxHoraire: 2880,
    modePaiement: "especes",
    assujettiCnaps: true,
    tauxCnapsSalarial: 0.01,
    cnapsNumber: "CN-667788",
    assujettiOstie: true,
    tauxOstieSalarial: 0.01,
    ostieNumber: "OST-998877",
    assujettiIrsa: true,
    nbEnfantsCharge: 3,
  },
  {
    matricule: "EMP-005",
    nom: "RAMAROSON",
    prenom: "Luc",
    departement: "bar",
    poste: "Barman & Mixologue",
    typeContrat: "CDD",
    dateEmbauche: "2024-05-01",
    dateFinContrat: "2024-11-30",
    statut: "actif",
    telephone: "034 00 112 23",
    email: "luc.bar@hotel.mg",
    cin: "101 333 222 111",
    adresse: "Lot TR 54 Isoraka",
    salaireBase: 550000,
    tauxHoraire: 3170,
    modePaiement: "mobile_money",
    coordonneesPaiement: {
      fournisseurMobile: "MVola",
      numeroMobile: "034 00 112 23",
    },
    assujettiCnaps: true,
    tauxCnapsSalarial: 0.01,
    cnapsNumber: "CN-334455",
    assujettiOstie: true,
    tauxOstieSalarial: 0.01,
    ostieNumber: "OST-223344",
    assujettiIrsa: true,
    nbEnfantsCharge: 0,
  },
  {
    matricule: "EMP-006",
    nom: "RAVELO",
    prenom: "Tsiry",
    departement: "restaurant",
    poste: "Serveur Extra / Renfort Week-end",
    typeContrat: "Extra",
    dateEmbauche: "2024-07-01",
    statut: "actif",
    telephone: "033 11 223 34",
    cin: "101 555 444 333",
    adresse: "Lot AZ 21 Analamahitsy",
    salaireBase: 350000,
    tauxHoraire: 3000,
    modePaiement: "especes",
    assujettiCnaps: false, // Extra non éligible
    assujettiOstie: false,
    assujettiIrsa: false,
    nbEnfantsCharge: 0,
  },
];

export function useSeedDefaultRHData() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error("Tenant ID is required");

      // 1. Vérifier si des employés existent déjà
      const existing = await fetchCollection<Employe>(tenantId, "employes");
      const createdEmployes: Employe[] = [];

      if (!existing || existing.length === 0) {
        for (const emp of DEFAULT_EMPLOYES) {
          const created = await createDoc<Employe>(tenantId, "employes", emp);
          createdEmployes.push(created);
        }
      } else {
        createdEmployes.push(...existing);
      }

      // 2. Créer des shifts sur la semaine courante
      const today = new Date();
      const currentMonday = startOfWeek(today, { weekStartsOn: 1 });

      const sampleShifts: Omit<PlanningShift, "id">[] = [];
      const shiftPatterns = [
        { start: "07:00", end: "15:30", type: "travail" as const, poste: "Service Matin & Déjeuner", tache: "Mise en place buffet petit-déjeuner et accueil" },
        { start: "11:00", end: "15:00", type: "coupure" as const, poste: "Service Déjeuner", tache: "Prise des commandes & service table" },
        { start: "15:00", end: "23:00", type: "travail" as const, poste: "Service Soir & Dîner", tache: "Service dîner et fermeture caisse restaurant" },
        { start: "08:00", end: "16:30", type: "travail" as const, poste: "Nettoyage Chambres Étages", tache: "Recouche chambres 1 à 8 et réassort linge" },
        { start: "22:00", end: "06:00", type: "travail" as const, poste: "Veilleur Réception Nuit", tache: "Accueil arrivées tardives et ronde de nuit" },
      ];

      for (let day = 0; day < 7; day++) {
        const d = addDays(currentMonday, day);
        const dateStr = format(d, "yyyy-MM-dd");

        createdEmployes.forEach((emp, idx) => {
          // Repos pour chaque employé un ou deux jours dans la semaine
          const isRepos = (idx === 0 && day === 1) || (idx === 1 && day === 0) || (idx === 2 && day === 6) || (idx === 3 && day === 2) || (idx === 4 && day === 0) || (idx === 5 && (day < 4)); // Extra que ven/sam/dim
          if (isRepos) {
            sampleShifts.push({
              employeId: emp.id,
              employeNom: `${emp.nom} ${emp.prenom}`.trim(),
              departement: emp.departement,
              date: dateStr,
              heureDebut: "00:00",
              heureFin: "00:00",
              type: "repos",
              notes: "Repos hebdomadaire légal",
              statut: "confirme",
            });
          } else {
            const pattern = shiftPatterns[idx % shiftPatterns.length];
            sampleShifts.push({
              employeId: emp.id,
              employeNom: `${emp.nom} ${emp.prenom}`.trim(),
              departement: emp.departement,
              date: dateStr,
              heureDebut: pattern.start,
              heureFin: pattern.end,
              pauseMinutes: 30,
              type: pattern.type,
              posteAffecte: pattern.poste,
              tache: pattern.tache,
              statut: "confirme",
            });
          }
        });
      }

      for (const s of sampleShifts) {
        await createDoc<PlanningShift>(tenantId, "planning_shifts", s);
      }

      // 3. Créer une avance sur salaire type
      if (createdEmployes.length > 0) {
        const currentMonth = format(today, "yyyy-MM");
        await createDoc<AvanceSalaire>(tenantId, "avances_salaire", {
          employeId: createdEmployes[0].id,
          employeNom: `${createdEmployes[0].nom} ${createdEmployes[0].prenom}`.trim(),
          moisConcerne: currentMonth,
          dateDemande: format(today, "yyyy-MM-dd"),
          dateVersement: format(today, "yyyy-MM-dd"),
          montant: 100000,
          motif: "Avance fête familiale / urgence",
          statut: "approuve",
          modeVersement: "mobile_money",
          referencePaiement: "MV-88992211",
        });
      }

      return true;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: rhKeys.root(tenantId, user?.uid) });
    },
  });
}
