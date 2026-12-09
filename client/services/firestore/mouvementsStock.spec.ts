import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Facture } from "@shared/api";

const { fetchCollectionMock, fetchDocMock, storeState } = vi.hoisted(() => ({
  fetchCollectionMock: vi.fn(),
  fetchDocMock: vi.fn(),
  storeState: {
    docs: new Map<string, any>(),
    autoIdCounter: 0,
  },
}));

function cloneVal<T>(v: T): T {
  return v === undefined ? v : JSON.parse(JSON.stringify(v));
}

vi.mock("@/services/firebase", () => ({ db: {} }));
vi.mock("@/services/firebase-auth", () => ({ auth: {} }));
vi.mock("@/contexts/TenantContext", () => ({
  useTenant: () => ({ tenantId: "t1", config: { invoicePrefix: "OKA" } }),
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { uid: "u1", email: "eco@hotel.mg" } }),
}));
vi.mock("firebase/firestore", () => ({
  collection: vi.fn((_db: unknown, path: string) => ({ path })),
  where: vi.fn((field: string, op: string, val: any) => ({ field, op, val })),
  limit: vi.fn((n: number) => ({ n })),
  orderBy: vi.fn((field: string, dir: string) => ({ field, dir })),
  doc: vi.fn((arg1: any, path?: string) => {
    if (typeof path === "string") return { path, id: path.split("/").pop() };
    if (arg1 && typeof arg1.path === "string") {
      storeState.autoIdCounter += 1;
      const id = `mvt-auto-${storeState.autoIdCounter}`;
      return { path: `${arg1.path}/${id}`, id };
    }
    return { path: "unknown/id", id: "id" };
  }),
  runTransaction: async (_db: unknown, cb: (tx: any) => Promise<any>) => {
    const snapshot = new Map<string, any>();
    storeState.docs.forEach((v, k) => snapshot.set(k, cloneVal(v)));
    const stagedWrites = new Map<string, any>();
    let writeStarted = false;

    const tx = {
      get: async (ref: { path: string; id?: string }) => {
        if (writeStarted) {
          throw new Error("Firestore invariant violated: read after write");
        }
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
        if (!base) throw new Error(`Missing doc for update ${ref.path}`);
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
  executeCreateFactureMutation,
  executeUpdateFactureStatutMutation,
  resolveProductTheoreticalStock,
} from "./factures";
import { executeMarkCommandesServedMutation } from "./commandes";

describe("Journal mouvements-stock append-only & legacy stockTheorique (E11, E25, T05)", () => {
  let currentRecipeQty = 1;

  beforeEach(() => {
    currentRecipeQty = 1;
    storeState.docs = new Map();
    storeState.autoIdCounter = 0;
    storeState.docs.set("tenants/t1/counters/factures_2026", { current: 0 });
    fetchCollectionMock.mockReset();
    fetchDocMock.mockReset();

    fetchCollectionMock.mockImplementation(async (_t: string, col: string, ...constraints: any[]) => {
      if (col === "fiches-techniques") {
        return [
          {
            id: "fiche-1",
            menuItemId: "menu-plat",
            portions: 1,
            ingredients: [{ produitId: "prod-legacy", quantite: currentRecipeQty, unite: "kg" }],
          },
        ];
      }
      if (col === "mouvements-stock") {
        const res: any[] = [];
        storeState.docs.forEach((v, k) => {
          if (k.startsWith("tenants/t1/mouvements-stock/")) {
            const factureConstraint = constraints.find((c) => c?.field === "factureId");
            if (!factureConstraint || v.factureId === factureConstraint.val) {
              res.push({ id: k.split("/").pop(), ...v });
            }
          }
        });
        return res;
      }
      if (col === "commandes") {
        const res: any[] = [];
        storeState.docs.forEach((v, k) => {
          if (k.startsWith("tenants/t1/commandes/")) {
            res.push({ id: k.split("/").pop(), ...v });
          }
        });
        return res;
      }
      if (col === "menu") {
        return [{ id: "menu-plat", nom: "Plat Test", ficheTechniqueId: "fiche-1" }];
      }
      return [];
    });

    fetchDocMock.mockImplementation(async (_t: string, col: string, id: string) => {
      const data = storeState.docs.get(`tenants/t1/${col}/${id}`);
      return data ? { id, ...data } : null;
    });
  });

  it("initialise stockTheorique depuis stock réel sur produit legacy, trace Consommation et restitue la quantité historique exacte malgré modification ultérieure de la fiche (E11, E25, T05)", async () => {
    // Produit legacy SANS champ stockTheorique (stock = 10)
    storeState.docs.set("tenants/t1/stock/prod-legacy", {
      nom: "Riz Blanc",
      unite: "kg",
      stock: 10,
      seuilMin: 2,
    });
    expect(resolveProductTheoreticalStock({ stock: 10 })).toBe(10);

    // 1. Facturation officielle d'1 plat (fiche = 1 kg) -> doit écrire stockTheorique: 9 (jamais -1) + mouvement Consommation
    const created = await executeCreateFactureMutation(
      "t1",
      {
        clientNom: "Table 1",
        source: "Restaurant",
        typeDocument: "facture",
        date: "2026-11-10T12:00:00.000Z",
        lignes: [{ description: "Plat Test", menuItemId: "menu-plat", qte: 1, pu: 20000 } as any],
        totalTTC: 20000,
      },
      "OKA",
      "user-caisse"
    );

    expect(storeState.docs.get("tenants/t1/stock/prod-legacy").stockTheorique).toBe(9);

    const mvtsAfterCreate = Array.from(storeState.docs.values()).filter(
      (d) => d.produitId === "prod-legacy"
    );
    expect(mvtsAfterCreate).toHaveLength(1);
    expect(mvtsAfterCreate[0]).toMatchObject({
      type: "Consommation",
      quantite: 1,
      delta: -1,
      factureId: created.id,
      userId: "user-caisse",
    });

    // 2. La fiche technique est modifiée ensuite à 5 kg par portion !
    currentRecipeQty = 5;

    // 3. Annulation de la facture : doit restituer +1 (et NON +5) grâce au journal mouvements-stock !
    await executeUpdateFactureStatutMutation(
      "t1",
      { id: created.id, statut: "annulee" },
      "user-manager"
    );

    expect(storeState.docs.get("tenants/t1/stock/prod-legacy").stockTheorique).toBe(10);

    const mvtsAfterCancel = Array.from(storeState.docs.values()).filter(
      (d) => d.produitId === "prod-legacy"
    );
    expect(mvtsAfterCancel).toHaveLength(2);
    const restit = mvtsAfterCancel.find((m) => m.type === "Restitution");
    expect(restit).toMatchObject({
      type: "Restitution",
      quantite: 1,
      delta: 1,
      factureId: created.id,
    });
  });

  it("conserve le fallback sur fiches techniques à l'annulation d'une facture legacy sans mouvements historiques (ADR-003)", async () => {
    storeState.docs.set("tenants/t1/stock/prod-legacy", {
      nom: "Poulet",
      unite: "kg",
      stock: 8,
    });
    const legacyFacture: Facture = {
      id: "fac-legacy",
      numero: "OKA-2025-0099",
      typeDocument: "facture",
      date: "2025-12-01T12:00:00.000Z",
      clientNom: "Ancien Client",
      source: "Restaurant",
      lignes: [{ description: "Plat Test", menuItemId: "menu-plat", qte: 2, pu: 25000 } as any],
      totalTTC: 50000,
      statut: "emise",
      stockDecremente: true,
    };
    storeState.docs.set("tenants/t1/factures/fac-legacy", legacyFacture);

    await executeUpdateFactureStatutMutation("t1", { id: "fac-legacy", statut: "annulee" });

    // 8 (base stock réel) + 2*1 (fiche) = 10 + mouvement Restitution créé
    expect(storeState.docs.get("tenants/t1/stock/prod-legacy").stockTheorique).toBe(10);
    const mvts = Array.from(storeState.docs.values()).filter((d) => d.type === "Restitution");
    expect(mvts).toHaveLength(1);
    expect(mvts[0].quantite).toBe(2);
  });

  it("déduit sur stock réel fallback et trace Consommation lors du service en salle (useMarkServed)", async () => {
    storeState.docs.set("tenants/t1/stock/prod-legacy", {
      nom: "Riz Blanc",
      unite: "kg",
      stock: 15,
    });
    storeState.docs.set("tenants/t1/commandes/cmd-1", {
      reservationId: "res-table-1",
      menuItemId: "menu-plat",
      quantite: 2,
      statut: "envoyee",
    });

    const servedCount = await executeMarkCommandesServedMutation("t1", "res-table-1", "serveur-1");
    expect(servedCount).toBe(1);
    expect(storeState.docs.get("tenants/t1/stock/prod-legacy").stockTheorique).toBe(13);
    expect(storeState.docs.get("tenants/t1/commandes/cmd-1").statut).toBe("servie");

    const mvts = Array.from(storeState.docs.values()).filter((d) => d.type === "Consommation");
    expect(mvts).toHaveLength(1);
    expect(mvts[0]).toMatchObject({ quantite: 2, delta: -2, userId: "serveur-1" });
  });
});
