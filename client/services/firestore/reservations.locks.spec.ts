import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Chambre, ChambreMaintenance, Reservation } from "@shared/api";

const { storeState, fetchCollectionMock, fetchDocMock } = vi.hoisted(() => ({
  storeState: {
    docs: new Map<string, any>(),
    failOnWritePath: null as string | null,
    autoIdCounter: 0,
  },
  fetchCollectionMock: vi.fn(),
  fetchDocMock: vi.fn(),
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
  useAuth: () => ({ user: { uid: "u1", email: "rec@hotel.mg" } }),
}));
vi.mock("firebase/firestore", () => ({
  where: vi.fn((field: string, op: string, val: any) => ({ field, op, val })),
  limit: vi.fn((n: number) => ({ limit: n })),
  doc: vi.fn((arg1: any, path?: string) => {
    if (typeof path === "string") return { path, id: path.split("/").pop() };
    if (arg1 && typeof arg1.path === "string") {
      storeState.autoIdCounter += 1;
      const id = `res-auto-${storeState.autoIdCounter}`;
      return { path: `${arg1.path}/${id}`, id };
    }
    return { path: "unknown/id", id: "id" };
  }),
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
        stagedDeletes.delete(ref.path);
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
        if (!base) throw new Error(`Missing doc for update ${ref.path}`);
        stagedWrites.set(ref.path, { ...base, ...cloneVal(partial) });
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
  cleanData: (obj: any) => obj,
}));

import {
  executeCreateHebergementReservation,
  executeDeleteHebergementReservation,
  executeUpdateHebergementReservation,
  generateHebergementInvoice,
} from "./reservations";

const defaultRoom: Chambre = {
  id: "ch-101",
  numero: "101",
  categorie: "Suite",
  tarif_base: 100000,
  capacite: 2,
  statut: "libre",
};

describe("client/services/firestore/reservations — Verrous roomLocks & Atomicité (E10, E20)", () => {
  beforeEach(() => {
    storeState.docs = new Map();
    storeState.failOnWritePath = null;
    storeState.autoIdCounter = 0;
    fetchCollectionMock.mockReset();
    fetchDocMock.mockReset();

    fetchCollectionMock.mockImplementation(async (_t: string, col: string) => {
      if (col === "chambres") return [defaultRoom];
      if (col === "chambresMaintenance") return [] as ChambreMaintenance[];
      if (col === "reservations") {
        const res: Reservation[] = [];
        storeState.docs.forEach((v, k) => {
          if (k.startsWith("tenants/t1/reservations/")) {
            res.push({ id: k.split("/").pop()!, ...v });
          }
        });
        return res;
      }
      return [];
    });

    fetchDocMock.mockImplementation(async (_t: string, col: string, id: string) => {
      const data = storeState.docs.get(`tenants/t1/${col}/${id}`);
      return data ? { id, ...data } : null;
    });
  });

  it("crée les roomLocks par nuit, rejette une 2e réservation concurrente et libère les verrous à l'annulation/suppression", async () => {
    const res1 = await executeCreateHebergementReservation(
      "t1",
      {
        clientId: "cli-1",
        chambreId: "ch-101",
        chambreIds: ["ch-101"],
        dateDebut: "2026-07-10T00:00:00.000Z",
        dateFin: "2026-07-12T00:00:00.000Z",
        statut: "confirmee",
      } as any,
      "rec@hotel.mg"
    );

    expect(storeState.docs.get("tenants/t1/roomLocks/ch-101_2026-07-10")?.reservationId).toBe(res1.id);
    expect(storeState.docs.get("tenants/t1/roomLocks/ch-101_2026-07-11")?.reservationId).toBe(res1.id);
    expect(storeState.docs.has("tenants/t1/roomLocks/ch-101_2026-07-12")).toBe(false);

    // Même si une requête concurrente ne voit pas encore res1 dans le fetchCollection initial, le verrou Firestore bloque !
    fetchCollectionMock.mockImplementationOnce(async () => []).mockResolvedValueOnce([]).mockResolvedValueOnce([defaultRoom]);
    await expect(
      executeCreateHebergementReservation(
        "t1",
        {
          clientId: "cli-2",
          chambreId: "ch-101",
          chambreIds: ["ch-101"],
          dateDebut: "2026-07-11T00:00:00.000Z",
          dateFin: "2026-07-13T00:00:00.000Z",
          statut: "confirmee",
        } as any,
        "rec2@hotel.mg"
      )
    ).rejects.toThrow(/déjà occupée/i);

    // Déplacement des dates de [10, 12) vers [12, 14) : supprime les vieux verrous et pose les nouveaux
    await executeUpdateHebergementReservation("t1", {
      id: res1.id,
      dateDebut: "2026-07-12T00:00:00.000Z",
      dateFin: "2026-07-14T00:00:00.000Z",
    });
    expect(storeState.docs.has("tenants/t1/roomLocks/ch-101_2026-07-10")).toBe(false);
    expect(storeState.docs.get("tenants/t1/roomLocks/ch-101_2026-07-12")?.reservationId).toBe(res1.id);
    expect(storeState.docs.get("tenants/t1/roomLocks/ch-101_2026-07-13")?.reservationId).toBe(res1.id);

    // Annulation : libère tous les verrous
    await executeUpdateHebergementReservation("t1", {
      id: res1.id,
      statut: "annulee",
    });
    expect(storeState.docs.has("tenants/t1/roomLocks/ch-101_2026-07-12")).toBe(false);
    expect(storeState.docs.has("tenants/t1/roomLocks/ch-101_2026-07-13")).toBe(false);

    // Réactivation puis suppression : libère également tous les verrous
    await executeUpdateHebergementReservation("t1", {
      id: res1.id,
      statut: "confirmee",
    });
    expect(storeState.docs.get("tenants/t1/roomLocks/ch-101_2026-07-12")?.reservationId).toBe(res1.id);

    await executeDeleteHebergementReservation("t1", res1.id);
    expect(storeState.docs.has(`tenants/t1/reservations/${res1.id}`)).toBe(false);
    expect(storeState.docs.has("tenants/t1/roomLocks/ch-101_2026-07-12")).toBe(false);
    expect(storeState.docs.has("tenants/t1/roomLocks/ch-101_2026-07-13")).toBe(false);
  });

  it("rollback le compteur et la facture si la mise à jour des séjours échoue dans generateHebergementInvoice (E10)", async () => {
    storeState.docs.set("tenants/t1/counters/factures_2026", { current: 5 });
    storeState.docs.set("tenants/t1/clients/cli-1", { nom: "Hotel Guest" });
    storeState.docs.set("tenants/t1/chambres/ch-101", defaultRoom);
    storeState.docs.set("tenants/t1/config/main", { invoicePrefix: "OKA" });
    const reservation: Reservation = {
      id: "res-inv-1",
      type: "hebergement",
      clientId: "cli-1",
      chambreId: "ch-101",
      chambreIds: ["ch-101"],
      dateDebut: "2026-07-10T00:00:00.000Z",
      dateFin: "2026-07-12T00:00:00.000Z",
      statut: "confirmee",
      gracePeriodMinutes: 0,
      stays: [
        {
          id: "stay_1",
          chambreId: "ch-101",
          dateDebut: "2026-07-10T00:00:00.000Z",
          dateFin: "2026-07-12T00:00:00.000Z",
          nuits: 2,
          tarifBase: 100000,
        },
      ],
    };
    storeState.docs.set("tenants/t1/reservations/res-inv-1", reservation);

    // Simule échec de mise à jour de reservations/res-inv-1
    storeState.failOnWritePath = "tenants/t1/reservations/res-inv-1";
    await expect(
      generateHebergementInvoice("t1", reservation, { typeDocument: "facture" })
    ).rejects.toThrow(/Simulated failure/);

    // Le compteur NE doit PAS avoir été consommé ni aucune facture orpheline créée
    expect(storeState.docs.get("tenants/t1/counters/factures_2026").current).toBe(5);
    expect(
      Array.from(storeState.docs.keys()).filter((k) => k.startsWith("tenants/t1/factures/"))
    ).toHaveLength(0);
  });

  it("Lot 5C : libère les roomLocks sur statut no_show et sur séjour individuellement annulé, permettant une nouvelle réservation", async () => {
    const multiStayRes = await executeCreateHebergementReservation("t1", {
      clientId: "cli-1",
      chambreId: "ch-101",
      chambreIds: ["ch-101", "ch-102"],
      dateDebut: "2026-08-01T00:00:00.000Z",
      dateFin: "2026-08-03T00:00:00.000Z",
      statut: "confirmee",
      stays: [
        {
          id: "stay-a",
          chambreId: "ch-101",
          dateDebut: "2026-08-01",
          dateFin: "2026-08-03",
          nuits: 2,
          statut: "confirmee",
        },
        {
          id: "stay-b",
          chambreId: "ch-102",
          dateDebut: "2026-08-01",
          dateFin: "2026-08-03",
          nuits: 2,
          statut: "confirmee",
        },
      ],
    });

    expect(storeState.docs.has("tenants/t1/roomLocks/ch-101_2026-08-01")).toBe(true);
    expect(storeState.docs.has("tenants/t1/roomLocks/ch-102_2026-08-01")).toBe(true);

    // Annulation du séjour 1 seul (stay-a) -> libère ch-101 mais garde ch-102 verrouillé
    await executeUpdateHebergementReservation("t1", {
      id: multiStayRes.id,
      stays: [
        {
          id: "stay-a",
          chambreId: "ch-101",
          dateDebut: "2026-08-01",
          dateFin: "2026-08-03",
          nuits: 2,
          statut: "annulee",
        },
        {
          id: "stay-b",
          chambreId: "ch-102",
          dateDebut: "2026-08-01",
          dateFin: "2026-08-03",
          nuits: 2,
          statut: "confirmee",
        },
      ],
    });
    expect(storeState.docs.has("tenants/t1/roomLocks/ch-101_2026-08-01")).toBe(false);
    expect(storeState.docs.has("tenants/t1/roomLocks/ch-102_2026-08-01")).toBe(true);

    // Passage en no_show global -> libère ch-102 immédiatement
    await executeUpdateHebergementReservation("t1", {
      id: multiStayRes.id,
      statut: "no_show",
    });
    expect(storeState.docs.has("tenants/t1/roomLocks/ch-102_2026-08-01")).toBe(false);

    // Une nouvelle réservation sur ch-101 aux mêmes dates est immédiatement possible
    const rebook = await executeCreateHebergementReservation("t1", {
      clientId: "cli-2",
      chambreId: "ch-101",
      chambreIds: ["ch-101"],
      dateDebut: "2026-08-01",
      dateFin: "2026-08-03",
      statut: "confirmee",
    });
    expect(rebook.id).toBeTruthy();
    expect(storeState.docs.get("tenants/t1/roomLocks/ch-101_2026-08-01")?.reservationId).toBe(
      rebook.id
    );
  });
});
