import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AvanceSalaire, Employe, PlanningShift } from "@shared/api";

const { storeState, createDocMock, updateTenantDocMock } = vi.hoisted(() => ({
  storeState: {
    docs: new Map<string, any>(),
    autoIdCounter: 0,
  },
  createDocMock: vi.fn(),
  updateTenantDocMock: vi.fn(),
}));

function cloneVal<T>(v: T): T {
  if (v && typeof v === "object" && (v as any)._methodName === "deleteField") {
    return v;
  }
  if (Array.isArray(v)) return v.map(cloneVal) as unknown as T;
  if (v && typeof v === "object") {
    const out: Record<string, any> = {};
    for (const [k, val] of Object.entries(v)) {
      out[k] = cloneVal(val);
    }
    return out as T;
  }
  return v;
}

function matchesConstraints(item: Record<string, any>, constraints: any[]): boolean {
  return constraints.every((c) => {
    if (!c || !c.field) return true;
    const val = item[c.field];
    if (c.op === "==") return val === c.val;
    if (c.op === ">=") return typeof val === "string" && val >= c.val;
    if (c.op === "<=") return typeof val === "string" && val <= c.val;
    return true;
  });
}

vi.mock("@/services/firebase", () => ({ db: {} }));
vi.mock("@/services/firebase-auth", () => ({ auth: {} }));
vi.mock("@/contexts/TenantContext", () => ({
  useTenant: () => ({ tenantId: "t1" }),
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { uid: "u1" } }),
}));

vi.mock("firebase/firestore", () => ({
  where: vi.fn((field: string, op: string, val: any) => ({ field, op, val })),
  deleteField: vi.fn(() => ({ _methodName: "deleteField" })),
  runTransaction: async (_db: unknown, cb: (tx: any) => Promise<any>) => {
    const snapshot = new Map<string, any>();
    storeState.docs.forEach((v, k) => snapshot.set(k, cloneVal(v)));
    const stagedWrites = new Map<string, any>();
    const stagedDeletes = new Set<string>();
    let writeStarted = false;

    const tx = {
      get: async (ref: { path: string; id?: string }) => {
        if (writeStarted) {
          throw new Error("Firestore invariant violated: read after write");
        }
        const data = storeState.docs.get(ref.path);
        return {
          ref,
          id: ref.id || ref.path.split("/").pop(),
          exists: () => data !== undefined,
          data: () => cloneVal(data),
        };
      },
      set: (ref: { path: string }, data: any) => {
        writeStarted = true;
        stagedDeletes.delete(ref.path);
        stagedWrites.set(ref.path, cloneVal(data));
      },
      update: (ref: { path: string }, partial: Record<string, any>) => {
        writeStarted = true;
        const base = stagedWrites.has(ref.path)
          ? stagedWrites.get(ref.path)
          : cloneVal(storeState.docs.get(ref.path));
        if (!base) throw new Error(`Missing doc for update ${ref.path}`);
        const merged = { ...base };
        for (const [k, v] of Object.entries(partial || {})) {
          if (v && typeof v === "object" && (v as any)._methodName === "deleteField") {
            delete merged[k];
          } else {
            merged[k] = cloneVal(v);
          }
        }
        stagedWrites.set(ref.path, merged);
      },
      delete: (ref: { path: string }) => {
        writeStarted = true;
        stagedWrites.delete(ref.path);
        stagedDeletes.add(ref.path);
      },
    };

    try {
      const result = await cb(tx);
      stagedDeletes.forEach((k) => storeState.docs.delete(k));
      stagedWrites.forEach((v, k) => storeState.docs.set(k, v));
      return result;
    } catch (err) {
      storeState.docs = snapshot;
      throw err;
    }
  },
}));

vi.mock("./utils", () => ({
  fetchCollection: async (
    tenantId: string,
    collectionName: string,
    ...constraints: any[]
  ) => {
    const prefix = `tenants/${tenantId}/${collectionName}/`;
    const items: any[] = [];
    storeState.docs.forEach((val, key) => {
      if (key.startsWith(prefix)) {
        const id = key.slice(prefix.length);
        const docItem = { id, ...cloneVal(val) };
        if (matchesConstraints(docItem, constraints)) {
          items.push(docItem);
        }
      }
    });
    return items;
  },
  createDoc: createDocMock.mockImplementation(
    async (tenantId: string, collectionName: string, data: any) => {
      storeState.autoIdCounter += 1;
      const id = `${collectionName}-${storeState.autoIdCounter}`;
      const saved = { ...cloneVal(data), tenantId };
      storeState.docs.set(`tenants/${tenantId}/${collectionName}/${id}`, saved);
      return { id, ...saved };
    }
  ),
  updateTenantDoc: updateTenantDocMock.mockImplementation(
    async (tenantId: string, collectionName: string, docId: string, data: any) => {
      const path = `tenants/${tenantId}/${collectionName}/${docId}`;
      const existing = storeState.docs.get(path) || {};
      storeState.docs.set(path, { ...existing, ...cloneVal(data) });
    }
  ),
  deleteTenantDoc: vi.fn(),
  setDocWithId: vi.fn(),
  getTenantDoc: (tenantId: string, col: string, id: string) => ({
    path: `tenants/${tenantId}/${col}/${id}`,
    id,
  }),
  cleanData: (obj: any) => cloneVal(obj),
}));

import {
  buildDeterministicBulletinId,
  executeCopyWeekPlanningMutation,
  executeCreateAvanceSalaireMutation,
  executeDeleteBulletinPaieMutation,
  executeGenerateBulletinsBatchMutation,
} from "./rh";

const activeEmp: Employe = {
  id: "emp1",
  matricule: "EMP-001",
  nom: "RAZAFY",
  prenom: "Jean",
  departement: "restaurant",
  poste: "Serveur",
  typeContrat: "CDI",
  dateEmbauche: "2024-01-01",
  statut: "actif",
  telephone: "0341234567",
  salaireBase: 500000,
  tauxHoraire: 3000,
  modePaiement: "especes",
  assujettiCnaps: false,
  assujettiOstie: false,
  assujettiIrsa: false,
};

describe("rh service Lot 4 (E14, E15, §10.6)", () => {
  beforeEach(() => {
    storeState.docs.clear();
    storeState.autoIdCounter = 0;
    createDocMock.mockClear();
    updateTenantDocMock.mockClear();
  });

  it("E14 : génère un bulletin déterministe idempotent et déduit uniquement les avances approuvées en transaction", async () => {
    const avApproved: AvanceSalaire = {
      id: "av1",
      employeId: "emp1",
      employeNom: "RAZAFY Jean",
      moisConcerne: "2026-12",
      dateDemande: "2026-12-02",
      montant: 50000,
      motif: "Acompte approuvé",
      statut: "approuve",
      modeVersement: "especes",
    };
    const avPending: AvanceSalaire = {
      id: "av2",
      employeId: "emp1",
      employeNom: "RAZAFY Jean",
      moisConcerne: "2026-12",
      dateDemande: "2026-12-03",
      montant: 30000,
      motif: "En attente",
      statut: "en_attente",
      modeVersement: "especes",
    };

    storeState.docs.set("tenants/t1/avances_salaire/av1", avApproved);
    storeState.docs.set("tenants/t1/avances_salaire/av2", avPending);

    // 2 exécutions sur la même période (idempotence)
    const firstRun = await executeGenerateBulletinsBatchMutation("t1", {
      periode: "2026-12",
      employes: [activeEmp],
      avances: [avApproved, avPending],
      pointages: [],
    });
    const secondRun = await executeGenerateBulletinsBatchMutation("t1", {
      periode: "2026-12",
      employes: [activeEmp],
      avances: [avApproved, avPending],
      pointages: [],
    });

    const expectedId = buildDeterministicBulletinId("2026-12", "emp1");
    expect(firstRun).toHaveLength(1);
    expect(firstRun[0].id).toBe(expectedId);
    expect(firstRun[0].avancesDeduites).toBe(50000);
    expect(firstRun[0].avanceIdsDeduites).toEqual(["av1"]);
    expect(secondRun).toHaveLength(0);

    // L'avance approuvée est passée à deduit + bulletinPaieId ; l'attente reste intacte
    expect(storeState.docs.get("tenants/t1/avances_salaire/av1")).toMatchObject({
      statut: "deduit",
      bulletinPaieId: expectedId,
    });
    expect(storeState.docs.get("tenants/t1/avances_salaire/av2")).toMatchObject({
      statut: "en_attente",
    });
  });

  it("E14 : supprime un bulletin brouillon en ré-ouvrant ses avances et refuse de supprimer un bulletin payé", async () => {
    const bulletinId = "2026-12_emp1";
    storeState.docs.set(`tenants/t1/avances_salaire/av1`, {
      employeId: "emp1",
      employeNom: "RAZAFY Jean",
      moisConcerne: "2026-12",
      dateDemande: "2026-12-01",
      montant: 50000,
      motif: "Acompte",
      statut: "deduit",
      bulletinPaieId: bulletinId,
      modeVersement: "especes",
    });
    storeState.docs.set(`tenants/t1/bulletins_paie/${bulletinId}`, {
      numero: "PAY-202612-001",
      employeId: "emp1",
      periode: "2026-12",
      statut: "brouillon",
      avanceIdsDeduites: ["av1"],
    });

    await executeDeleteBulletinPaieMutation("t1", bulletinId);

    expect(storeState.docs.get(`tenants/t1/bulletins_paie/${bulletinId}`)).toBeUndefined();
    const restoredAvance = storeState.docs.get("tenants/t1/avances_salaire/av1");
    expect(restoredAvance.statut).toBe("approuve");
    expect(restoredAvance.bulletinPaieId).toBeUndefined();

    // Un bulletin payé est strictement protégé
    storeState.docs.set("tenants/t1/bulletins_paie/2026-12_emp2", {
      numero: "PAY-202612-002",
      employeId: "emp2",
      periode: "2026-12",
      statut: "paye",
    });
    await expect(
      executeDeleteBulletinPaieMutation("t1", "2026-12_emp2")
    ).rejects.toThrow(/payé/i);
  });

  it("E15 : rejette via Zod toute création d'avance de montant <= 0 ou invalide", async () => {
    await expect(
      executeCreateAvanceSalaireMutation("t1", {
        employeId: "emp1",
        employeNom: "RAZAFY Jean",
        moisConcerne: "2026-12",
        dateDemande: "2026-12-05",
        montant: 0,
        motif: "Invalide",
        statut: "approuve",
        modeVersement: "especes",
      })
    ).rejects.toThrow();

    await expect(
      executeCreateAvanceSalaireMutation("t1", {
        employeId: "emp1",
        employeNom: "RAZAFY Jean",
        moisConcerne: "2026-12",
        dateDemande: "2026-12-05",
        montant: -10000,
        motif: "Négatif",
        statut: "approuve",
        modeVersement: "especes",
      })
    ).rejects.toThrow();

    expect(createDocMock).not.toHaveBeenCalled();
  });

  it("§10.6 : copie une semaine de planning sans créer de doublon sur (employeId, date, heureDebut, heureFin)", async () => {
    const sourceShift1: Omit<PlanningShift, "id"> = {
      employeId: "emp1",
      employeNom: "RAZAFY Jean",
      departement: "restaurant",
      date: "2026-12-07",
      heureDebut: "08:00",
      heureFin: "16:00",
      type: "travail",
      statut: "confirme",
    };
    const sourceShift2: Omit<PlanningShift, "id"> = {
      employeId: "emp1",
      employeNom: "RAZAFY Jean",
      departement: "restaurant",
      date: "2026-12-08",
      heureDebut: "08:00",
      heureFin: "16:00",
      type: "travail",
      statut: "confirme",
    };
    // Shift déjà existant sur la semaine cible (2026-12-14 = 2026-12-07 + 7j)
    const targetExisting: Omit<PlanningShift, "id"> = {
      employeId: "emp1",
      employeNom: "RAZAFY Jean",
      departement: "restaurant",
      date: "2026-12-14",
      heureDebut: "08:00",
      heureFin: "16:00",
      type: "travail",
      statut: "planifie",
    };

    storeState.docs.set("tenants/t1/planning_shifts/s1", sourceShift1);
    storeState.docs.set("tenants/t1/planning_shifts/s2", sourceShift2);
    storeState.docs.set("tenants/t1/planning_shifts/t-exist", targetExisting);

    const firstCopy = await executeCopyWeekPlanningMutation("t1", {
      sourceStart: "2026-12-07",
      targetStart: "2026-12-14",
    });

    expect(firstCopy).toEqual({ createdCount: 1, skippedCount: 1 });

    // Deuxième copie identique : tout est ignoré, 0 doublon créé
    const secondCopy = await executeCopyWeekPlanningMutation("t1", {
      sourceStart: "2026-12-07",
      targetStart: "2026-12-14",
    });
    expect(secondCopy).toEqual({ createdCount: 0, skippedCount: 2 });
  });
});
