import { Request, Response, NextFunction } from "express";
import type { DecodedIdToken } from "firebase-admin/auth";
import { adminAuth } from "../firebaseAdmin";

export interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
}

function getTokenErrorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

async function authenticateBearerToken(
  req: AuthenticatedRequest,
  res: Response
): Promise<DecodedIdToken | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({
      success: false,
      error: "Unauthorized: Missing or invalid token",
    });
    return null;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    res.status(401).json({
      success: false,
      error: "Unauthorized: Missing or invalid token",
    });
    return null;
  }

  try {
    // ADR-002: checkRevoked = true pour rejeter immédiatement les sessions suspendues ou supprimées
    const decodedToken = await adminAuth.verifyIdToken(token, true);
    req.user = decodedToken;
    return decodedToken;
  } catch (error) {
    const code = getTokenErrorCode(error);
    if (code === "auth/id-token-revoked") {
      res.status(401).json({
        success: false,
        error: "Session révoquée, veuillez vous reconnecter",
        code,
      });
      return null;
    }
    if (code === "auth/id-token-expired") {
      res.status(401).json({
        success: false,
        error: "Session expirée, veuillez vous reconnecter",
        code,
      });
      return null;
    }
    res.status(401).json({
      success: false,
      error: "Unauthorized: Token verification failed",
      ...(code ? { code } : {}),
    });
    return null;
  }
}

export const requireAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const user = await authenticateBearerToken(req, res);
  if (!user) return;
  next();
};

export const requireAdmin = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const user = await authenticateBearerToken(req, res);
  if (!user) return;

  if (user.superAdmin === true || user.role === "admin") {
    next();
    return;
  }

  res.status(403).json({
    success: false,
    error: "Forbidden: Admin privileges required",
  });
};

export const requireSuperAdmin = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const user = await authenticateBearerToken(req, res);
  if (!user) return;

  if (user.superAdmin === true) {
    next();
    return;
  }

  res.status(403).json({
    success: false,
    error: "Forbidden: Super-Admin privileges required",
  });
};
