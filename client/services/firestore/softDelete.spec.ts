import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  fetchCollectionMock,
  fetchDocMock,
  updateTenantDocMock,
  deleteTenantDocMock,
  whereMock,
  limitMock,
} = vi.hoisted(() => ({
  fetchCollectionMock: vi.fn(),
  fetchDocMock: vi.fn(),
  updateTenantDocMock: vi.fn(),
  deleteTenantDocMock: vi.fn(),
  whereMock: vi.fn((f: string, op: string, v: any) => ({ type: "where", f, op, v })),
  limitMock: vi.fn((n: number) => ({ type: "limit", n })),
}));

vi.mock("@/services/firebase", () => ({ db: {} }));
vi.mock("@/services/firebase-auth", () => ({ auth: {} }));
vi.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: "t1" }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { uid: "u1" } }) }));
vi.mock("firebase/firestore", () => ({
  where: whereMock,
  limit: limitMock,
}));
vi.mock("./utils", () => ({
  fetchCollection: fetchCollectionMock,
  fetchDoc: fetchDocMock,
  createDoc: vi.fn(),
  setDocWithId: vi.fn(),
  updateTenantDoc: updateTenantDocMock,
  deleteTenantDoc: deleteTenantDocMock,
}));

import { executeDeleteOrArchiveChambre } from "./chambres";
import { executeDeleteOrArchiveStockProduit } from "./stock";

describe("Soft-delete Chambres & Stock (E24, ADR-003)", () => {
  beforeEach(() => {
    fetchCollectionMock.mockReset();
    fetchDocMock.mockReset();
    updateTenantDocMock.mockReset();
    deleteTenantDocMock.mockReset();
    whereMock.mockClear();
    limitMock.mockClear();
  });

  it("archive une chambre référencée par une réservation (limit 1) et supprime une chambre jamais utilisée", async () => {
    fetchCollectionMock
      .mockResolvedValueOnce([{ id: "res-1" }])
      .mockResolvedValueOnce([]);

    const archived = await executeDeleteOrArchiveChambre("t1", "ch-101", "dir@hotel.mg");
    expect(archived).toEqual({ id: "ch-101", archived: true });
    expect(limitMock).toHaveBeenCalledWith(1);
    expect(updateTenantDocMock).toHaveBeenCalledWith(
      "t1",
      "chambres",
      "ch-101",
      expect.objectContaining({
        archivedBy: "dir@hotel.mg",
        archivedAt: expect.any(String),
      })
    );
    expect(deleteTenantDocMock).not.toHaveBeenCalled();

    updateTenantDocMock.mockReset();
    fetchCollectionMock.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const deleted = await executeDeleteOrArchiveChambre("t1", "ch-empty");
    expect(deleted).toEqual({ id: "ch-empty", archived: false });
    expect(deleteTenantDocMock).toHaveBeenCalledWith("t1", "chambres", "ch-empty");
  });

  it("archive un produit de stock référencé dans fiches-techniques ou avec stock > 0 et supprime si inutilisé", async () => {
    fetchDocMock.mockResolvedValueOnce({ id: "prod-1", stockTheorique: 0 });
    fetchCollectionMock
      .mockResolvedValueOnce([]) // mouvements-stock
      .mockResolvedValueOnce([
        { id: "ft-1", ingredients: [{ produitId: "prod-1", quantite: 0.2 }] },
      ]); // fiches-techniques

    const archived = await executeDeleteOrArchiveStockProduit("t1", "prod-1", "econome@hotel.mg");
    expect(archived).toEqual({ id: "prod-1", action: "archived" });
    expect(updateTenantDocMock).toHaveBeenCalledWith(
      "t1",
      "stock",
      "prod-1",
      expect.objectContaining({
        archivedBy: "econome@hotel.mg",
        archivedAt: expect.any(String),
      })
    );
    expect(deleteTenantDocMock).not.toHaveBeenCalled();

    updateTenantDocMock.mockReset();
    fetchDocMock.mockResolvedValueOnce({ id: "prod-2", stockTheorique: 0 });
    fetchCollectionMock.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const deleted = await executeDeleteOrArchiveStockProduit("t1", "prod-2");
    expect(deleted).toEqual({ id: "prod-2", action: "deleted" });
    expect(deleteTenantDocMock).toHaveBeenCalledWith("t1", "stock", "prod-2");
  });
});
