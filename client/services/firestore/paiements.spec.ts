import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Facture, Paiement } from "@shared/api";

const { storeState } = vi.hoisted(() => ({
  storeState: {
    docs: new Map<string, any>(),
    autoIdCounter: 0,
  },
}));

function cloneVal<T>(v: T): T {
  return v === undefined ? v : JSON.parse(JSON.stringify(v));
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
  useTenant: () => ({ tenantId: "t1", config: { invoicePrefix: "OKA" } }),
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { uid: "u1", email: "caisse@hotel.mg" } }),
}));

vi.mock("firebase/firestore", () => ({
  collection: vi.fn((_db: unknown, path: string) => ({ path })),
  where: vi.fn((field: string, op: string, val: any) => ({ field, op, val })),
  limit: vi.fn((n: number) => ({ n })),
  doc: vi.fn((arg1: any, path?: string) => {
    if (typeof path === "string") return { path, id: path.split("/").pop() };
    if (arg1 && typeof arg1.path === "string") {
      storeState.autoIdCounter += 1;
      const id = `pay-auto-${storeState.autoIdCounter}`;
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
          ref,
          id: ref.id || ref.path.split("/").pop(),
          exists: () => data !== undefined,
          data: () => cloneVal(data),
        };
      },
      set: (ref: { path: string }, data: any) => {
        writeStarted = true;
        stagedWrites.set(ref.path, cloneVal(data));
      },
      update: (ref: { path: string }, partial: Record<string, any>) => {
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
        const item = { id, ...cloneVal(val) };
        if (matchesConstraints(item, constraints)) items.push(item);
      }
    });
    return items;
  },
  fetchDoc: async (tenantId: string, collectionName: string, docId: string) => {
    const data = storeState.docs.get(`tenants/${tenantId}/${collectionName}/${docId}`);
    return data ? { id: docId, ...cloneVal(data) } : null;
  },
  createDoc: vi.fn(),
  updateTenantDoc: vi.fn(),
  deleteTenantDoc: vi.fn(),
  getTenantCollection: (tenantId: string, col: string) => ({
    path: `tenants/${tenantId}/${col}`,
  }),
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

import { executeRecordPaiementMutation } from "./paiements";
import { executeUpdateFactureStatutMutation } from "./factures";

function getStoredPaiements(): Paiement[] {
  const res: Paiement[] = [];
  storeState.docs.forEach((val, key) => {
    if (key.startsWith("tenants/t1/paiements/")) {
      res.push({ id: key.split("/").pop()!, ...val });
    }
  });
  return res;
}

describe("client/services/firestore/paiements (E13)", () => {
  beforeEach(() => {
    storeState.docs.clear();
    storeState.autoIdCounter = 0;
  });

  it("enregistre des versements fractionnés en transaction et solde automatiquement la facture officielle", async () => {
    const fac: Omit<Facture, "id"> = {
      numero: "OKA-2026-0100",
      typeDocument: "facture",
      date: "2026-12-01T10:00:00.000Z",
      clientNom: "RABE Paul",
      source: "Hebergement",
      lignes: [{ description: "Chambre 101", qte: 2, pu: 100000 }],
      totalTTC: 200000,
      accompte: 0,
      statut: "emise",
    };
    storeState.docs.set("tenants/t1/factures/fac-1", fac);

    // 1. Premier acompte partiel de 80 000 Ar en MVola
    const res1 = await executeRecordPaiementMutation("t1", {
      factureId: "fac-1",
      type: "acompte",
      montant: 80000,
      modePaiement: "mobile_money",
      datePaiement: "2026-12-01",
      reference: "MV-111",
    });

    expect(res1.montantPaye).toBe(80000);
    expect(res1.statut).toBe("emise");
    expect(storeState.docs.get("tenants/t1/factures/fac-1")).toMatchObject({
      montantPaye: 80000,
      hasPaymentLedger: true,
      accompte: 80000,
      statut: "emise",
    });

    // 2. Second règlement de 120 000 Ar en espèces -> solde complet -> statut "payee"
    const res2 = await executeRecordPaiementMutation("t1", {
      factureId: "fac-1",
      type: "reglement",
      montant: 120000,
      modePaiement: "especes",
      datePaiement: "2026-12-03",
    });

    expect(res2.montantPaye).toBe(200000);
    expect(res2.statut).toBe("payee");
    expect(storeState.docs.get("tenants/t1/factures/fac-1")).toMatchObject({
      montantPaye: 200000,
      hasPaymentLedger: true,
      statut: "payee",
    });
    expect(getStoredPaiements()).toHaveLength(2);

    // 3. Rejet d'un remboursement supérieur au montant net encaissé (250 000 > 200 000)
    await expect(
      executeRecordPaiementMutation("t1", {
        factureId: "fac-1",
        type: "remboursement",
        montant: 250000,
        modePaiement: "especes",
        datePaiement: "2026-12-04",
      })
    ).rejects.toThrow(/Remboursement refusé/i);

    // 4. Remboursement partiel valide de 50 000 -> repasse à "emise" (net 150 000 < 200 000)
    const res3 = await executeRecordPaiementMutation("t1", {
      factureId: "fac-1",
      type: "remboursement",
      montant: 50000,
      modePaiement: "especes",
      datePaiement: "2026-12-05",
    });
    expect(res3.montantPaye).toBe(150000);
    expect(res3.statut).toBe("emise");
  });

  it("refuse tout encaissement sur facture annulée et initialise proprement un acompte legacy avant nouveau versement", async () => {
    storeState.docs.set("tenants/t1/factures/fac-ann", {
      numero: "OKA-2026-0101",
      typeDocument: "facture",
      date: "2026-12-01T10:00:00.000Z",
      clientNom: "Client Annulé",
      source: "Restaurant",
      lignes: [],
      totalTTC: 50000,
      statut: "annulee",
    });

    await expect(
      executeRecordPaiementMutation("t1", {
        factureId: "fac-ann",
        type: "reglement",
        montant: 50000,
        modePaiement: "especes",
        datePaiement: "2026-12-02",
      })
    ).rejects.toThrow(/annulée/i);

    // Facture legacy Oka Lodge sans journal mais avec accompte: 40 000
    storeState.docs.set("tenants/t1/factures/fac-legacy", {
      numero: "OKA-2025-0999",
      typeDocument: "facture",
      date: "2025-11-10T10:00:00.000Z",
      clientNom: "Client Legacy",
      source: "Hebergement",
      lignes: [{ description: "Nuit", qte: 1, pu: 100000 }],
      totalTTC: 100000,
      accompte: 40000,
      methodePaiementAccompte: "virement",
      statut: "emise",
    });

    const res = await executeRecordPaiementMutation("t1", {
      factureId: "fac-legacy",
      type: "reglement",
      montant: 60000,
      modePaiement: "especes",
      datePaiement: "2026-12-06",
    });

    expect(res.montantPaye).toBe(100000);
    expect(res.statut).toBe("payee");
    // 2 mouvements : reprise historique 40 000 + nouveau règlement 60 000
    const mvts = getStoredPaiements();
    expect(mvts).toHaveLength(2);
    expect(mvts.reduce((s, m) => s + m.montant, 0)).toBe(100000);
  });

  it("Marquer Payée (executeUpdateFactureStatutMutation) crée le paiement du solde restant avec datePaiement garantie", async () => {
    storeState.docs.set("tenants/t1/factures/fac-quick", {
      numero: "OKA-2026-0102",
      typeDocument: "facture",
      date: "2026-12-01T10:00:00.000Z",
      clientNom: "Client Express",
      source: "Hebergement",
      lignes: [{ description: "Suite", qte: 1, pu: 200000 }],
      totalTTC: 200000,
      accompte: 50000,
      methodePaiementAccompte: "mobile_money",
      modePaiement: "especes",
      statut: "emise",
    });

    await executeUpdateFactureStatutMutation(
      "t1",
      { id: "fac-quick", statut: "payee" },
      "caisse@hotel.mg"
    );

    const updated = storeState.docs.get("tenants/t1/factures/fac-quick");
    expect(updated.statut).toBe("payee");
    expect(updated.hasPaymentLedger).toBe(true);
    expect(updated.montantPaye).toBe(200000);
    expect(typeof updated.datePaiement).toBe("string");
    expect(updated.datePaiement.length).toBeGreaterThan(10);

    const mvts = getStoredPaiements();
    expect(mvts).toHaveLength(2);
    const reglement = mvts.find((m) => m.type === "reglement");
    expect(reglement?.montant).toBe(150000);
  });
});
