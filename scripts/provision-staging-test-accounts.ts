import path from "node:path";
import { pathToFileURL } from "node:url";
import { initializeApp, cert, getApps, deleteApp, type App } from "firebase-admin/app";
import { getAuth, type UserRecord } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { computeSubscriptionSubUntilMs, type TenantSubscription } from "../shared/tenant";
import { validateScriptGuard, resolveProvisionPassword } from "./_guard";

const DEFAULT_STAGING_SA = "C:\\backups\\service-account-staging.json";

interface TestAccountSpec {
  email: string;
  tenantId: string;
  role: string;
  displayName: string;
  superAdmin?: boolean;
}

const STAGING_TEST_ACCOUNTS: TestAccountSpec[] = [
  {
    email: "superadmin@reshpro.test",
    tenantId: "okalodge",
    role: "admin",
    displayName: "Super Admin Staging",
    superAdmin: true,
  },
  {
    email: "admin@okalodge.test",
    tenantId: "okalodge",
    role: "admin",
    displayName: "Admin Oka Lodge (Staging)",
  },
  {
    email: "hebergement@okalodge.test",
    tenantId: "okalodge",
    role: "resp_hebergement",
    displayName: "Resp. Hébergement Oka Lodge (Staging)",
  },
  {
    email: "serveur@okalodge.test",
    tenantId: "okalodge",
    role: "serveur",
    displayName: "Serveur Oka Lodge (Staging)",
  },
  {
    email: "comptable@okalodge.test",
    tenantId: "okalodge",
    role: "comptable",
    displayName: "Comptable Oka Lodge (Staging)",
  },
  {
    email: "admin@demo.test",
    tenantId: "demo",
    role: "admin",
    displayName: "Admin Demo (Staging)",
  },
];

async function runCli() {
  const guard = validateScriptGuard({
    argv: process.argv.slice(2),
    serviceAccountPath: DEFAULT_STAGING_SA,
    allowedProjects: ["reshpro-staging"],
    requireCredentialMatch: true,
    scriptName: "provision-staging-test-accounts",
  });

  if (!guard.isEmulator && guard.projectId !== "reshpro-staging") {
    throw new Error(`ABORT: Projet '${guard.projectId}' interdit.`);
  }
  if (!guard.isEmulator && guard.serviceAccount?.project_id !== "reshpro-staging") {
    throw new Error("ABORT: Credential non staging refusé.");
  }

  const password = resolveProvisionPassword("SEED_DEFAULT_PASSWORD");
  const appName = `provision-staging-auth-${Date.now()}`;
  let app: App | undefined;

  try {
    const existing = getApps().find((a) => a.name === appName);
    app =
      existing ??
      (guard.isEmulator
        ? initializeApp({ projectId: guard.projectId }, appName)
        : initializeApp({ credential: cert(guard.serviceAccount as any) }, appName));

    const auth = getAuth(app);
    const db = getFirestore(app);
    const subCache = new Map<string, { subUntil?: number; suspended: boolean }>();

    const getSubClaims = async (tenantId: string) => {
      const cached = subCache.get(tenantId);
      if (cached) return cached;
      const cfgSnap = await db.doc(`tenants/${tenantId}/config/main`).get();
      const sub = (cfgSnap.data()?.subscription ?? undefined) as TenantSubscription | undefined;
      const subUntil = computeSubscriptionSubUntilMs(sub);
      const suspended = sub?.status === "suspended";
      const result = { ...(subUntil !== undefined ? { subUntil } : {}), suspended };
      subCache.set(tenantId, result);
      return result;
    };

    const summary: Array<{
      email: string;
      tenantId: string;
      role: string;
      superAdmin: boolean;
      uid: string;
      action: "created" | "updated";
    }> = [];

    for (const spec of STAGING_TEST_ACCOUNTS) {
      let userRecord: UserRecord;
      let action: "created" | "updated";
      try {
        const existingUser = await auth.getUserByEmail(spec.email);
        userRecord = await auth.updateUser(existingUser.uid, {
          password,
          displayName: spec.displayName,
          disabled: false,
        });
        action = "updated";
      } catch (err: any) {
        if (err?.code !== "auth/user-not-found") {
          throw err;
        }
        userRecord = await auth.createUser({
          email: spec.email,
          password,
          displayName: spec.displayName,
          disabled: false,
        });
        action = "created";
      }

      const subClaims = await getSubClaims(spec.tenantId);
      if (spec.superAdmin) {
        await auth.setCustomUserClaims(userRecord.uid, {
          superAdmin: true,
          tenantId: spec.tenantId,
          role: spec.role,
          ...subClaims,
        });
      } else {
        await auth.setCustomUserClaims(userRecord.uid, {
          tenantId: spec.tenantId,
          role: spec.role,
          ...subClaims,
        });
      }

      await db.doc(`tenants/${spec.tenantId}/utilisateurs/${userRecord.uid}`).set(
        {
          nom: spec.displayName,
          login: spec.email,
          role: spec.role,
          statut: "Actif",
          authUid: userRecord.uid,
          ...(spec.superAdmin ? { superAdmin: true } : {}),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      summary.push({
        email: spec.email,
        tenantId: spec.tenantId,
        role: spec.role,
        superAdmin: Boolean(spec.superAdmin),
        uid: userRecord.uid,
        action,
      });
    }

    console.log(
      JSON.stringify(
        {
          projectId: guard.projectId,
          provisioned: summary.length,
          accounts: summary,
        },
        null,
        2
      )
    );
  } finally {
    if (app) {
      await deleteApp(app).catch(() => {});
    }
  }
}

const isMain =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  runCli().catch((err) => {
    console.error("❌ Échec provision-staging-test-accounts :", err?.message || err);
    process.exit(1);
  });
}
