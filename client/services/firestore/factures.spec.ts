import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Facture } from "@shared/api";

const {
  fetchDocMock,
  createDocMock,
  updateTenantDocMock,
  runTransactionMock,
  counterValueRef,
} = vi.hoisted(() => ({
  fetchDocMock: vi.fn(),
  createDocMock: vi.fn(),
  updateTenantDocMock: vi.fn(),
  runTransactionMock: vi.fn(),
  counterValueRef: { current: 10 },
}));

vi.mock("@/services/firebase", () => ({ db: {} }));
vi.mock("@/services/firebase-auth", () => ({ auth: {} }));
vi.mock("@/contexts/TenantContext", () => ({
  useTenant: () => ({ tenantId: "t1", config: { invoicePrefix: "OKA" } }),
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { uid: "u1" } }),
}));
vi.mock("firebase/firestore", () => ({
  writeBatch: vi.fn(() => ({ update: vi.fn(), commit: vi.fn() })),
  increment: vi.fn((n: number) => n),
  doc: vi.fn((_db, path: string) => ({ path })),
  runTransaction: async (_db: unknown, cb: (tx: any) => Promise<void>) => {
    runTransactionMock();
    counterValueRef.current += 1;
    const tx = {
      get: async () => ({
        exists: () => true,
        data: () => ({ current: counterValueRef.current - 1 }),
      }),
      set: vi.fn(),
      update: vi.fn(),
    };
    await cb(tx);
  },
}));
vi.mock("./utils", () => ({
  fetchCollection: vi.fn(async () => []),
  fetchDoc: fetchDocMock,
  createDoc: createDocMock,
  updateTenantDoc: updateTenantDocMock,
  getTenantDoc: vi.fn(),
  deleteTenantDoc: vi.fn(),
}));

import {
  assertFactureStatutTransition,
  assertFactureUpdateAllowed,
  executeCreateFactureMutation,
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
    fetchDocMock.mockReset();
    createDocMock.mockReset();
    updateTenantDocMock.mockReset();
    runTransactionMock.mockReset();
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
    createDocMock.mockImplementation(async (_t: string, _c: string, docData: any) => ({
      id: "new-fac",
      ...docData,
    }));

    const created = await executeCreateFactureMutation(
      "t1",
      {
        clientNom: "Alice",
        source: "Hebergement",
        typeDocument: "facture",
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

    expect(created.numero).toMatch(/^OKA-\d{4}-\d{4}$/);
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
    expect(updateTenantDocMock).not.toHaveBeenCalled();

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
});
