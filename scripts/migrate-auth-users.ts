/**
 * Migration sécurisée des comptes Firebase Auth (UIDs, emails, états disabled, Custom Claims et mots de passe SCRYPT).
 *
 * Format attendu pour --hash-config (Firebase Console -> Authentication -> Users -> menu "..." -> Password hash parameters) :
 * {
 *   "signerKey": "<base64_signer_key>",
 *   "saltSeparator": "<base64_salt_separator>",
 *   "rounds": 8,
 *   "memCost": 14
 * }
 * (Alias acceptés : base64_signer_key, base64_salt_separator, mem_cost / memoryCost)
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { initializeApp, cert, getApps, deleteApp, type App } from "firebase-admin/app";
import { getAuth, type UserImportOptions, type UserImportRecord } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { computeSubscriptionSubUntilMs, type TenantSubscription } from "../shared/tenant";
import { parseCliArgs, ScriptGuardError, validateScriptGuard } from "./_guard";
import { normalizeLegacyRole } from "./migrate-to-v2-norms";

const DEFAULT_STAGING_SA = "C:\\backups\\service-account-staging.json";
const DEFAULT_EXPORT_OUTPUT = "C:\\backups\\resi-pro-auth-export.json";
const DEFAULT_HASH_CONFIG = "C:\\backups\\resi-pro-hash-config.json";

export interface ScryptHashConfig {
  signerKey: string;
  saltSeparator: string;
  rounds: number;
  memCost: number;
}

export interface RawExportedAuthUser {
  localId?: string;
  uid?: string;
  email?: string;
  emailVerified?: boolean;
  displayName?: string;
  phoneNumber?: string;
  photoUrl?: string;
  photoURL?: string;
  disabled?: boolean;
  passwordHash?: string;
  salt?: string;
  passwordSalt?: string;
  customAttributes?: string;
  customClaims?: Record<string, unknown>;
  createdAt?: string;
  lastSignedInAt?: string;
}

function isValidBase64(val: string): boolean {
  if (val === "") return true;
  return /^[A-Za-z0-9+/]+={0,2}$/.test(val.replace(/\s+/g, ""));
}

export function parseScryptHashConfig(raw: unknown): ScryptHashConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ScriptGuardError("Le fichier --hash-config doit contenir un objet JSON valide.", "INVALID_HASH_CONFIG");
  }

  const obj = raw as Record<string, unknown>;
  const signerKeyRaw = obj.signerKey ?? obj.base64_signer_key;
  const saltSepRaw = obj.saltSeparator ?? obj.base64_salt_separator ?? "";
  const roundsRaw = obj.rounds;
  const memCostRaw = obj.memCost ?? obj.memoryCost ?? obj.mem_cost;

  if (typeof signerKeyRaw !== "string" || !signerKeyRaw.trim() || !isValidBase64(signerKeyRaw.trim())) {
    throw new ScriptGuardError("Paramètre SCRYPT manquant ou invalide : signerKey.", "INVALID_HASH_CONFIG");
  }
  if (typeof saltSepRaw !== "string" || !isValidBase64(saltSepRaw.trim())) {
    throw new ScriptGuardError("Paramètre SCRYPT invalide : saltSeparator.", "INVALID_HASH_CONFIG");
  }

  const rounds = Number(roundsRaw);
  const memCost = Number(memCostRaw);
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 32) {
    throw new ScriptGuardError("Paramètre SCRYPT invalide : rounds doit être un entier positif.", "INVALID_HASH_CONFIG");
  }
  if (!Number.isInteger(memCost) || memCost < 1 || memCost > 32) {
    throw new ScriptGuardError("Paramètre SCRYPT invalide : memCost doit être un entier positif.", "INVALID_HASH_CONFIG");
  }

  return {
    signerKey: signerKeyRaw.trim(),
    saltSeparator: saltSepRaw.trim(),
    rounds,
    memCost,
  };
}

export function buildUserImportOptions(cfg: ScryptHashConfig): UserImportOptions {
  return {
    hash: {
      algorithm: "SCRYPT",
      key: Buffer.from(cfg.signerKey, "base64"),
      saltSeparator: Buffer.from(cfg.saltSeparator, "base64"),
      rounds: cfg.rounds,
      memoryCost: cfg.memCost,
    },
  };
}

export function parseAuthExportUsers(rawJson: unknown): RawExportedAuthUser[] {
  if (Array.isArray(rawJson)) {
    return rawJson.filter((u): u is RawExportedAuthUser => Boolean(u && typeof u === "object"));
  }
  if (rawJson && typeof rawJson === "object" && Array.isArray((rawJson as any).users)) {
    return (rawJson as any).users.filter(
      (u: unknown): u is RawExportedAuthUser => Boolean(u && typeof u === "object")
    );
  }
  throw new ScriptGuardError("Format d'export Auth invalide (tableau ou { users: [...] } attendu).", "INVALID_EXPORT");
}

export function toUserImportRecord(u: RawExportedAuthUser): UserImportRecord | null {
  const uid = String(u.localId || u.uid || "").trim();
  if (!uid) return null;

  let parsedClaims: Record<string, unknown> | undefined = u.customClaims;
  if (!parsedClaims && typeof u.customAttributes === "string" && u.customAttributes.trim()) {
    try {
      const parsed = JSON.parse(u.customAttributes);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        parsedClaims = parsed as Record<string, unknown>;
      }
    } catch {
      parsedClaims = undefined;
    }
  }

  const record: UserImportRecord = {
    uid,
    ...(typeof u.email === "string" && u.email.trim() ? { email: u.email.trim().toLowerCase() } : {}),
    ...(typeof u.emailVerified === "boolean" ? { emailVerified: u.emailVerified } : {}),
    ...(typeof u.displayName === "string" && u.displayName ? { displayName: u.displayName } : {}),
    ...(typeof u.phoneNumber === "string" && u.phoneNumber ? { phoneNumber: u.phoneNumber } : {}),
    ...(typeof (u.photoUrl || u.photoURL) === "string" && (u.photoUrl || u.photoURL)
      ? { photoURL: String(u.photoUrl || u.photoURL) }
      : {}),
    ...(typeof u.disabled === "boolean" ? { disabled: u.disabled } : {}),
    ...(parsedClaims ? { customClaims: parsedClaims } : {}),
  };

  if (typeof u.passwordHash === "string" && u.passwordHash.trim()) {
    record.passwordHash = Buffer.from(u.passwordHash.trim(), "base64");
    const saltRaw = u.salt ?? u.passwordSalt ?? "";
    if (typeof saltRaw === "string" && saltRaw.trim()) {
      record.passwordSalt = Buffer.from(saltRaw.trim(), "base64");
    }
  }

  return record;
}

export function validateAuthMigrationGuard(
  argv: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd()
) {
  const parsed = parseCliArgs(argv);
  const exportOnly = parsed.extras["export-only"] === true;
  const importTarget = parsed.extras["import-target"] === true;

  if (exportOnly === importTarget) {
    throw new ScriptGuardError(
      "Spécifiez exactement un mode : --export-only OU --import-target.",
      "INVALID_MODE"
    );
  }

  if (exportOnly) {
    const sourceProject = parsed.project || "resi-pro";
    const outputPath = path.resolve(
      typeof parsed.extras.output === "string" && parsed.extras.output.trim()
        ? parsed.extras.output.trim()
        : DEFAULT_EXPORT_OUTPUT
    );
    return {
      mode: "export-only" as const,
      isDryRun: false,
      projectId: sourceProject,
      outputPath,
      allowProdExplicit: true,
    };
  }

  const isDryRun = !parsed.confirm;
  const effectiveArgv = isDryRun ? [...argv, "--confirm"] : argv;
  const defaultSaPath =
    parsed.project === "reshpro-staging" ? DEFAULT_STAGING_SA : "service-account.json";
  const serviceAccountPath =
    typeof parsed.extras["service-account"] === "string" && parsed.extras["service-account"].trim()
      ? parsed.extras["service-account"].trim()
      : defaultSaPath;

  const guard = validateScriptGuard({
    argv: effectiveArgv,
    env,
    cwd,
    serviceAccountPath,
    requireCredentialMatch: true,
    scriptName: "migrate-auth-users",
  });

  const inputPath = path.resolve(
    typeof parsed.extras.input === "string" && parsed.extras.input.trim()
      ? parsed.extras.input.trim()
      : DEFAULT_EXPORT_OUTPUT
  );
  const hashConfigPath = path.resolve(
    typeof parsed.extras["hash-config"] === "string" && parsed.extras["hash-config"].trim()
      ? parsed.extras["hash-config"].trim()
      : DEFAULT_HASH_CONFIG
  );

  const tenantsRaw =
    typeof parsed.extras.tenants === "string" && parsed.extras.tenants.trim()
      ? parsed.extras.tenants.trim()
      : typeof parsed.extras.tenant === "string" && parsed.extras.tenant.trim()
        ? parsed.extras.tenant.trim()
        : "okalodge";
  const tenants = tenantsRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    ...guard,
    mode: "import-target" as const,
    isDryRun,
    inputPath,
    hashConfigPath,
    tenants,
    syncClaims: parsed.extras["sync-claims"] !== false,
  };
}

async function runExportOnly(projectId: string, outputPath: string) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
  const res = spawnSync(
    npxCmd,
    ["--yes", "firebase-tools", "auth:export", outputPath, "--format=JSON", "--project", projectId],
    {
      shell: process.platform === "win32",
      encoding: "utf8",
    }
  );

  if (res.status !== 0) {
    throw new Error(
      `firebase-tools auth:export a échoué (exit=${res.status}). ${res.stderr ? "Vérifiez `firebase login`." : ""}`
    );
  }

  const users = parseAuthExportUsers(JSON.parse(fs.readFileSync(outputPath, "utf8")));
  console.log(
    JSON.stringify(
      {
        mode: "export-only",
        sourceProjectId: projectId,
        exportedCount: users.length,
        outputPath,
      },
      null,
      2
    )
  );
}

async function syncV2ClaimsForTenant(
  db: ReturnType<typeof getFirestore>,
  auth: ReturnType<typeof getAuth>,
  tenantId: string
): Promise<{ synced: number; skippedSuperAdminOrForeign: number; notFound: number }> {
  const [cfgSnap, usersSnap] = await Promise.all([
    db.doc(`tenants/${tenantId}/config/main`).get(),
    db.collection(`tenants/${tenantId}/utilisateurs`).get(),
  ]);

  const sub = (cfgSnap.data()?.subscription ?? undefined) as TenantSubscription | undefined;
  const subUntil = computeSubscriptionSubUntilMs(sub);
  const suspended = sub?.status === "suspended";

  let synced = 0;
  let skippedSuperAdminOrForeign = 0;
  let notFound = 0;

  for (const d of usersSnap.docs) {
    const u = d.data() as Record<string, unknown>;
    let authUser = null;

    const tryUid = async (uid: string) => {
      try {
        return await auth.getUser(uid);
      } catch (err: any) {
        if (err?.code === "auth/user-not-found") return null;
        throw err;
      }
    };

    if (typeof u.authUid === "string" && u.authUid.trim()) {
      authUser = await tryUid(u.authUid.trim());
    }
    if (!authUser) {
      authUser = await tryUid(d.id);
    }
    if (!authUser && typeof u.login === "string" && u.login.trim()) {
      try {
        authUser = await auth.getUserByEmail(u.login.trim().toLowerCase());
      } catch (err: any) {
        if (err?.code !== "auth/user-not-found") throw err;
      }
    }

    if (!authUser) {
      notFound++;
      continue;
    }

    const claims = (authUser.customClaims || {}) as Record<string, unknown>;
    const claimTenant = typeof claims.tenantId === "string" ? claims.tenantId : null;
    if (claims.superAdmin === true || (claimTenant && claimTenant !== tenantId)) {
      skippedSuperAdminOrForeign++;
      continue;
    }

    const role = normalizeLegacyRole(u.role);
    await auth.setCustomUserClaims(authUser.uid, {
      tenantId,
      role,
      ...(subUntil !== undefined ? { subUntil } : {}),
      suspended,
    });
    const shouldDisable = String(u.statut || "Actif") !== "Actif";
    if (Boolean(authUser.disabled) !== shouldDisable) {
      await auth.updateUser(authUser.uid, { disabled: shouldDisable });
    }
    if (u.authUid !== authUser.uid) {
      await db.doc(`tenants/${tenantId}/utilisateurs/${d.id}`).set(
        { authUid: authUser.uid },
        { merge: true }
      );
    }
    synced++;
  }

  return { synced, skippedSuperAdminOrForeign, notFound };
}

async function runCli() {
  const cfg = validateAuthMigrationGuard();

  if (cfg.mode === "export-only") {
    await runExportOnly(cfg.projectId, cfg.outputPath);
    return;
  }

  if (!fs.existsSync(cfg.inputPath)) {
    throw new ScriptGuardError(`Fichier d'export Auth introuvable : ${cfg.inputPath}`, "MISSING_INPUT");
  }
  if (!fs.existsSync(cfg.hashConfigPath)) {
    throw new ScriptGuardError(`Fichier hash-config introuvable : ${cfg.hashConfigPath}`, "MISSING_HASH_CONFIG");
  }

  const rawExport = JSON.parse(fs.readFileSync(cfg.inputPath, "utf8"));
  const rawUsers = parseAuthExportUsers(rawExport);
  const records = rawUsers
    .map((u) => toUserImportRecord(u))
    .filter((r): r is UserImportRecord => r !== null);

  const scryptCfg = parseScryptHashConfig(JSON.parse(fs.readFileSync(cfg.hashConfigPath, "utf8")));
  const importOptions = buildUserImportOptions(scryptCfg);
  const withPasswordHashCount = records.filter((r) => Boolean(r.passwordHash)).length;

  if (cfg.isDryRun) {
    console.log(
      JSON.stringify(
        {
          mode: "dry-run",
          targetProjectId: cfg.projectId,
          readyToImportCount: records.length,
          withPasswordHashCount,
          syncClaimsTenants: cfg.syncClaims ? cfg.tenants : [],
        },
        null,
        2
      )
    );
    return;
  }

  const appName = `migrate-auth-${cfg.projectId}-${Date.now()}`;
  let app: App | undefined;
  try {
    const existing = getApps().find((a) => a.name === appName);
    app =
      existing ??
      (cfg.isEmulator
        ? initializeApp({ projectId: cfg.projectId }, appName)
        : initializeApp({ credential: cert(cfg.serviceAccount as any) }, appName));

    const auth = getAuth(app);
    const db = getFirestore(app);

    let successCount = 0;
    let failureCount = 0;
    const IMPORT_CHUNK_SIZE = 1000;

    for (let i = 0; i < records.length; i += IMPORT_CHUNK_SIZE) {
      const chunk = records.slice(i, i + IMPORT_CHUNK_SIZE);
      const res = await auth.importUsers(chunk, importOptions);
      successCount += res.successCount;
      failureCount += res.failureCount;
    }

    const claimsResults: Record<string, { synced: number; skippedSuperAdminOrForeign: number; notFound: number }> = {};
    if (cfg.syncClaims) {
      for (const tenantId of cfg.tenants) {
        claimsResults[tenantId] = await syncV2ClaimsForTenant(db, auth, tenantId);
      }
    }

    console.log(
      JSON.stringify(
        {
          mode: "confirm",
          targetProjectId: cfg.projectId,
          totalRecords: records.length,
          successCount,
          failureCount,
          claimsResults,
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
    console.error("❌ Échec migrate-auth-users :", err?.message || err);
    process.exit(1);
  });
}
