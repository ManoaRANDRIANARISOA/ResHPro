import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Client } from "@shared/api";

const {
  fetchCollectionMock,
  createDocMock,
  updateTenantDocMock,
  deleteTenantDocMock,
  whereMock,
  limitMock,
} = vi.hoisted(() => ({
  fetchCollectionMock: vi.fn(),
  createDocMock: vi.fn(),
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
  createDoc: createDocMock,
  updateTenantDoc: updateTenantDocMock,
  deleteTenantDoc: deleteTenantDocMock,
}));

import {
  executeCreateClientMutation,
  executeDeleteOrArchiveClientMutation,
  findPotentialDuplicateClients,
} from "./clients";

function makeClient(overrides: Partial<Client> = {}): Client {
  return {
    id: "cli-1",
    nom: "Jean Dupont",
    telephone: "034 11 222 33",
    email: "jean1@example.com",
    ...overrides,
  };
}

describe("client/services/firestore/clients — Homonymes & Soft-delete (E23, E24)", () => {
  beforeEach(() => {
    fetchCollectionMock.mockReset();
    createDocMock.mockReset();
    updateTenantDocMock.mockReset();
    deleteTenantDocMock.mockReset();
    whereMock.mockClear();
    limitMock.mockClear();
  });

  it("autorise deux homonymes avec téléphones différents ou vides sans fusionner silencieusement (E23)", async () => {
    const jean1 = makeClient({
      id: "cli-jean-1",
      nom: "Jean Dupont",
      telephone: "034 11 222 33",
      email: "jean1@example.com",
    });

    // Homonyme avec téléphone différent
    const checkDiffPhone = findPotentialDuplicateClients(
      { nom: "jean dupont", telephone: "032 99 888 77" },
      [jean1]
    );
    expect(checkDiffPhone.exactMatch).toBeNull();
    expect(checkDiffPhone.homonyms.map((c) => c.id)).toEqual(["cli-jean-1"]);

    // Homonyme sans téléphone : détecté comme homonyme mais jamais fusionné automatiquement
    const checkNoPhone = findPotentialDuplicateClients({ nom: "Jean Dupont" }, [jean1]);
    expect(checkNoPhone.exactMatch).toBeNull();
    expect(checkNoPhone.homonyms).toHaveLength(1);

    // Même nom ET même téléphone (espaces ignorés) -> doublon exact
    const checkSamePhone = findPotentialDuplicateClients(
      { nom: "JEAN DUPONT", telephone: "0341122233" },
      [jean1]
    );
    expect(checkSamePhone.exactMatch?.id).toBe("cli-jean-1");

    // Même nom générique ("-" ou "Client de passage") -> ni exactMatch ni liste d'homonymes bloquante
    const walkIn = makeClient({ id: "cli-walkin", nom: "Client de passage", telephone: "" });
    const checkWalkIn = findPotentialDuplicateClients({ nom: "Client de passage" }, [walkIn]);
    expect(checkWalkIn.exactMatch).toBeNull();
    expect(checkWalkIn.homonyms).toHaveLength(0);

    // Exécution mutation avec un homonyme : crée un NOUVEAU client distinct
    fetchCollectionMock.mockResolvedValueOnce([jean1]);
    createDocMock.mockImplementationOnce(async (_t: string, _c: string, data: any) => ({
      id: "cli-jean-2",
      ...data,
    }));

    const createdHomonym = await executeCreateClientMutation("t1", {
      nom: "Jean Dupont",
      telephone: "032 99 888 77",
    });
    expect(createdHomonym.id).toBe("cli-jean-2");
    expect(updateTenantDocMock).not.toHaveBeenCalled();

    // Exécution mutation avec doublon exact (même nom + même tél, email manquant enrichi)
    fetchCollectionMock.mockResolvedValueOnce([
      makeClient({ id: "cli-jean-3", nom: "Jean Dupont", telephone: "034 11 222 33", email: "" }),
    ]);
    const mergedExact = await executeCreateClientMutation("t1", {
      nom: "Jean Dupont",
      telephone: "0341122233",
      email: "new@example.com",
    });
    expect(mergedExact.id).toBe("cli-jean-3");
    expect(updateTenantDocMock).toHaveBeenCalledWith("t1", "clients", "cli-jean-3", {
      email: "new@example.com",
    });
  });

  it("utilise des requêtes bornées limit(1) et archive un client référencé au lieu de le supprimer (E24)", async () => {
    // Client avec réservation liée -> archivage soft-delete
    fetchCollectionMock
      .mockResolvedValueOnce([{ id: "res-1" }]) // reservations
      .mockResolvedValueOnce([]); // factures

    const archivedRes = await executeDeleteOrArchiveClientMutation("t1", "cli-hist", "admin@hotel.mg");
    expect(archivedRes).toEqual({ id: "cli-hist", action: "archived" });
    expect(limitMock).toHaveBeenCalledWith(1);
    expect(whereMock).toHaveBeenCalledWith("clientId", "==", "cli-hist");
    expect(updateTenantDocMock).toHaveBeenCalledWith(
      "t1",
      "clients",
      "cli-hist",
      expect.objectContaining({
        archivedBy: "admin@hotel.mg",
        archivedAt: expect.any(String),
      })
    );
    expect(deleteTenantDocMock).not.toHaveBeenCalled();

    // Client orphelin sans historique -> suppression réelle
    updateTenantDocMock.mockReset();
    fetchCollectionMock.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const deletedRes = await executeDeleteOrArchiveClientMutation("t1", "cli-orphan");
    expect(deletedRes).toEqual({ id: "cli-orphan", action: "deleted" });
    expect(deleteTenantDocMock).toHaveBeenCalledWith("t1", "clients", "cli-orphan");
  });

  it("préserve la compatibilité des clients legacy sans champ archivedAt dans findPotentialDuplicateClients (ADR-003)", () => {
    const legacyActive = makeClient({ id: "cli-legacy", nom: "Rakoto", telephone: "0340000001" });
    const archivedSameName = makeClient({
      id: "cli-arch",
      nom: "Rakoto",
      telephone: "0340000001",
      archivedAt: "2026-04-01T00:00:00.000Z",
    });

    const res = findPotentialDuplicateClients(
      { nom: "Rakoto", telephone: "0340000001" },
      [archivedSameName, legacyActive]
    );
    expect(res.exactMatch?.id).toBe("cli-legacy");
  });
});
