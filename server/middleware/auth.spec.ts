import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextFunction, Response } from "express";

const { verifyIdTokenMock } = vi.hoisted(() => ({
  verifyIdTokenMock: vi.fn(),
}));

vi.mock("../firebaseAdmin", () => ({
  adminAuth: {
    verifyIdToken: verifyIdTokenMock,
  },
}));

import {
  AuthenticatedRequest,
  requireAdmin,
  requireAuth,
  requireSuperAdmin,
} from "./auth";

function createMockReq(authorization?: string): AuthenticatedRequest {
  return {
    headers: authorization ? { authorization } : {},
  } as AuthenticatedRequest;
}

function createMockRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((payload: unknown) => {
      res.body = payload;
      return res;
    }),
  };
  return res as unknown as Response & { statusCode: number; body: unknown };
}

describe("server/middleware/auth", () => {
  beforeEach(() => {
    verifyIdTokenMock.mockReset();
  });

  it("rejette une requête sans header Authorization Bearer avec 401", async () => {
    const req = createMockReq();
    const res = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    await requireAuth(req, res, next);

    expect(res.statusCode).toBe(401);
    expect(verifyIdTokenMock).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it("vérifie le token avec checkRevoked=true et rejette un token révoqué avec 401", async () => {
    verifyIdTokenMock.mockRejectedValueOnce({ code: "auth/id-token-revoked" });
    const req = createMockReq("Bearer revoked-jwt");
    const res = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    await requireAuth(req, res, next);

    expect(verifyIdTokenMock).toHaveBeenCalledWith("revoked-jwt", true);
    expect(res.statusCode).toBe(401);
    expect(res.body).toMatchObject({
      success: false,
      code: "auth/id-token-revoked",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("rejette un token expiré avec 401", async () => {
    verifyIdTokenMock.mockRejectedValueOnce({ code: "auth/id-token-expired" });
    const req = createMockReq("Bearer expired-jwt");
    const res = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    await requireAuth(req, res, next);

    expect(verifyIdTokenMock).toHaveBeenCalledWith("expired-jwt", true);
    expect(res.statusCode).toBe(401);
    expect(res.body).toMatchObject({
      success: false,
      code: "auth/id-token-expired",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("requireAdmin bloque un rôle non-admin avec 403 et autorise admin/superAdmin", async () => {
    verifyIdTokenMock.mockResolvedValueOnce({
      uid: "u1",
      role: "reception",
      tenantId: "t1",
    });
    const reqDenied = createMockReq("Bearer valid-reception");
    const resDenied = createMockRes();
    const nextDenied = vi.fn() as unknown as NextFunction;

    await requireAdmin(reqDenied, resDenied, nextDenied);
    expect(resDenied.statusCode).toBe(403);
    expect(nextDenied).not.toHaveBeenCalled();

    verifyIdTokenMock.mockResolvedValueOnce({
      uid: "u2",
      role: "admin",
      tenantId: "t1",
    });
    const reqAllowed = createMockReq("Bearer valid-admin");
    const resAllowed = createMockRes();
    const nextAllowed = vi.fn() as unknown as NextFunction;

    await requireAdmin(reqAllowed, resAllowed, nextAllowed);
    expect(nextAllowed).toHaveBeenCalledTimes(1);
    expect(reqAllowed.user?.uid).toBe("u2");
  });

  it("requireSuperAdmin rejette email resipro.admin sans claim superAdmin et rejette role=admin seul (C02)", async () => {
    verifyIdTokenMock.mockResolvedValueOnce({
      uid: "evil",
      email: "attacker@resipro.admin.example.com",
      role: "reception",
    });
    const reqSpoofEmail = createMockReq("Bearer spoof-email");
    const resSpoofEmail = createMockRes();
    const nextSpoofEmail = vi.fn() as unknown as NextFunction;

    await requireSuperAdmin(reqSpoofEmail, resSpoofEmail, nextSpoofEmail);
    expect(resSpoofEmail.statusCode).toBe(403);
    expect(nextSpoofEmail).not.toHaveBeenCalled();

    verifyIdTokenMock.mockResolvedValueOnce({
      uid: "tenant-admin",
      email: "admin@oka.mg",
      role: "admin",
      tenantId: "oka-lodge",
    });
    const reqTenantAdmin = createMockReq("Bearer tenant-admin");
    const resTenantAdmin = createMockRes();
    const nextTenantAdmin = vi.fn() as unknown as NextFunction;

    await requireSuperAdmin(reqTenantAdmin, resTenantAdmin, nextTenantAdmin);
    expect(resTenantAdmin.statusCode).toBe(403);
    expect(nextTenantAdmin).not.toHaveBeenCalled();

    verifyIdTokenMock.mockResolvedValueOnce({
      uid: "sa-1",
      email: "owner@reshpro.mg",
      superAdmin: true,
    });
    const reqSuper = createMockReq("Bearer real-sa");
    const resSuper = createMockRes();
    const nextSuper = vi.fn() as unknown as NextFunction;

    await requireSuperAdmin(reqSuper, resSuper, nextSuper);
    expect(nextSuper).toHaveBeenCalledTimes(1);
  });
});
