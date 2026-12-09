import { randomUUID } from "node:crypto";
import { Router, Response } from "express";
import type { UserRecord } from "firebase-admin/auth";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminAuth, adminDb } from "../firebaseAdmin";
import { AuthenticatedRequest, requireSuperAdmin } from "../middleware/auth";
import {
  computeSubscriptionSubUntilMs,
  type TenantSubscription,
} from "../../shared/tenant";

const router = Router();

const tenantIdSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/, "Identifiant locataire invalide");

const contactCommercialSchema = z.object({
  nom: z.string().trim().optional(),
  telephone: z.string().trim().optional(),
  email: z.string().trim().optional(),
});

const subscriptionSchema = z.object({
  status: z.enum([
    "active",
    "trial",
    "expiring_soon",
    "grace_period",
    "expired",
    "suspended",
  ]),
  startDate: z.string().trim().min(1, "Date de début requise"),
  endDate: z.string().trim().min(1, "Date de fin requise"),
  plan: z.enum(["standard", "premium", "custom"]),
  durationMonths: z.number().int().min(0).optional(),
  graceDays: z.number().int().min(0).max(90).optional(),
  expiredMode: z.enum(["blocked", "readonly"]).optional(),
  contactCommercial: contactCommercialSchema.optional(),
  suspendedReason: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

const modulesSchema = z.object({
  hebergement: z.boolean(),
  restaurant: z.boolean(),
  stock: z.boolean(),
  fichesTechniques: z.boolean(),
  analyseEcarts: z.boolean(),
  iaPredicitions: z.boolean().optional().default(false),
  multiSite: z.boolean().optional().default(false),
  rhPlanningPaie: z.boolean().optional().default(false),
});

const provisionSchema = z.object({
  tenantId: tenantIdSchema,
  nom: z.string().trim().min(1, "Nom d'établissement requis"),
  themePrimary: z.string().trim().min(1).default("#2563eb"),
  themeSecondary: z.string().trim().min(1).default("#10b981"),
  logoUrl: z.string().trim().optional().default(""),
  nif: z.string().trim().optional(),
  stat: z.string().trim().optional(),
  rcs: z.string().trim().optional(),
  adresse: z.string().trim().optional(),
  telephone: z.string().trim().optional(),
  email: z.string().trim().optional(),
  invoicePrefix: z.string().trim().min(1).default("INV"),
  modules: modulesSchema,
  subscription: subscriptionSchema.optional(),
});

const updateSubscriptionBodySchema = z.object({
  tenantId: tenantIdSchema,
  subscription: subscriptionSchema,
});

const updateModulesBodySchema = z.object({
  tenantId: tenantIdSchema,
  modules: modulesSchema,
});

const toggleSuspensionBodySchema = z.object({
  tenantId: tenantIdSchema,
});

function getErrorCode(err: unknown): string | undefined {
  if (typeof err === "object" && err !== null && "code" in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

async function resolveTenantAuthUser(
  tenantId: string,
  docId: string,
  docData: Record<string, unknown> | undefined
): Promise<UserRecord | null> {
  const candidateUid =
    typeof docData?.authUid === "string" && docData.authUid.trim()
      ? docData.authUid.trim()
      : docId;
  try {
    const rec = await adminAuth.getUser(candidateUid);
    const claims = (rec.customClaims || {}) as Record<string, unknown>;
    if (!claims.tenantId || claims.tenantId === tenantId) {
      return rec;
    }
    return null;
  } catch (err) {
    if (getErrorCode(err) !== "auth/user-not-found") {
      throw err;
    }
  }

  if (typeof docData?.login === "string" && docData.login.trim()) {
    try {
      const rec = await adminAuth.getUserByEmail(docData.login.trim().toLowerCase());
      const claims = (rec.customClaims || {}) as Record<string, unknown>;
      if (claims.tenantId === tenantId) {
        return rec;
      }
    } catch (err) {
      if (getErrorCode(err) !== "auth/user-not-found") {
        throw err;
      }
    }
  }

  return null;
}

async function syncTenantUsersSubscriptionClaims(
  tenantId: string,
  sub?: Partial<TenantSubscription>
): Promise<number> {
  const usersSnap = await adminDb
    .collection(`tenants/${tenantId}/utilisateurs`)
    .get();
  if (!usersSnap || usersSnap.empty) return 0;

  const suspended = sub?.status === "suspended";
  const subUntil = sub?.endDate
    ? computeSubscriptionSubUntilMs(sub as TenantSubscription)
    : undefined;

  let updatedCount = 0;
  for (const userDoc of usersSnap.docs) {
    const authUser = await resolveTenantAuthUser(
      tenantId,
      userDoc.id,
      userDoc.data() as Record<string, unknown> | undefined
    );
    if (!authUser) continue;

    const currentClaims = (authUser.customClaims || {}) as Record<string, unknown>;
    const nextClaims: Record<string, unknown> = {
      ...currentClaims,
      tenantId,
      suspended,
    };
    if (subUntil !== undefined) {
      nextClaims.subUntil = subUntil;
    }

    await adminAuth.setCustomUserClaims(authUser.uid, nextClaims);
    if (suspended) {
      await adminAuth.revokeRefreshTokens(authUser.uid);
    }
    updatedCount++;
  }
  return updatedCount;
}

// 0. Provisionner un nouvel établissement (atomique & sans modules dans publicConfig)
router.post(
  "/provision",
  requireSuperAdmin,
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = provisionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: parsed.error.issues[0]?.message || "Paramètres de provisionnement invalides",
      });
    }

    const {
      tenantId,
      nom,
      themePrimary,
      themeSecondary,
      logoUrl,
      nif,
      stat,
      rcs,
      adresse,
      telephone,
      email,
      invoicePrefix,
      modules,
      subscription,
    } = parsed.data;

    try {
      const rootRef = adminDb.collection("tenants").doc(tenantId);
      const publicRef = adminDb
        .collection(`tenants/${tenantId}/publicConfig`)
        .doc("main");
      const configRef = adminDb
        .collection(`tenants/${tenantId}/config`)
        .doc("main");
      const defaultAdminRef = adminDb
        .collection(`tenants/${tenantId}/utilisateurs`)
        .doc("admin");

      const cleanNif = nif?.trim() ? nif.trim() : "À fournir par le client";
      const cleanStat = stat?.trim() ? stat.trim() : "À fournir par le client";
      const theme = {
        primary: themePrimary,
        secondary: themeSecondary,
        gradient: `linear-gradient(135deg, ${themePrimary} 0%, ${themeSecondary} 100%)`,
      };

      const publicConfig = stripUndefined({
        nom,
        logoUrl,
        nif: cleanNif,
        stat: cleanStat,
        rcs: rcs?.trim() || undefined,
        adresse: adresse?.trim() || undefined,
        telephone: telephone?.trim() || undefined,
        email: email?.trim() || undefined,
        subscription: subscription ? stripUndefined({ ...subscription }) : undefined,
        theme,
      });

      const config = stripUndefined({
        nom,
        logoUrl,
        nif: cleanNif,
        stat: cleanStat,
        rcs: rcs?.trim() || undefined,
        adresse: adresse?.trim() || undefined,
        telephone: telephone?.trim() || undefined,
        email: email?.trim() || undefined,
        subscription: subscription ? stripUndefined({ ...subscription }) : undefined,
        policies: {
          dircomScope: "all" as const,
          billingMode: "per_stay" as const,
        },
        modules: {
          ...modules,
          fichesTechniques: true,
          analyseEcarts: true,
          iaPredicitions: false,
          multiSite: false,
        },
        invoicePrefix,
        breakfastPrice: 15000,
        eventRatePerPerson: 15000,
        hebergementTypes: ["standard", "suite", "familiale", "dortoir", "bungalow"],
        menuCategories: [
          { id: "entrees", label: "Entrées", icon: "RamenDiningIcon" },
          { id: "plats", label: "Plats", icon: "RestaurantIcon" },
          { id: "desserts", label: "Desserts", icon: "CakeIcon" },
          { id: "boissons", label: "Boissons", icon: "LocalCafeIcon" },
          { id: "tapas", label: "Tapas / Snacks", icon: "RestaurantIcon" },
        ],
        theme,
      });

      const alreadyExists = await adminDb.runTransaction(async (tx) => {
        const [rootSnap, configSnap] = await Promise.all([
          tx.get(rootRef),
          tx.get(configRef),
        ]);
        if (rootSnap.exists || configSnap.exists) {
          return true;
        }
        const nowIso = new Date().toISOString();
        tx.set(rootRef, { createdAt: nowIso, nom });
        tx.set(publicRef, publicConfig);
        tx.set(configRef, config);
        tx.set(defaultAdminRef, {
          nom: `Admin ${nom}`,
          email: `admin@${tenantId}.com`,
          login: `admin@${tenantId}.com`,
          role: "admin",
          statut: "Actif",
          createdAt: nowIso,
        });
        return false;
      });

      if (alreadyExists) {
        return res.status(409).json({
          success: false,
          error: "Cet identifiant locataire existe déjà",
        });
      }

      return res.status(201).json({ success: true, tenantId });
    } catch (error: unknown) {
      const requestId = randomUUID();
      console.error(`Erreur provisionnement tenant [requestId=${requestId}]:`, error);
      return res.status(500).json({
        success: false,
        error: "Erreur interne du serveur",
        requestId,
      });
    }
  }
);

// 1. Renouveler ou modifier la souscription (atomique + propagation Custom Claims)
router.post(
  "/subscription",
  requireSuperAdmin,
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = updateSubscriptionBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: parsed.error.issues[0]?.message || "Paramètres d'abonnement invalides",
      });
    }

    const { tenantId, subscription } = parsed.data;

    try {
      const cleanSub: Record<string, unknown> = stripUndefined({ ...subscription });
      if (!subscription.suspendedReason) {
        cleanSub.suspendedReason = FieldValue.delete();
      }

      const publicRef = adminDb
        .collection(`tenants/${tenantId}/publicConfig`)
        .doc("main");
      const configRef = adminDb
        .collection(`tenants/${tenantId}/config`)
        .doc("main");

      const batch = adminDb.batch();
      batch.set(publicRef, { subscription: cleanSub }, { merge: true });
      batch.set(configRef, { subscription: cleanSub }, { merge: true });
      await batch.commit();

      const updatedUsers = await syncTenantUsersSubscriptionClaims(
        tenantId,
        subscription
      );

      return res.json({ success: true, tenantId, updatedUsers });
    } catch (error: unknown) {
      const requestId = randomUUID();
      console.error(`Erreur superadmin subscription [requestId=${requestId}]:`, error);
      return res.status(500).json({
        success: false,
        error: "Erreur interne du serveur",
        requestId,
      });
    }
  }
);

// 2. Modifier les modules actifs (config/main UNIQUEMENT, jamais dupliqué dans publicConfig/main — M01)
router.post(
  "/modules",
  requireSuperAdmin,
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = updateModulesBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: parsed.error.issues[0]?.message || "Paramètres modules invalides",
      });
    }

    const { tenantId, modules } = parsed.data;

    try {
      await adminDb
        .collection(`tenants/${tenantId}/config`)
        .doc("main")
        .set({ modules }, { merge: true });

      return res.json({ success: true, tenantId });
    } catch (error: unknown) {
      const requestId = randomUUID();
      console.error(`Erreur superadmin modules [requestId=${requestId}]:`, error);
      return res.status(500).json({
        success: false,
        error: "Erreur interne du serveur",
        requestId,
      });
    }
  }
);

// 3. Suspendre ou réactiver un locataire (lecture autoritaire en base via transaction — jamais confiance au body)
router.post(
  "/suspension",
  requireSuperAdmin,
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = toggleSuspensionBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: parsed.error.issues[0]?.message || "Identifiant locataire invalide",
      });
    }

    const { tenantId } = parsed.data;

    try {
      const publicRef = adminDb
        .collection(`tenants/${tenantId}/publicConfig`)
        .doc("main");
      const configRef = adminDb
        .collection(`tenants/${tenantId}/config`)
        .doc("main");

      const result = await adminDb.runTransaction(async (tx) => {
        const [configSnap, publicSnap] = await Promise.all([
          tx.get(configRef),
          tx.get(publicRef),
        ]);

        if (!configSnap.exists && !publicSnap.exists) {
          return { notFound: true as const };
        }

        const configData = (configSnap.data() || {}) as {
          subscription?: TenantSubscription;
        };
        const publicData = (publicSnap.data() || {}) as {
          subscription?: TenantSubscription;
        };
        const currentSub = configData.subscription || publicData.subscription;
        const isCurrentlySuspended = currentSub?.status === "suspended";
        const newStatus: "active" | "suspended" = isCurrentlySuspended
          ? "active"
          : "suspended";

        const subUpdate: Record<string, unknown> = {
          status: newStatus,
          suspendedReason: isCurrentlySuspended
            ? FieldValue.delete()
            : "Suspension manuelle par le Super-Admin",
        };

        tx.set(publicRef, { subscription: subUpdate }, { merge: true });
        tx.set(configRef, { subscription: subUpdate }, { merge: true });

        return {
          notFound: false as const,
          newStatus,
          nextSub: {
            ...(currentSub || {}),
            status: newStatus,
          } as Partial<TenantSubscription>,
        };
      });

      if (result.notFound) {
        return res.status(404).json({
          success: false,
          error: "Locataire introuvable",
        });
      }

      const updatedUsers = await syncTenantUsersSubscriptionClaims(
        tenantId,
        result.nextSub
      );

      return res.json({
        success: true,
        newStatus: result.newStatus,
        updatedUsers,
      });
    } catch (error: unknown) {
      const requestId = randomUUID();
      console.error(`Erreur superadmin suspension [requestId=${requestId}]:`, error);
      return res.status(500).json({
        success: false,
        error: "Erreur interne du serveur",
        requestId,
      });
    }
  }
);

export default router;
