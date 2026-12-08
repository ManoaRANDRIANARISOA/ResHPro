import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TableResto } from "@shared/api";

const { fetchCollectionMock, batchSetMock, batchDeleteMock, batchCommitMock } = vi.hoisted(() => ({
  fetchCollectionMock: vi.fn(),
  batchSetMock: vi.fn(),
  batchDeleteMock: vi.fn(),
  batchCommitMock: vi.fn(),
}));

vi.mock("@/services/firebase", () => ({ db: {} }));
vi.mock("@/services/firebase-auth", () => ({ auth: {} }));
vi.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: "t1" }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { uid: "u1" } }) }));
vi.mock("firebase/firestore", () => ({
  writeBatch: vi.fn(() => ({
    set: batchSetMock,
    delete: batchDeleteMock,
    commit: batchCommitMock,
  })),
}));
vi.mock("./utils", () => ({
  fetchCollection: fetchCollectionMock,
  getTenantDoc: (tenantId: string, col: string, id: string) => ({
    path: `tenants/${tenantId}/${col}/${id}`,
    id,
  }),
  cleanData: (obj: any) => obj,
}));

import {
  createNewTable,
  executeSaveTablesMutation,
  renameTablePreserveId,
} from "./tables";

describe("client/services/firestore/tables — Identifiants immuables & batch atomique (M07)", () => {
  beforeEach(() => {
    fetchCollectionMock.mockReset();
    batchSetMock.mockReset();
    batchDeleteMock.mockReset();
    batchCommitMock.mockReset();
    batchCommitMock.mockResolvedValue(undefined);
  });

  it("conserve l'id technique d'une table lors de son renommage (rétrocompatibilité T1) et génère un id stable à la création", () => {
    const initial: TableResto[] = [
      { id: "T1", numero: "T1", capacite: 4, statut: "libre" },
      { id: "tbl_abc12345", numero: "T2", capacite: 2, statut: "libre" },
    ];

    const renamed = renameTablePreserveId(initial, 0, "Terrasse VIP");
    expect(renamed[0].id).toBe("T1");
    expect(renamed[0].numero).toBe("Terrasse VIP");
    expect(renamed[1]).toEqual(initial[1]);

    const added = createNewTable(2, renamed);
    expect(added.id).toMatch(/^tbl_/);
    expect(added.id).not.toBe("T1");
    expect(added.numero).toBe("T3");
  });

  it("sauvegarde via writeBatch sans supprimer une table simplement renommée", async () => {
    const existing: TableResto[] = [
      { id: "T1", numero: "T1", capacite: 4, statut: "libre" },
      { id: "T2", numero: "T2", capacite: 2, statut: "libre" },
    ];
    fetchCollectionMock.mockResolvedValueOnce(existing);

    const next: TableResto[] = [
      { id: "T1", numero: "Salon 1", capacite: 4, statut: "libre" },
    ];

    await executeSaveTablesMutation("t1", next);

    // T2 retirée -> supprimée ; T1 renommée -> mise à jour sans suppression
    expect(batchDeleteMock).toHaveBeenCalledTimes(1);
    expect(batchDeleteMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: "tenants/t1/tables/T2" })
    );
    expect(batchSetMock).toHaveBeenCalledTimes(1);
    expect(batchSetMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: "tenants/t1/tables/T1" }),
      expect.objectContaining({ id: "T1", numero: "Salon 1" })
    );
    expect(batchCommitMock).toHaveBeenCalledTimes(1);
  });
});
