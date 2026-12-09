import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Facture } from "@shared/api";

const {
  fetchCollectionMock,
  fetchDocMock,
  runTransactionMock,
  storeState,
} = vi.hoisted(() => ({
  fetchCollectionMock: vi.fn(),
  fetchDocMock: vi.fn(),
  runTransactionMock: vi.fn(),
  storeState: {
    docs: new Map<string, any>(),
    failOnWritePath: null as string | null,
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
  useAuth: () => ({ user: { uid: "u1" } }),
}));
vi.mock("firebase/firestore", () => ({
  collection: vi.fn((_db: unknown, path: string) => ({ path })),
  where: vi.fn((f: string, op: string, v: any) => ({ f, op, v })),
  limit: vi.fn((n: number) => ({ n })),
  doc: vi.fn((arg1: any, path?: string) => {
    if (typeof path === "string") return { path, id: path.split("/").pop() };
    if (arg1 && typeof arg1.path === "string") {
      storeState.autoIdCounter += 1;
      const id = `auto-${storeState.autoIdCounter}`;
      return { path: `${arg1.path}/${id}`, id };
    }
    return { path: "unknown/id", id: "id" };
  }),
  runTransaction: async (_db: unknown, cb: (tx: any) => Promise<any>) => {
    runTransactionMock();
    // Snapshot complet pour simuler un vrai rollback atomique en cas d'exception
    const snapshot = new Map<string, any>();
    storeState.docs.forEach((v, k) => snapshot.set(k, cloneVal(v)));

    const stagedWrites = new Map<string, any>();
    let writeStarted = false;

    const tx = {
      get: async (ref: { path: string; id?: string }) => {
        if (writeStarted) {
          throw new Error("Firestore transaction invariant violated: read after write");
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
        if (storeState.failOnWritePath === ref.path) {
          throw new Error(`Simulated failure on set ${ref.path}`);
        }
        stagedWrites.set(ref.path, cloneVal(data));
      },
      update: (ref: { path: string }, partial: any) => {
        writeStarted = true;
        if (storeState.failOnWritePath === ref.path) {
          throw new Error(`Simulated failure on update ${ref.path}`);
        }
        const base = stagedWrites.has(ref.path)
          ? stagedWrites.get(ref.path)
          : cloneVal(storeState.docs.get(ref.path));
        if (!base) throw new Error(`Doc missing for update: ${ref.path}`);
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
  getTenantCollection: (tenantId: string, col: string) => ({ path: `tenants/${tenantId}/${col}` }),
  getTenantDoc: (tenantId: string, col: string, id: string) => ({
    path: `tenants/${tenantId}/${col}/${id}`,
    id,
  }),
  deleteTenantDoc: vi.fn(),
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
  assertFactureStatutTransition,
  assertFactureUpdateAllowed,
  executeCreateFactureMutation,
  executeUpdateFactureStatutMutation,
  executeValidateProformaMutation,
  validateAndComputeFactureAmounts,
} from "./factures";

function makeFacture(overrides: Partial<Facture> = {}): Facture {
  return {
    id: "fac-1",
    numero: "OKA-2026-0001",
    typeDocument: "facture",
    date: "2026-10-01T00:00:00.000Z",
    clientNom: "Client Test",
    source: "Hebergement",
    lignes: [{ description: "Nuitée 101", qte: 2, pu: 100000 }],
    sousTotal: 200000,
    remisePourcentage: 0,
    remiseMontant: 0,
    totalTTC: 200000,
    accompte: 0,
    statut: "emise",
    ...overrides,
  };
}

describe("client/services/firestore/factures — Machine à états & Validation numérique (E08, E12)", () => {
  beforeEach(() => {
    fetchCollectionMock.mockReset();
    fetchCollectionMock.mockResolvedValue([]);
    fetchDocMock.mockReset();
    runTransactionMock.mockReset();
    storeState.docs = new Map();
    storeState.docs.set("tenants/t1/counters/factures_2026", { current: 10 });
    storeState.failOnWritePath = null;
    storeState.autoIdCounter = 0;
  });

  it("calcule sousTotal, remiseMontant et totalTTC de façon déterministe et rejette qte <= 0, pu < 0 ou substitution <= 0", () => {
    const computed = validateAndComputeFactureAmounts(
      [
        { description: "Chambre", qte: 2, pu: 120000 },
        { description: "Taxe", qte: 1, pu: 4000 },
      ],
      10,
      50000
    );
    expect(computed.sousTotal).toBe(244000);
    expect(computed.remiseMontant).toBe(24400);
    expect(computed.totalTTC).toBe(219600);
    expect(computed.accompte).toBe(50000);

    expect(() =>
      validateAndComputeFactureAmounts([{ description: "Invalide", qte: 0, pu: 1000 }])
    ).toThrow();
    expect(() =>
      validateAndComputeFactureAmounts([{ description: "Invalide", qte: -1, pu: 1000 }])
    ).toThrow();
    expect(() =>
      validateAndComputeFactureAmounts([{ description: "Invalide", qte: 1, pu: -500 }])
    ).toThrow();
    expect(() =>
      validateAndComputeFactureAmounts([
        {
          description: "Menu",
          qte: 1,
          pu: 25000,
          substitutions: [
            {
              removedProduitId: "p1",
              addedProduitId: "p2",
              removedNom: "A",
              addedNom: "B",
              quantite: 0,
              unite: "kg",
            },
          ],
        },
      ])
    ).toThrow();
  });

  it("empêche le payload de executeCreateFactureMutation d'écraser numero, statut ou totalTTC", async () => {
    const created = await executeCreateFactureMutation(
      "t1",
      {
        clientNom: "Alice",
        source: "Hebergement",
        typeDocument: "facture",
        date: "2026-10-01T00:00:00.000Z",
        lignes: [{ description: "Suite", qte: 2, pu: 100000 }],
        remisePourcentage: 10,
        accompte: 20000,
        // Tentative d'écrasement par le payload
        numero: "FORGED-9999",
        statut: "payee",
        totalTTC: 1,
        stockDecremente: true,
      } as any,
      "OKA"
    );

    expect(created.numero).toBe("OKA-2026-0011");
    expect(created.numero).not.toBe("FORGED-9999");
    expect(created.statut).toBe("emise");
    expect(created.sousTotal).toBe(200000);
    expect(created.remiseMontant).toBe(20000);
    expect(created.totalTTC).toBe(180000);
    expect(created.stockDecremente).toBe(false);
  });

  it("rejette le downgrade facture -> proforma et protège les factures payées/annulées", () => {
    const official = makeFacture({ typeDocument: "facture", statut: "emise" });
    expect(() => assertFactureUpdateAllowed(official, { typeDocument: "proforma" })).toThrow();
    expect(() => assertFactureUpdateAllowed(official, { typeDocument: "devis" })).toThrow();

    const legacyOfficial = makeFacture({ typeDocument: undefined, numero: "OKA-2025-0042" });
    expect(() => assertFactureUpdateAllowed(legacyOfficial, { typeDocument: "proforma" })).toThrow();

    const proforma = makeFacture({ typeDocument: "proforma", numero: "PRO-2026-0009" });
    expect(() => assertFactureUpdateAllowed(proforma, { typeDocument: "facture" })).toThrow();

    const paid = makeFacture({ statut: "payee" });
    expect(() => assertFactureUpdateAllowed(paid, { totalTTC: 100 })).toThrow();
    expect(() => assertFactureUpdateAllowed(paid, { clientNom: "Autre" })).toThrow();
    expect(() => assertFactureUpdateAllowed(paid, { notes: "Archive OK" })).not.toThrow();
  });

  it("rejette la transition annulee -> payee ou annulee -> emise (état terminal)", () => {
    expect(() => assertFactureStatutTransition("annulee", "payee")).toThrow();
    expect(() => assertFactureStatutTransition("annulee", "emise")).toThrow();
    expect(() => assertFactureStatutTransition("emise", "payee")).not.toThrow();
  });

  it("garantit l'idempotence de executeValidateProformaMutation et rejette un document annulé", async () => {
    const alreadyOfficial = makeFacture({
      id: "fac-done",
      numero: "OKA-2026-0050",
      typeDocument: "facture",
      statut: "emise",
    });
    fetchDocMock.mockResolvedValueOnce(alreadyOfficial);

    const res = await executeValidateProformaMutation("t1", { id: "fac-done" }, "OKA");
    expect(res.numero).toBe("OKA-2026-0050");
    expect(runTransactionMock).not.toHaveBeenCalled();

    fetchDocMock.mockResolvedValueOnce(
      makeFacture({
        id: "pro-cancelled",
        numero: "PRO-2026-0003",
        typeDocument: "proforma",
        statut: "annulee",
      })
    );
    await expect(
      executeValidateProformaMutation("t1", { id: "pro-cancelled" }, "OKA")
    ).rejects.toThrow(/annulé/i);
  });

  it("exécute création facture Restaurant + décrémentation stock dans UNE transaction et rollback tout si le stock échoue (E10)", async () => {
    fetchCollectionMock.mockResolvedValue([
      {
        id: "fiche-1",
        menuItemId: "menu-1",
        ingredients: [
          { produitId: "prod-riz", quantite: 0.25 },
          { produitId: "prod-poulet", quantite: 0.5 },
        ],
      },
    ]);
    storeState.docs.set("tenants/t1/stock/prod-riz", { id: "prod-riz", stockTheorique: 20 });
    storeState.docs.set("tenants/t1/stock/prod-poulet", { id: "prod-poulet", stockTheorique: 15 });

    // Échec simulé sur l'écriture du second ingrédient : RIEN ne doit être persisté
    storeState.failOnWritePath = "tenants/t1/stock/prod-poulet";
    await expect(
      executeCreateFactureMutation(
        "t1",
        {
          clientNom: "Table 4",
          source: "Restaurant",
          typeDocument: "facture",
          date: "2026-10-01T00:00:00.000Z",
          lignes: [{ description: "Poulet Coco", menuItemId: "menu-1", qte: 4, pu: 30000 } as any],
          totalTTC: 120000,
        },
        "OKA"
      )
    ).rejects.toThrow(/Simulated failure/);

    // Rollback complet vérifié : compteur toujours à 10, aucune facture créée, stock prod-riz intact à 20
    expect(storeState.docs.get("tenants/t1/counters/factures_2026").current).toBe(10);
    expect(storeState.docs.get("tenants/t1/stock/prod-riz").stockTheorique).toBe(20);
    expect(Array.from(storeState.docs.keys()).filter((k) => k.includes("/factures/"))).toHaveLength(0);

    // Sans erreur, tout réussit dans une seule transaction
    storeState.failOnWritePath = null;
    const created = await executeCreateFactureMutation(
      "t1",
      {
        clientNom: "Table 4",
        source: "Restaurant",
        typeDocument: "facture",
        date: "2026-10-01T00:00:00.000Z",
        lignes: [{ description: "Poulet Coco", menuItemId: "menu-1", qte: 4, pu: 30000 } as any],
        totalTTC: 120000,
      },
      "OKA"
    );
    expect(created.numero).toBe("OKA-2026-0011");
    expect(created.stockDecremente).toBe(true);
    expect(storeState.docs.get("tenants/t1/counters/factures_2026").current).toBe(11);
    expect(storeState.docs.get("tenants/t1/stock/prod-riz").stockTheorique).toBe(19);
    expect(storeState.docs.get("tenants/t1/stock/prod-poulet").stockTheorique).toBe(13);
  });

  it("empêche double conversion proforma et double annulation de consommer un compteur ou restituer deux fois le stock (E10)", async () => {
    fetchCollectionMock.mockResolvedValue([
      {
        id: "fiche-1",
        menuItemId: "menu-1",
        ingredients: [{ produitId: "prod-riz", quantite: 1 }],
      },
    ]);
    storeState.docs.set("tenants/t1/stock/prod-riz", { id: "prod-riz", stockTheorique: 10 });

    const proforma = makeFacture({
      id: "pro-1",
      numero: "PRO-2026-0005",
      typeDocument: "proforma",
      source: "Restaurant",
      statut: "emise",
      stockDecremente: false,
      lignes: [{ description: "Plat", menuItemId: "menu-1", qte: 2, pu: 20000 } as any],
    });
    storeState.docs.set("tenants/t1/factures/pro-1", proforma);

    // 2 validations concurrentes/successives voyant toutes deux initialDoc proforma
    fetchDocMock.mockResolvedValue(proforma);
    const first = await executeValidateProformaMutation("t1", { id: "pro-1" }, "OKA");
    const second = await executeValidateProformaMutation("t1", { id: "pro-1" }, "OKA");

    expect(first.numero).toBe("OKA-2026-0011");
    expect(second.numero).toBe("OKA-2026-0011");
    expect(storeState.docs.get("tenants/t1/counters/factures_2026").current).toBe(11);
    expect(storeState.docs.get("tenants/t1/stock/prod-riz").stockTheorique).toBe(8);

    // Double annulation : même si initialDoc vu deux fois en 'emise', le stock n'est restitué qu'une seule fois
    const officialEmise = storeState.docs.get("tenants/t1/factures/pro-1");
    fetchDocMock.mockResolvedValue(officialEmise);

    await executeUpdateFactureStatutMutation("t1", { id: "pro-1", statut: "annulee" });
    await executeUpdateFactureStatutMutation("t1", { id: "pro-1", statut: "annulee" });

    expect(storeState.docs.get("tenants/t1/stock/prod-riz").stockTheorique).toBe(10);
    expect(storeState.docs.get("tenants/t1/factures/pro-1").statut).toBe("annulee");
    expect(storeState.docs.get("tenants/t1/factures/pro-1").stockDecremente).toBe(false);
  });
});
