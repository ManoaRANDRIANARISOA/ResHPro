import http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  verifyIdTokenMock,
  getUserMock,
  setCustomUserClaimsMock,
  revokeRefreshTokensMock,
  firestoreDocs,
  batchCommitMock,
} = vi.hoisted(() => {
  const docs = new Map<string, Record<string, unknown>>();
  return {
    verifyIdTokenMock: vi.fn(),
    getUserMock: vi.fn(),
    setCustomUserClaimsMock: vi.fn(),
    revokeRefreshTokensMock: vi.fn(),
    firestoreDocs: docs,
    batchCommitMock: vi.fn(),
  };
});

vi.mock("../firebaseAdmin", () => {
  const makeDocRef = (colPath: string, docId: string) => {
    const key = `${colPath}/${docId}`;
    return {
      __key: key,
      get: async () => ({
        exists: firestoreDocs.has(key),
        data: () => firestoreDocs.get(key),
      }),
      set: async (data: Record<string, unknown>, _opts?: unknown) => {
        const prev = firestoreDocs.get(key) || {};
        firestoreDocs.set(key, { ...prev, ...data });
      },
    };
  };

  return {
    adminAuth: {
      verifyIdToken: verifyIdTokenMock,
      getUser: getUserMock,
      setCustomUserClaims: setCustomUserClaimsMock,
      revokeRefreshTokens: revokeRefreshTokensMock,
    },
    adminDb: {
      collection: (colPath: string) => ({
        doc: (docId: string) => makeDocRef(colPath, docId),
        get: async () => {
          const prefix = `${colPath}/`;
          const docs: Array<{ id: string; data: () => Record<string, unknown> }> = [];
          for (const [k, v] of firestoreDocs.entries()) {
            if (k.startsWith(prefix) && !k.slice(prefix.length).includes("/")) {
              docs.push({ id: k.slice(prefix.length), data: () => v });
            }
          }
          return { empty: docs.length === 0, docs };
        },
      }),
      batch: () => {
        const ops: Array<{ ref: { __key: string }; data: Record<string, unknown> }> = [];
        return {
          set: (ref: { __key: string }, data: Record<string, unknown>) => {
            ops.push({ ref, data });
          },
          commit: async () => {
            batchCommitMock(ops.length);
            for (const op of ops) {
              const prev = firestoreDocs.get(op.ref.__key) || {};
              firestoreDocs.set(op.ref.__key, { ...prev, ...op.data });
            }
          },
        };
      },
      runTransaction: async (fn: (tx: any) => Promise<any>) => {
        const txOps: Array<{ ref: { __key: string }; data: Record<string, unknown> }> = [];
        const tx = {
          get: async (ref: { __key: string }) => ({
            exists: firestoreDocs.has(ref.__key),
            data: () => firestoreDocs.get(ref.__key),
          }),
          set: (ref: { __key: string }, data: Record<string, unknown>) => {
            txOps.push({ ref, data });
          },
        };
        const result = await fn(tx);
        for (const op of txOps) {
          const prev = firestoreDocs.get(op.ref.__key) || {};
          firestoreDocs.set(op.ref.__key, { ...prev, ...op.data });
        }
        return result;
      },
    },
  };
});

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

describe("server/routes/superadmin (C02, M01, M02, ADR-002)", () => {
  let server: http.Server | null = null;

  beforeEach(async () => {
    firestoreDocs.clear();
    verifyIdTokenMock.mockReset();
    getUserMock.mockReset();
    setCustomUserClaimsMock.mockReset();
    revokeRefreshTokensMock.mockReset();
    batchCommitMock.mockReset();

    verifyIdTokenMock.mockResolvedValue({
      uid: "super-1",
      email: "sa@reshpro.mg",
      superAdmin: true,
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

  it("refuse un admin tenant (sans superAdmin=true) sur toutes les routes superadmin (C02)", async () => {
    verifyIdTokenMock.mockResolvedValueOnce({
      uid: "tenant-admin",
      email: "admin@resipro.admin.fake",
      role: "admin",
      tenantId: "oka-lodge",
    });

    const res = await requestJson(
      server!,
      "POST",
      "/api/superadmin/modules",
      "tenant-admin-token",
      {
        tenantId: "oka-lodge",
        modules: {
          hebergement: true,
          restaurant: true,
          stock: true,
          fichesTechniques: true,
          analyseEcarts: true,
        },
      }
    );
    expect(res.status).toBe(403);
  });

  it("POST /provision crée atomiquement tenant + publicConfig (SANS modules) + config/main et refuse les doublons (409)", async () => {
    const payload = {
      tenantId: "hotel-test",
      nom: "Hotel Test",
      themePrimary: "#111111",
      themeSecondary: "#222222",
      invoicePrefix: "HTL",
      modules: {
        hebergement: true,
        restaurant: true,
        stock: true,
        fichesTechniques: true,
        analyseEcarts: true,
        rhPlanningPaie: true,
      },
      subscription: {
        status: "trial",
        startDate: "2026-06-01",
        endDate: "2026-06-15",
        plan: "premium",
        durationMonths: 0,
      },
    };

    const created = await requestJson(
      server!,
      "POST",
      "/api/superadmin/provision",
      "sa-token",
      payload
    );
    expect(created.status).toBe(201);
    expect(firestoreDocs.get("tenants/hotel-test/publicConfig/main")).not.toHaveProperty("modules");
    expect(firestoreDocs.get("tenants/hotel-test/config/main")).toHaveProperty("modules");
    expect(firestoreDocs.get("tenants/hotel-test/config/main")).toHaveProperty("policies", {
      dircomScope: "all",
      billingMode: "per_stay",
    });

    const duplicate = await requestJson(
      server!,
      "POST",
      "/api/superadmin/provision",
      "sa-token",
      payload
    );
    expect(duplicate.status).toBe(409);
  });

  it("POST /modules écrit UNIQUEMENT dans config/main et jamais dans publicConfig/main (M01)", async () => {
    firestoreDocs.set("tenants/t1/publicConfig/main", { nom: "Hotel 1" });
    firestoreDocs.set("tenants/t1/config/main", { nom: "Hotel 1" });

    const res = await requestJson(server!, "POST", "/api/superadmin/modules", "sa-token", {
      tenantId: "t1",
      modules: {
        hebergement: true,
        restaurant: false,
        stock: true,
        fichesTechniques: true,
        analyseEcarts: false,
        rhPlanningPaie: true,
      },
    });

    expect(res.status).toBe(200);
    expect(firestoreDocs.get("tenants/t1/config/main")).toHaveProperty("modules");
    expect(firestoreDocs.get("tenants/t1/publicConfig/main")).not.toHaveProperty("modules");
  });

  it("POST /subscription met à jour par batch et propage subUntil/suspended aux comptes du tenant", async () => {
    firestoreDocs.set("tenants/t1/utilisateurs/u1", {
      authUid: "u1",
      login: "staff@t1.com",
      role: "reception",
    });
    getUserMock.mockResolvedValueOnce({
      uid: "u1",
      customClaims: { tenantId: "t1", role: "reception" },
    });

    const res = await requestJson(
      server!,
      "POST",
      "/api/superadmin/subscription",
      "sa-token",
      {
        tenantId: "t1",
        subscription: {
          status: "active",
          startDate: "2026-06-01",
          endDate: "2026-12-31",
          plan: "premium",
        },
      }
    );

    expect(res.status).toBe(200);
    expect(batchCommitMock).toHaveBeenCalledWith(2);
    expect(setCustomUserClaimsMock).toHaveBeenCalledWith(
      "u1",
      expect.objectContaining({
        tenantId: "t1",
        role: "reception",
        suspended: false,
        subUntil: expect.any(Number),
      })
    );
    expect(revokeRefreshTokensMock).not.toHaveBeenCalled();
  });

  it("POST /suspension lit le statut autoritaire en base (ignore req.body.currentStatus) et révoque les refresh tokens", async () => {
    firestoreDocs.set("tenants/t1/config/main", {
      subscription: {
        status: "active",
        startDate: "2026-06-01",
        endDate: "2026-12-31",
        plan: "premium",
      },
    });
    firestoreDocs.set("tenants/t1/utilisateurs/u1", {
      authUid: "u1",
      login: "u1@t1.com",
      role: "admin",
    });
    getUserMock.mockResolvedValueOnce({
      uid: "u1",
      customClaims: { tenantId: "t1", role: "admin" },
    });

    // Le client tente d'usurper currentStatus="suspended" pour rester actif : ignoré !
    const res = await requestJson(
      server!,
      "POST",
      "/api/superadmin/suspension",
      "sa-token",
      {
        tenantId: "t1",
        currentStatus: "suspended",
      }
    );

    expect(res.status).toBe(200);
    expect(res.body.newStatus).toBe("suspended");
    expect(revokeRefreshTokensMock).toHaveBeenCalledWith("u1");
    expect(setCustomUserClaimsMock).toHaveBeenCalledWith(
      "u1",
      expect.objectContaining({ suspended: true })
    );
  });
});
