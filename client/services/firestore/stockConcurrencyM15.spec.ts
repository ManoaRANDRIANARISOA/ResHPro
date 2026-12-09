import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FicheTechnique } from "@shared/fiche-technique";

const {
  fetchCollectionMock,
  fetchDocMock,
  getDocsMock,
  getDocMock,
  whereMock,
  storeState,
} = vi.hoisted(() => ({
  fetchCollectionMock: vi.fn(),
  fetchDocMock: vi.fn(),
  getDocsMock: vi.fn(),
  getDocMock: vi.fn(),
  whereMock: vi.fn((f: string, op: string, v: any) => ({ f, op, v })),
  storeState: {
    docs: new Map<string, any>(),
    autoIdCounter: 0,
  },
}));

function cloneVal<T>(v: T): T {
  return v === undefined ? v : JSON.parse(JSON.stringify(v));
}

vi.mock("@/services/firebase", () => ({ db: {} }));
vi.mock("@/services/firebase-auth", () => ({ auth: { currentUser: null } }));
vi.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: "t1" }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { uid: "u1" } }) }));
vi.mock("firebase/firestore", () => ({
  collection: vi.fn((_db: unknown, path: string) => ({ path })),
  doc: vi.fn((...args: any[]) => {
    if (args.length === 1 && args[0]?.path) {
      storeState.autoIdCounter += 1;
      const id = `auto-${storeState.autoIdCounter}`;
      return { path: `${args[0].path}/${id}`, id };
    }
    const [, ...segments] = args;
    const path = segments.join("/");
    return { path, id: segments[segments.length - 1] };
  }),
  getDocs: getDocsMock,
  getDoc: getDocMock,
  where: whereMock,
  limit: vi.fn((n: number) => ({ n })),
  orderBy: vi.fn((f: string, d: string) => ({ f, d })),
  runTransaction: async (_db: unknown, cb: (tx: any) => Promise<any>) => {
    const snapshot = new Map<string, any>();
    storeState.docs.forEach((v, k) => snapshot.set(k, cloneVal(v)));
    const stagedWrites = new Map<string, any>();
    let writeStarted = false;

    const tx = {
      get: async (ref: { path: string; id?: string }) => {
        if (writeStarted) throw new Error("Read after write");
        const data = storeState.docs.get(ref.path);
        return {
          id: ref.id || ref.path.split("/").pop(),
          exists: () => data !== undefined,
          data: () => cloneVal(data),
        };
      },
      set: (ref: { path: string }, data: any) => {
        writeStarted = true;
        stagedWrites.set(ref.path, cloneVal(data));
      },
      update: (ref: { path: string }, partial: any) => {
        writeStarted = true;
        const base = stagedWrites.has(ref.path)
          ? stagedWrites.get(ref.path)
          : cloneVal(storeState.docs.get(ref.path));
        if (!base) throw new Error(`Missing doc ${ref.path}`);
        stagedWrites.set(ref.path, { ...base, ...cloneVal(partial) });
      },
    };

    try {
      const result = await cb(tx);
      stagedWrites.forEach((v, k) => storeState.docs.set(k, v));
      return result;
    } catch (err) {
      storeState.docs = snapshot;
      throw err;
    }
  },
}));
vi.mock("./utils", () => ({
  fetchCollection: fetchCollectionMock,
  fetchDoc: fetchDocMock,
  createDoc: vi.fn(),
  updateTenantDoc: vi.fn(),
  deleteTenantDoc: vi.fn(),
  getTenantCollection: (tenantId: string, col: string) => ({ path: `tenants/${tenantId}/${col}` }),
  getTenantDoc: (tenantId: string, col: string, id: string) => ({
    path: `tenants/${tenantId}/${col}/${id}`,
    id,
  }),
  cleanData: (obj: any) => {
    if (obj === null || obj === undefined) return null;
    if (Array.isArray(obj)) return obj.map((x) => x);
    if (typeof obj === "object") {
      const out: any = {};
      for (const [k, v] of Object.entries(obj)) {
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    return obj;
  },
}));

import {
  executeAddJustificationMutation,
  executeUpdateStockProduit,
} from "./stock";
import { executeUpdateFicheTechniqueMutation } from "./fiches-techniques";
import { fetchAllTenantsSummary } from "./superadmin";
import { fetchTodayRestoReservations } from "./reservations";

describe("Lot 3B — Concurrence (M08), Unités (M09) & Quotas Spark (M15)", () => {
  beforeEach(() => {
    storeState.docs = new Map();
    storeState.autoIdCounter = 0;
    fetchCollectionMock.mockReset();
    fetchDocMock.mockReset();
    getDocsMock.mockReset();
    getDocMock.mockReset();
    whereMock.mockClear();

    fetchDocMock.mockImplementation(async (_t: string, col: string, id: string) => {
      const data = storeState.docs.get(`tenants/t1/${col}/${id}`);
      return data ? { id, ...data } : null;
    });
  });

  it("M08: préserve deux déclarations de pertes concurrentes et rejette l'écrasement optimiste d'une fiche technique", async () => {
    storeState.docs.set("tenants/t1/stock/prod-1", {
      nom: "Huile",
      unite: "L",
      stock: 10,
      stockTheorique: 15,
      pertesJustifiees: [],
    });

    await executeAddJustificationMutation(
      "t1",
      { id: "prod-1", justification: { quantite: 2, motif: "Bouteille cassée", date: "2026-10-01T10:00:00.000Z" } },
      "u1"
    );
    await executeAddJustificationMutation(
      "t1",
      { id: "prod-1", justification: { quantite: 3, motif: "Péremption", date: "2026-10-01T11:00:00.000Z" } },
      "u2"
    );

    const stockDoc = storeState.docs.get("tenants/t1/stock/prod-1");
    expect(stockDoc.pertesJustifiees).toHaveLength(2);
    expect(stockDoc.pertesJustifiees.map((p: any) => p.quantite)).toEqual([2, 3]);
    // stockTheorique ne doit pas être double-décrémenté (AnalyseEcarts soustrait déjà qteJustifiee)
    expect(stockDoc.stockTheorique).toBe(15);

    const mvts = Array.from(storeState.docs.values()).filter((d) => d.type === "Perte");
    expect(mvts).toHaveLength(2);

    // Conflit optimiste sur FicheTechnique
    storeState.docs.set("tenants/t1/fiches-techniques/ft-1", {
      menuItemId: "m1",
      portions: 1,
      ingredients: [],
      version: 2,
      updatedAt: "2026-10-01T12:00:00.000Z",
    } as Partial<FicheTechnique>);

    // Opérateur avec version obsolète (1) -> rejeté
    await expect(
      executeUpdateFicheTechniqueMutation("t1", {
        id: "ft-1",
        ingredients: [{ produitId: "prod-1", quantite: 1, unite: "L" }],
        expectedVersion: 1,
      })
    ).rejects.toThrow(/Conflit de modification/i);

    // Opérateur à jour (version 2) -> passe à version 3
    await executeUpdateFicheTechniqueMutation("t1", {
      id: "ft-1",
      ingredients: [{ produitId: "prod-1", quantite: 1, unite: "L" }],
      expectedVersion: 2,
    });
    expect(storeState.docs.get("tenants/t1/fiches-techniques/ft-1").version).toBe(3);
  });

  it("M09: bloque kg -> pack sur produit référencé et convertit kg -> g atomiquement sur stock + fiches", async () => {
    storeState.docs.set("tenants/t1/stock/prod-farine", {
      nom: "Farine",
      unite: "kg",
      stock: 5,
      stockTheorique: 6,
      seuilMin: 1,
      prixUnitaire: 5000,
    });
    storeState.docs.set("tenants/t1/fiches-techniques/ft-pain", {
      id: "ft-pain",
      menuItemId: "m-pain",
      portions: 1,
      version: 1,
      ingredients: [{ produitId: "prod-farine", quantite: 0.25, unite: "kg" }],
    });
    fetchCollectionMock.mockResolvedValue([
      { id: "ft-pain", ...storeState.docs.get("tenants/t1/fiches-techniques/ft-pain") },
    ]);

    // Incompatibilité bloquée
    await expect(
      executeUpdateStockProduit("t1", { id: "prod-farine", unite: "pack" })
    ).rejects.toThrow(/Changement d'unité impossible/i);

    // Conversion compatible kg -> g appliquée atomiquement
    await executeUpdateStockProduit("t1", {
      id: "prod-farine",
      unite: "g",
      confirmUnitConversion: true,
    });

    const updatedProd = storeState.docs.get("tenants/t1/stock/prod-farine");
    expect(updatedProd.unite).toBe("g");
    expect(updatedProd.stock).toBe(5000);
    expect(updatedProd.stockTheorique).toBe(6000);
    expect(updatedProd.seuilMin).toBe(1000);
    expect(updatedProd.prixUnitaire).toBe(5);

    const updatedFiche = storeState.docs.get("tenants/t1/fiches-techniques/ft-pain");
    expect(updatedFiche.ingredients[0]).toEqual({
      produitId: "prod-farine",
      quantite: 250,
      unite: "g",
    });
  });

  it("M15: parallélise fetchAllTenantsSummary par getDoc (zéro scan getDocs par tenant) et borne fetchTodayRestoReservations", async () => {
    getDocsMock.mockResolvedValueOnce({
      docs: [{ id: "okalodge" }, { id: "tenant-extra" }],
    });
    getDocMock.mockImplementation(async (ref: { path: string }) => {
      if (ref.path.includes("okalodge/publicConfig/main")) {
        return { exists: () => true, data: () => ({ nom: "Oka Lodge" }) };
      }
      if (ref.path.includes("okalodge/config/main")) {
        return { exists: () => true, data: () => ({ invoicePrefix: "OKA" }) };
      }
      if (ref.path.includes("tenant-extra/publicConfig/main")) {
        return { exists: () => true, data: () => ({ nom: "Extra Hotel" }) };
      }
      return { exists: () => false, data: () => undefined };
    });

    const tenants = await fetchAllTenantsSummary();
    expect(getDocsMock).toHaveBeenCalledTimes(1); // uniquement la racine `tenants`
    expect(getDocMock).toHaveBeenCalled();
    expect(tenants.some((t) => t.id === "okalodge")).toBe(true);
    expect(tenants.some((t) => t.id === "tenant-extra")).toBe(true);
    // "demo" et "kanana" sans publicConfig et hors liste racine sont filtrés proprement
    expect(tenants.some((t) => t.id === "demo")).toBe(false);

    // Requête bornée pour le restaurant du jour
    fetchCollectionMock.mockResolvedValueOnce([
      { id: "r1", type: "restaurant", dateDebut: "2026-08-15T12:00:00.000Z" },
      { id: "r2", type: "restaurant", dateDebut: "2026-08-14T22:00:00.000Z" }, // UTC+3 = 2026-08-15 01:00 -> gardé
      { id: "r3", type: "restaurant", dateDebut: "2026-08-14T10:00:00.000Z" }, // hier -> filtré
    ]);
    const todayResas = await fetchTodayRestoReservations("t1", new Date("2026-08-15T10:00:00.000Z"));
    expect(whereMock).toHaveBeenCalledWith("type", "==", "restaurant");
    expect(whereMock).toHaveBeenCalledWith("dateDebut", ">=", "2026-08-14T00:00:00.000Z");
    expect(whereMock).toHaveBeenCalledWith("dateDebut", "<=", "2026-08-17T23:59:59.999Z");
    expect(todayResas.map((r) => r.id)).toEqual(["r1", "r2"]);
  });

  it("Lot 5C : convertir 2 kg -> 2000 g sans variation physique réelle ne crée aucun faux mouvement Ajustement", async () => {
    storeState.docs.set("tenants/t1/stock/prod-sucre", {
      nom: "Sucre",
      unite: "kg",
      stock: 2,
      stockTheorique: 2,
      seuilMin: 0.5,
      prixUnitaire: 4000,
    });
    storeState.docs.set("tenants/t1/fiches-techniques/ft-crepe", {
      id: "ft-crepe",
      menuItemId: "m-crepe",
      portions: 1,
      version: 1,
      ingredients: [{ produitId: "prod-sucre", quantite: 0.1, unite: "kg" }],
    });
    fetchCollectionMock.mockResolvedValue([
      { id: "ft-crepe", ...storeState.docs.get("tenants/t1/fiches-techniques/ft-crepe") },
    ]);

    await executeUpdateStockProduit("t1", {
      id: "prod-sucre",
      unite: "g",
      stock: 2000,
      confirmUnitConversion: true,
    });

    const updated = storeState.docs.get("tenants/t1/stock/prod-sucre");
    expect(updated.unite).toBe("g");
    expect(updated.stock).toBe(2000);
    const ajustements = Array.from(storeState.docs.values()).filter(
      (d) => d?.type === "Ajustement"
    );
    expect(ajustements).toHaveLength(0);
  });
});
