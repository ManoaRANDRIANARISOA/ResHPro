import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const PROD_PROJECT_PATTERNS = [/prod/i, /oka/i, /live/i];
const ALLOWED_NON_PROD_PROJECTS = new Set(["reshpro-staging", "demo-reshpro"]);

export class ScriptGuardError extends Error {
  constructor(message, code = "SCRIPT_GUARD_REJECTED") {
    super(message);
    this.name = "ScriptGuardError";
    this.code = code;
  }
}

export function parseCliArgs(argv = process.argv.slice(2)) {
  let confirm = false;
  let allowProdExplicit = false;
  let project = null;
  const extras = {};

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--confirm") {
      confirm = true;
    } else if (arg === "--allow-prod-explicit") {
      allowProdExplicit = true;
    } else if (arg.startsWith("--project=")) {
      project = arg.slice("--project=".length).trim();
    } else if (arg === "--project" && i + 1 < argv.length) {
      project = argv[++i].trim();
    } else if (arg.startsWith("--")) {
      const eqIdx = arg.indexOf("=");
      if (eqIdx > 2) {
        extras[arg.slice(2, eqIdx)] = arg.slice(eqIdx + 1);
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        extras[arg.slice(2)] = argv[++i];
      } else {
        extras[arg.slice(2)] = true;
      }
    }
  }

  return { confirm, allowProdExplicit, project, extras };
}

export function isLikelyProdProject(projectId) {
  if (!projectId) return true;
  if (ALLOWED_NON_PROD_PROJECTS.has(projectId)) return false;
  if (PROD_PROJECT_PATTERNS.some((rx) => rx.test(projectId))) return true;
  return !/staging|sandbox|emulator|local|dev|test/i.test(projectId);
}

export function loadActiveCredentialProjectId({
  env = process.env,
  cwd = process.cwd(),
  serviceAccountPath = "service-account.json",
} = {}) {
  if (env.FIREBASE_SERVICE_ACCOUNT_KEY) {
    try {
      const parsed = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_KEY);
      if (parsed && typeof parsed.project_id === "string") {
        return { projectId: parsed.project_id, source: "env:FIREBASE_SERVICE_ACCOUNT_KEY", serviceAccount: parsed };
      }
    } catch {
      throw new ScriptGuardError("FIREBASE_SERVICE_ACCOUNT_KEY JSON invalide.", "INVALID_CREDENTIAL");
    }
  }

  const fullPath = path.resolve(cwd, serviceAccountPath);
  if (fs.existsSync(fullPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(fullPath, "utf8"));
      if (parsed && typeof parsed.project_id === "string") {
        return { projectId: parsed.project_id, source: `file:${serviceAccountPath}`, serviceAccount: parsed };
      }
    } catch {
      throw new ScriptGuardError(`Fichier ${serviceAccountPath} illisible ou invalide.`, "INVALID_CREDENTIAL");
    }
  }

  if (env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST || env.FIREBASE_DATABASE_EMULATOR_HOST) {
    const emuProject = env.FIREBASE_PROJECT_ID || env.GCLOUD_PROJECT || env.VITE_FIREBASE_PROJECT_ID || "reshpro-staging";
    return { projectId: emuProject, source: "emulator", serviceAccount: null };
  }

  if (env.VITE_FIREBASE_PROJECT_ID) {
    return { projectId: env.VITE_FIREBASE_PROJECT_ID, source: "env:VITE_FIREBASE_PROJECT_ID", serviceAccount: null };
  }

  return { projectId: null, source: "none", serviceAccount: null };
}

/**
 * Valide de manière déterministe les préconditions d'exécution d'un script d'administration.
 * - Dry-run par défaut sans `--confirm`
 * - `--project=<projectId>` obligatoire et cohérent avec le credential actif (ou émulateur)
 * - Blocage des projets non-staging / production sauf `--allow-prod-explicit`
 */
export function validateScriptGuard({
  argv = process.argv.slice(2),
  env = process.env,
  cwd = process.cwd(),
  serviceAccountPath = "service-account.json",
  allowedProjects = null,
  requireCredentialMatch = true,
  scriptName = "script",
} = {}) {
  const parsed = parseCliArgs(argv);
  const isEmulator = Boolean(
    env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST || env.FIREBASE_DATABASE_EMULATOR_HOST
  );

  if (!parsed.confirm) {
    throw new ScriptGuardError(
      `[${scriptName}] Mode DRY-RUN actif : aucune écriture autorisée sans le flag --confirm.`,
      "MISSING_CONFIRM"
    );
  }

  if (!parsed.project) {
    throw new ScriptGuardError(
      `[${scriptName}] Flag obligatoire manquant : --project=<projectId>.`,
      "MISSING_PROJECT"
    );
  }

  if (Array.isArray(allowedProjects) && !allowedProjects.includes(parsed.project)) {
    throw new ScriptGuardError(
      `[${scriptName}] Projet '${parsed.project}' non autorisé. Projets acceptés : ${allowedProjects.join(", ")}.`,
      "PROJECT_NOT_ALLOWED"
    );
  }

  if (!isEmulator && isLikelyProdProject(parsed.project) && !parsed.allowProdExplicit) {
    throw new ScriptGuardError(
      `[${scriptName}] Projet '${parsed.project}' identifié comme environnement sensible/production. Ajoutez --allow-prod-explicit uniquement après sauvegarde vérifiée.`,
      "PROD_BLOCKED"
    );
  }

  const credInfo = loadActiveCredentialProjectId({ env, cwd, serviceAccountPath });
  if (requireCredentialMatch && !isEmulator) {
    if (!credInfo.projectId) {
      throw new ScriptGuardError(
        `[${scriptName}] Aucun credential Firebase actif (FIREBASE_SERVICE_ACCOUNT_KEY, service-account.json ou émulateur) pour vérifier --project=${parsed.project}.`,
        "MISSING_CREDENTIAL"
      );
    }
    if (credInfo.projectId !== parsed.project) {
      throw new ScriptGuardError(
        `[${scriptName}] Conflit de projet : --project=${parsed.project} ne correspond pas au credential actif (${credInfo.projectId} via ${credInfo.source}).`,
        "PROJECT_MISMATCH"
      );
    }
  }

  return {
    ok: true,
    projectId: parsed.project,
    isEmulator,
    allowProdExplicit: parsed.allowProdExplicit,
    credentialSource: credInfo.source,
    serviceAccount: credInfo.serviceAccount,
    extras: parsed.extras,
  };
}

/**
 * Point d'entrée CLI pour tous les scripts d'exploitation. Quitte avec code 1 en cas de refus.
 */
export function requireScriptGuard(options = {}) {
  try {
    return validateScriptGuard(options);
  } catch (err) {
    console.error(`❌ ${err?.message || err}`);
    process.exit(1);
  }
}

/**
 * Résout un mot de passe sans jamais utiliser de littéral en dur ni le journaliser.
 */
export function resolveProvisionPassword(envVarName = "SEED_DEFAULT_PASSWORD") {
  const fromEnv = process.env[envVarName];
  if (fromEnv && fromEnv.trim().length >= 8) {
    return fromEnv.trim();
  }
  return crypto.randomBytes(18).toString("base64url");
}
