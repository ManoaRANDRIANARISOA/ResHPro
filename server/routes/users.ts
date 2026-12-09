import { randomUUID } from "node:crypto";
import { Router, Response } from "express";
import type { UserRecord } from "firebase-admin/auth";
import { z } from "zod";
import { adminAuth, adminDb } from "../firebaseAdmin";
import { AuthenticatedRequest, requireAdmin } from "../middleware/auth";
import {
  computeSubscriptionSubUntilMs,
  type TenantSubscription,
} from "../../shared/tenant";

const router = Router();

export const ALLOWED_ROLES = [
  "admin",
  "direction",
  "dircom",
  "resp_hebergement",
  "reception",
  "resp_resto",
  "chef_salle",
  "serveur",
  "cuisine",
  "bar",
  "comptoir",
  "economat",
  "comptable",
] as const;

const LEGACY_ROLE_INPUTS = [...ALLOWED_ROLES, "staff_resto"] as const;

const roleSchema = z.enum(LEGACY_ROLE_INPUTS).transform((r) =>
  r === "staff_resto" ? ("serveur" as const) : r
);

const tenantIdSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/, "Identifiant locataire invalide");

const docIdSchema = z
  .string()
  .trim()
  .min(1, "Identifiant utilisateur requis")
  .refine((v) => !v.includes("/"), "Identifiant utilisateur invalide");

const statutSchema = z.enum(["Actif", "Inactif", "Suspendu"]);

const optionalPasswordSchema = z.preprocess(
  (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
  z
    .string()
    .trim()
    .min(6, "Le mot de passe doit contenir au moins 6 caractères")
    .optional()
);

const createUserSchema = z.object({
  tenantId: tenantIdSchema,
  nom: z.string().trim().min(1, "Nom complet requis"),
  login: z
    .string()
    .trim()
    .email("Adresse email invalide")
    .transform((v) => v.toLowerCase()),
  password: z
    .string()
    .trim()
    .min(6, "Le mot de passe doit contenir au moins 6 caractères"),
  role: roleSchema,
  statut: statutSchema.optional().default("Actif"),
  canal: z.string().trim().optional(),
});

const updateUserSchema = z.object({
  tenantId: tenantIdSchema,
  nom: z.string().trim().min(1, "Nom invalide").optional(),
  login: z
    .string()
    .trim()
    .email("Adresse email invalide")
    .transform((v) => v.toLowerCase())
    .optional(),
  password: optionalPasswordSchema,
  role: roleSchema.optional(),
  statut: statutSchema.optional(),
  canal: z.string().trim().optional(),
});

function getErrorCode(err: unknown): string | undefined {
  if (typeof err === "object" && err !== null && "code" in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

function hasTenantPermission(req: AuthenticatedRequest, tenantId: string): boolean {
  return req.user?.superAdmin === true || req.user?.tenantId === tenantId;
}

function canMutateTargetClaims(
  req: AuthenticatedRequest,
  targetClaims: Record<string, unknown> | undefined,
  tenantId: string,
  targetDocExists = false
): boolean {
  if (req.user?.superAdmin === true) return true;
  if (targetClaims?.superAdmin === true) {
    return false;
  }
  const claimTenant =
    typeof targetClaims?.tenantId === "string" && targetClaims.tenantId.length > 0
      ? targetClaims.tenantId
      : null;
  if (claimTenant && claimTenant !== tenantId) {
    return false;
  }
  // Lot 5C : si la cible Auth n'a aucun claim tenantId, exiger la présence du profil dans tenants/{tenantId}/utilisateurs
  if (!claimTenant && !targetDocExists) {
    return false;
  }
  return true;
}

async function getUserOrNullByUid(uid: string): Promise<UserRecord | null> {
  try {
    return await adminAuth.getUser(uid);
  } catch (err) {
    if (getErrorCode(err) === "auth/user-not-found") {
      return null;
    }
    throw err;
  }
}

async function getUserOrNullByEmail(email: string): Promise<UserRecord | null> {
  try {
    return await adminAuth.getUserByEmail(email);
  } catch (err) {
    if (getErrorCode(err) === "auth/user-not-found") {
      return null;
    }
    throw err;
  }
}

async function readTenantSubscriptionClaims(
  tenantId: string
): Promise<{ subUntil?: number; suspended?: boolean }> {
  try {
    const docSnap = await adminDb
      .collection(`tenants/${tenantId}/config`)
      .doc("main")
      .get();
    if (!docSnap?.exists) return {};
    const data = docSnap.data() as {
      subscription?: TenantSubscription;
    } | undefined;
    const sub = data?.subscription;
    if (!sub) return {};
    const suspended = sub.status === "suspended";
    const subUntil = computeSubscriptionSubUntilMs(sub);
    return {
      ...(subUntil !== undefined ? { subUntil } : {}),
      suspended,
    };
  } catch {
    return {};
  }
}

// ==========================================
// 1. CRÉATION D'UTILISATEUR (AUTH + FIRESTORE)
// ==========================================
router.post("/", requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: parsed.error.issues[0]?.message || "Paramètres utilisateur invalides",
    });
  }

  const { tenantId, nom, login, password, role, statut, canal } = parsed.data;

  if (!hasTenantPermission(req, tenantId)) {
    return res.status(403).json({
      success: false,
      error: "Accès interdit : locataire non autorisé",
    });
  }

  try {
    let userRecord: UserRecord;
    try {
      userRecord = await adminAuth.createUser({
        email: login,
        password,
        displayName: nom,
        disabled: statut !== "Actif",
      });
    } catch (authErr) {
      if (getErrorCode(authErr) === "auth/email-already-exists") {
        // C01 : Refuser tout détournement ou écrasement de mot de passe d'un compte existant
        return res.status(409).json({
          success: false,
          error: "Un compte avec cet email existe déjà",
        });
      }
      throw authErr;
    }

    const subClaims = await readTenantSubscriptionClaims(tenantId);
    await adminAuth.setCustomUserClaims(userRecord.uid, {
      tenantId,
      role,
      ...subClaims,
    });

    if (statut !== "Actif") {
      await adminAuth.revokeRefreshTokens(userRecord.uid);
    }

    const userProfile = {
      nom,
      login,
      role,
      statut,
      authUid: userRecord.uid,
      ...(canal !== undefined ? { canal } : {}),
      updatedAt: new Date().toISOString(),
    };

    await adminDb
      .collection(`tenants/${tenantId}/utilisateurs`)
      .doc(userRecord.uid)
      .set(userProfile, { merge: true });

    return res.status(201).json({
      success: true,
      user: { id: userRecord.uid, ...userProfile },
    });
  } catch (error: unknown) {
    const requestId = randomUUID();
    console.error(`Erreur création utilisateur [requestId=${requestId}]:`, error);
    return res.status(500).json({
      success: false,
      error: "Erreur interne du serveur",
      requestId,
    });
  }
});

// ==========================================
// 2. MODIFICATION D'UTILISATEUR (AUTH + FIRESTORE)
// ==========================================
router.put("/:id", requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = docIdSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    return res.status(400).json({
      success: false,
      error: idParsed.error.issues[0]?.message || "Identifiant requis",
    });
  }
  const id = idParsed.data;

  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: parsed.error.issues[0]?.message || "Paramètres utilisateur invalides",
    });
  }

  const { tenantId, nom, login, password, role, statut, canal } = parsed.data;

  if (!hasTenantPermission(req, tenantId)) {
    return res.status(403).json({
      success: false,
      error: "Accès interdit : locataire non autorisé",
    });
  }

  try {
    const userDocRef = adminDb
      .collection(`tenants/${tenantId}/utilisateurs`)
      .doc(id);
    const docSnap = await userDocRef.get();
    const docData = docSnap.exists
      ? (docSnap.data() as Record<string, unknown> | undefined)
      : undefined;

    const storedAuthUid =
      typeof docData?.authUid === "string" && docData.authUid.trim()
        ? docData.authUid.trim()
        : null;
    const storedLogin =
      typeof docData?.login === "string" && docData.login.trim()
        ? docData.login.trim().toLowerCase()
        : null;

    let existingAuthUser: UserRecord | null = null;
    if (storedAuthUid) {
      existingAuthUser = await getUserOrNullByUid(storedAuthUid);
    }
    if (!existingAuthUser) {
      existingAuthUser = await getUserOrNullByUid(id);
    }
    if (!existingAuthUser && (storedLogin || login)) {
      existingAuthUser = await getUserOrNullByEmail((storedLogin || login)!);
    }

    let resolvedAuthUid: string | null = existingAuthUser?.uid || null;

    if (existingAuthUser) {
      const existingClaims = (existingAuthUser.customClaims || {}) as Record<
        string,
        unknown
      >;
      if (!canMutateTargetClaims(req, existingClaims, tenantId, docSnap.exists)) {
        return res.status(403).json({
          success: false,
          error: "Accès interdit : compte cible hors périmètre locataire",
        });
      }

      const updateData: {
        displayName?: string;
        email?: string;
        password?: string;
        disabled?: boolean;
      } = {};
      if (nom !== undefined) updateData.displayName = nom;
      if (login !== undefined) updateData.email = login;
      if (password !== undefined) updateData.password = password;
      if (statut !== undefined) updateData.disabled = statut !== "Actif";

      if (Object.keys(updateData).length > 0) {
        await adminAuth.updateUser(existingAuthUser.uid, updateData);
      }

      if (statut === "Inactif" || statut === "Suspendu") {
        await adminAuth.revokeRefreshTokens(existingAuthUser.uid);
      }

      if (role !== undefined || !existingClaims.tenantId) {
        const subClaims = await readTenantSubscriptionClaims(tenantId);
        await adminAuth.setCustomUserClaims(existingAuthUser.uid, {
          ...existingClaims,
          ...subClaims,
          tenantId,
          ...(role !== undefined ? { role } : {}),
        });
      }
    } else if ((login || storedLogin) && password) {
      const effectiveEmail = (login || storedLogin)!;
      const effectiveRoleSource = role ?? docData?.role;
      const effectiveRoleParsed = roleSchema.safeParse(effectiveRoleSource);
      if (!effectiveRoleParsed.success) {
        return res.status(400).json({
          success: false,
          error: "Rôle valide requis pour créer le compte Auth",
        });
      }

      try {
        const created = await adminAuth.createUser({
          email: effectiveEmail,
          password,
          displayName:
            nom || (typeof docData?.nom === "string" ? docData.nom : effectiveEmail),
          disabled: statut !== undefined ? statut !== "Actif" : false,
        });
        resolvedAuthUid = created.uid;

        const subClaims = await readTenantSubscriptionClaims(tenantId);
        await adminAuth.setCustomUserClaims(created.uid, {
          tenantId,
          role: effectiveRoleParsed.data,
          ...subClaims,
        });

        if (statut === "Inactif" || statut === "Suspendu") {
          await adminAuth.revokeRefreshTokens(created.uid);
        }
      } catch (authErr) {
        if (getErrorCode(authErr) === "auth/email-already-exists") {
          return res.status(409).json({
            success: false,
            error: "Un compte Auth avec cet email existe déjà",
          });
        }
        throw authErr;
      }
    }

    const userProfile: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };
    if (nom !== undefined) userProfile.nom = nom;
    if (login !== undefined) userProfile.login = login;
    if (role !== undefined) userProfile.role = role;
    if (statut !== undefined) userProfile.statut = statut;
    if (canal !== undefined) userProfile.canal = canal;
    if (resolvedAuthUid) userProfile.authUid = resolvedAuthUid;

    await userDocRef.set(userProfile, { merge: true });

    return res.json({ success: true, user: { id, ...userProfile } });
  } catch (error: unknown) {
    const requestId = randomUUID();
    console.error(`Erreur modification utilisateur [requestId=${requestId}]:`, error);
    return res.status(500).json({
      success: false,
      error: "Erreur interne du serveur",
      requestId,
    });
  }
});

// ==========================================
// 3. SUPPRESSION D'UTILISATEUR (AUTH + FIRESTORE)
// ==========================================
router.delete(
  "/:id",
  requireAdmin,
  async (req: AuthenticatedRequest, res: Response) => {
    const idParsed = docIdSchema.safeParse(req.params.id);
    const tenantIdRaw =
      (typeof req.query.tenantId === "string" ? req.query.tenantId : undefined) ??
      req.body?.tenantId;
    const tenantParsed = tenantIdSchema.safeParse(tenantIdRaw);

    if (!idParsed.success || !tenantParsed.success) {
      return res.status(400).json({
        success: false,
        error: "Identifiant et locataire requis",
      });
    }

    const id = idParsed.data;
    const tenantId = tenantParsed.data;

    if (!hasTenantPermission(req, tenantId)) {
      return res.status(403).json({
        success: false,
        error: "Accès interdit",
      });
    }

    try {
      const userDocRef = adminDb
        .collection(`tenants/${tenantId}/utilisateurs`)
        .doc(id);
      const docSnap = await userDocRef.get();
      const docData = docSnap.exists
        ? (docSnap.data() as Record<string, unknown> | undefined)
        : undefined;

      const candidateUid =
        typeof docData?.authUid === "string" && docData.authUid.trim()
          ? docData.authUid.trim()
          : id;

      let authUser = await getUserOrNullByUid(candidateUid);
      if (!authUser && typeof docData?.login === "string" && docData.login.trim()) {
        authUser = await getUserOrNullByEmail(docData.login.trim().toLowerCase());
      }

      if (authUser) {
        const claims = (authUser.customClaims || {}) as Record<string, unknown>;
        if (!canMutateTargetClaims(req, claims, tenantId, docSnap.exists)) {
          return res.status(403).json({
            success: false,
            error: "Accès interdit : compte cible hors périmètre locataire",
          });
        }

        try {
          await adminAuth.deleteUser(authUser.uid);
        } catch (authErr) {
          if (getErrorCode(authErr) !== "auth/user-not-found") {
            throw authErr;
          }
        }
      }

      await userDocRef.delete();
      return res.json({ success: true });
    } catch (error: unknown) {
      const requestId = randomUUID();
      console.error(`Erreur suppression utilisateur [requestId=${requestId}]:`, error);
      return res.status(500).json({
        success: false,
        error: "Erreur interne du serveur",
        requestId,
      });
    }
  }
);

export default router;
