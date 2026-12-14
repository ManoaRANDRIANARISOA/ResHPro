import http from "node:http";
import os from "node:os";
import { describe, it, expect, afterEach, vi } from "vitest";
import serverless from "serverless-http";
import { createServer } from "./index";

function requestApp(
  server: http.Server,
  method: string,
  reqPath: string,
  body?: unknown
): Promise<{ status: number; body: any; text: string }> {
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
        headers: payload
          ? {
              "Content-Type": "application/json",
              "Content-Length": Buffer.byteLength(payload),
            }
          : undefined,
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
          resolve({ status: res.statusCode || 0, body: parsed, text });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe("Lot 0 — Express Server Isolation (M18 & firebaseAdmin lazy)", () => {
  let server: http.Server | null = null;

  afterEach(async () => {
    vi.restoreAllMocks();
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
  });

  it("ne monte plus /api/update-mock et répond 200 sur /api/ping même sans service-account.json", async () => {
    const prevKey = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
    const prevFsEmu = process.env.FIRESTORE_EMULATOR_HOST;
    const prevAuthEmu = process.env.FIREBASE_AUTH_EMULATOR_HOST;
    delete process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
    delete process.env.FIRESTORE_EMULATOR_HOST;
    delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
    vi.spyOn(process, "cwd").mockReturnValue(os.tmpdir());

    try {
      const app = createServer();
      server = await new Promise<http.Server>((resolve) => {
        const s = app.listen(0, "127.0.0.1", () => resolve(s));
      });

      const pingRes = await requestApp(server, "GET", "/api/ping");
      expect(pingRes.status).toBe(200);
      expect(pingRes.body).toHaveProperty("message");

      const mockRes = await requestApp(server, "POST", "/api/update-mock", {
        collection: "clients",
        data: [],
      });
      expect(mockRes.status).toBe(404);
    } finally {
      if (prevKey !== undefined) process.env.FIREBASE_SERVICE_ACCOUNT_KEY = prevKey;
      if (prevFsEmu !== undefined) process.env.FIRESTORE_EMULATOR_HOST = prevFsEmu;
      if (prevAuthEmu !== undefined) process.env.FIREBASE_AUTH_EMULATOR_HOST = prevAuthEmu;
    }
  });

  it("M19 : apiErrorHandler renvoie un 500 JSON propre avec requestId sans fuite de stack trace ni message interne", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const app = createServer({
      configureRoutes: (expressApp) => {
        expressApp.get("/api/__test-boom", () => {
          throw new Error("SECRET_DB_PASSWORD=supersecret_token");
        });
      },
    });
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });

    const errRes = await requestApp(server, "GET", "/api/__test-boom");
    expect(errRes.status).toBe(500);
    expect(errRes.body.success).toBe(false);
    expect(errRes.body.error).toBe("Erreur interne du serveur");
    expect(typeof errRes.body.requestId).toBe("string");
    expect(errRes.body.requestId.length).toBeGreaterThan(0);
    expect(errRes.text).not.toContain("SECRET_DB_PASSWORD");
    expect(errRes.text).not.toContain("supersecret_token");
    expect(errRes.text).not.toContain("index.spec.ts");
    expect(consoleSpy).toHaveBeenCalled();
  });

  it("décode proprement les corps JSON via serverless-http (Netlify Functions) et rejette le JSON invalide en 400", async () => {
    const app = createServer({
      configureRoutes: (expressApp) => {
        expressApp.post("/api/__test-echo", (req, res) => {
          res.json({ received: req.body });
        });
      },
    });
    const handler = serverless(app);

    const okResp = (await handler(
      {
        httpMethod: "POST",
        path: "/api/__test-echo",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenantId: "demo", flag: true }),
        isBase64Encoded: false,
      } as any,
      {} as any
    )) as { statusCode: number; body: string };

    expect(okResp.statusCode).toBe(200);
    expect(JSON.parse(okResp.body)).toEqual({
      received: { tenantId: "demo", flag: true },
    });

    const badResp = (await handler(
      {
        httpMethod: "POST",
        path: "/api/__test-echo",
        headers: { "content-type": "application/json" },
        body: "{bad-json",
        isBase64Encoded: false,
      } as any,
      {} as any
    )) as { statusCode: number; body: string };

    expect(badResp.statusCode).toBe(400);
    expect(JSON.parse(badResp.body).success).toBe(false);
  });
});
