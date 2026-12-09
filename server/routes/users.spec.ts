import http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  verifyIdTokenMock,
  createUserMock,
  updateUserMock,
  getUserMock,
  getUserByEmailMock,
  deleteUserMock,
  setCustomUserClaimsMock,
  revokeRefreshTokensMock,
  firestoreDocs,
  docSetMock,
  docDeleteMock,
} = vi.hoisted(() => {
  const docs = new Map<string, Record<string, unknown>>();
  return {
    verifyIdTokenMock: vi.fn(),
    createUserMock: vi.fn(),
    updateUserMock: vi.fn(),
    getUserMock: vi.fn(),
    getUserByEmailMock: vi.fn(),
    deleteUserMock: vi.fn(),
    setCustomUserClaimsMock: vi.fn(),
    revokeRefreshTokensMock: vi.fn(),
    firestoreDocs: docs,
    docSetMock: vi.fn(),
    docDeleteMock: vi.fn(),
  };
});

vi.mock("../firebaseAdmin", () => ({
  adminAuth: {
    verifyIdToken: verifyIdTokenMock,
    createUser: createUserMock,
    updateUser: updateUserMock,
    getUser: getUserMock,
    getUserByEmail: getUserByEmailMock,
    deleteUser: deleteUserMock,
    setCustomUserClaims: setCustomUserClaimsMock,
    revokeRefreshTokens: revokeRefreshTokensMock,
  },
  adminDb: {
    collection: (colPath: string) => ({
      doc: (docId: string) => {
        const key = `${colPath}/${docId}`;
        return {
          get: async () => ({
            exists: firestoreDocs.has(key),
            data: () => firestoreDocs.get(key),
          }),
          set: async (data: Record<string, unknown>, _opts?: unknown) => {
            docSetMock(key, data);
            const prev = firestoreDocs.get(key) || {};
            firestoreDocs.set(key, { ...prev, ...data });
          },
          delete: async () => {
            docDeleteMock(key);
            firestoreDocs.delete(key);
          },
        };
      },
    }),
  },
}));

import { createServer } from "../index";

function requestJson(
  server: http.Server,
  method: string,
  reqPath: string,
  token: string,
  body?: unknown
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    if (!addr || typeof addr === "string") {
      reject(new Error("Invalid server address"));
      return;
    }
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: addr.port,
        path: reqPath,
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(payload
            ? {
                "Content-Type": "application/json",
                "Content-Length": Buffer.byteLength(payload),
              }
            : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let parsed: any = text;
          try {
            parsed = JSON.parse(text);
          } catch {}
          resolve({ status: res.statusCode || 0, body: parsed });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe("server/routes/users (C01 & M04)", () => {
  let server: http.Server | null = null;

  beforeEach(async () => {
    firestoreDocs.clear();
    verifyIdTokenMock.mockReset();
    createUserMock.mockReset();
    updateUserMock.mockReset();
    getUserMock.mockReset();
    getUserByEmailMock.mockReset();
    deleteUserMock.mockReset();
    setCustomUserClaimsMock.mockReset();
    revokeRefreshTokensMock.mockReset();
    docSetMock.mockReset();
    docDeleteMock.mockReset();

    verifyIdTokenMock.mockResolvedValue({
      uid: "admin-a",
      role: "admin",
      tenantId: "tenant-a",
    });

    const app = createServer();
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
  });

  it("POST /api/users renvoie 409 sur auth/email-already-exists sans écraser mot de passe ni claims (C01)", async () => {
    createUserMock.mockRejectedValueOnce({ code: "auth/email-already-exists" });

    const res = await requestJson(server!, "POST", "/api/users", "admin-token", {
      tenantId: "tenant-a",
      nom: "Attaquant",
      login: "victim@tenant-b.com",
      password: "Password123!",
      role: "reception",
    });

    expect(res.status).toBe(409);
    expect(updateUserMock).not.toHaveBeenCalled();
    expect(setCustomUserClaimsMock).not.toHaveBeenCalled();
    expect(docSetMock).not.toHaveBeenCalled();
  });

  it("POST /api/users rejette les rôles hors enum fermé et protège contre cross-tenant", async () => {
    const badRole = await requestJson(server!, "POST", "/api/users", "admin-token", {
      tenantId: "tenant-a",
      nom: "Jean",
      login: "jean@tenant-a.com",
      password: "Password123!",
      role: "super_god_mode",
    });
    expect(badRole.status).toBe(400);

    const crossTenant = await requestJson(server!, "POST", "/api/users", "admin-token", {
      tenantId: "tenant-b",
      nom: "Jean",
      login: "jean@tenant-b.com",
      password: "Password123!",
      role: "reception",
    });
    expect(crossTenant.status).toBe(403);
  });

  it("POST /api/users normalise staff_resto -> serveur et injecte les claims abonnement du tenant", async () => {
    firestoreDocs.set("tenants/tenant-a/config/main", {
      subscription: { status: "active", endDate: "2026-12-31", graceDays: 5 },
    });
    createUserMock.mockResolvedValueOnce({ uid: "new-uid-1" });

    const res = await requestJson(server!, "POST", "/api/users", "admin-token", {
      tenantId: "tenant-a",
      nom: "Paul Serveur",
      login: "paul@tenant-a.com",
      password: "Password123!",
      role: "staff_resto",
    });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe("serveur");
    expect(setCustomUserClaimsMock).toHaveBeenCalledWith(
      "new-uid-1",
      expect.objectContaining({
        tenantId: "tenant-a",
        role: "serveur",
        suspended: false,
        subUntil: expect.any(Number),
      })
    );
  });

  it("PUT /api/users/:id refuse de modifier un utilisateur appartenant à un autre tenant (C01)", async () => {
    getUserMock.mockResolvedValueOnce({
      uid: "victim-uid",
      customClaims: { tenantId: "tenant-b", role: "admin" },
    });

    const res = await requestJson(server!, "PUT", "/api/users/victim-uid", "admin-token", {
      tenantId: "tenant-a",
      role: "reception",
    });

    expect(res.status).toBe(403);
    expect(updateUserMock).not.toHaveBeenCalled();
    expect(setCustomUserClaimsMock).not.toHaveBeenCalled();
    expect(docSetMock).not.toHaveBeenCalled();
  });

  it("PUT /api/users/:id préserve subUntil et révoque les tokens lors d'une désactivation (Inactif/Suspendu)", async () => {
    getUserMock.mockResolvedValueOnce({
      uid: "u1",
      customClaims: {
        tenantId: "tenant-a",
        role: "reception",
        subUntil: 1999999999000,
        suspended: false,
      },
    });

    const res = await requestJson(server!, "PUT", "/api/users/u1", "admin-token", {
      tenantId: "tenant-a",
      role: "comptoir",
      statut: "Inactif",
    });

    expect(res.status).toBe(200);
    expect(updateUserMock).toHaveBeenCalledWith("u1", { disabled: true });
    expect(revokeRefreshTokensMock).toHaveBeenCalledWith("u1");
    expect(setCustomUserClaimsMock).toHaveBeenCalledWith(
      "u1",
      expect.objectContaining({
        tenantId: "tenant-a",
        role: "comptoir",
        subUntil: 1999999999000,
        suspended: false,
      })
    );
  });

  it("PUT /api/users/:id refuse la création Auth fallback sans rôle valide (jamais fallback admin)", async () => {
    getUserMock.mockRejectedValueOnce({ code: "auth/user-not-found" });
    getUserByEmailMock.mockRejectedValueOnce({ code: "auth/user-not-found" });

    const res = await requestJson(server!, "PUT", "/api/users/legacy-doc", "admin-token", {
      tenantId: "tenant-a",
      login: "legacy@tenant-a.com",
      password: "Password123!",
    });

    expect(res.status).toBe(400);
    expect(createUserMock).not.toHaveBeenCalled();
  });

  it("DELETE /api/users/:id résout authUid depuis Firestore et bloque une cible cross-tenant", async () => {
    firestoreDocs.set("tenants/tenant-a/utilisateurs/doc-legacy-1", {
      authUid: "real-victim-uid",
      login: "victim@tenant-b.com",
      role: "admin",
    });
    getUserMock.mockResolvedValueOnce({
      uid: "real-victim-uid",
      customClaims: { tenantId: "tenant-b", role: "admin" },
    });

    const res = await requestJson(
      server!,
      "DELETE",
      "/api/users/doc-legacy-1?tenantId=tenant-a",
      "admin-token"
    );

    expect(res.status).toBe(403);
    expect(deleteUserMock).not.toHaveBeenCalled();
    expect(docDeleteMock).not.toHaveBeenCalled();
  });

  it("DELETE /api/users/:id supprime Auth via authUid puis le document Firestore", async () => {
    firestoreDocs.set("tenants/tenant-a/utilisateurs/doc-legacy-2", {
      authUid: "auth-uid-2",
      login: "staff@tenant-a.com",
      role: "serveur",
    });
    getUserMock.mockResolvedValueOnce({
      uid: "auth-uid-2",
      customClaims: { tenantId: "tenant-a", role: "serveur" },
    });

    const res = await requestJson(
      server!,
      "DELETE",
      "/api/users/doc-legacy-2?tenantId=tenant-a",
      "admin-token"
    );

    expect(res.status).toBe(200);
    expect(deleteUserMock).toHaveBeenCalledWith("auth-uid-2");
    expect(docDeleteMock).toHaveBeenCalledWith(
      "tenants/tenant-a/utilisateurs/doc-legacy-2"
    );
  });

  it("Lot 5C : refuse 403 un compte Auth sans claim tenantId absent de Firestore, mais autorise un profil legacy présent dans le tenant", async () => {
    // 1. Cible sans claim tenantId ET absente de tenants/tenant-a/utilisateurs -> 403 en PUT et DELETE
    getUserMock.mockResolvedValue({
      uid: "orphan-uid",
      customClaims: {},
    });

    const putForbidden = await requestJson(
      server!,
      "PUT",
      "/api/users/orphan-uid",
      "admin-token",
      { tenantId: "tenant-a", role: "reception" }
    );
    expect(putForbidden.status).toBe(403);
    expect(updateUserMock).not.toHaveBeenCalled();

    const deleteForbidden = await requestJson(
      server!,
      "DELETE",
      "/api/users/orphan-uid?tenantId=tenant-a",
      "admin-token"
    );
    expect(deleteForbidden.status).toBe(403);
    expect(deleteUserMock).not.toHaveBeenCalled();

    // 2. Profil legacy Oka Lodge sans claim tenantId MAIS présent dans tenants/tenant-a/utilisateurs -> autorisé
    firestoreDocs.set("tenants/tenant-a/utilisateurs/legacy-oka-uid", {
      authUid: "legacy-oka-uid",
      login: "legacy@okalodge.mg",
      role: "reception",
    });
    getUserMock.mockResolvedValueOnce({
      uid: "legacy-oka-uid",
      customClaims: {},
    });

    const putAllowed = await requestJson(
      server!,
      "PUT",
      "/api/users/legacy-oka-uid",
      "admin-token",
      { tenantId: "tenant-a", role: "comptoir" }
    );
    expect(putAllowed.status).toBe(200);
    expect(setCustomUserClaimsMock).toHaveBeenCalledWith(
      "legacy-oka-uid",
      expect.objectContaining({ tenantId: "tenant-a", role: "comptoir" })
    );
  });
});
