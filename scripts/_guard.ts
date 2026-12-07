export {
  ScriptGuardError,
  parseCliArgs,
  isLikelyProdProject,
  loadActiveCredentialProjectId,
  validateScriptGuard,
  requireScriptGuard,
  resolveProvisionPassword,
} from "./_guard.mjs";

export interface ParsedCliArgs {
  confirm: boolean;
  allowProdExplicit: boolean;
  project: string | null;
  extras: Record<string, string | boolean>;
}

export interface ScriptGuardOptions {
  argv?: string[];
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  serviceAccountPath?: string;
  allowedProjects?: string[] | null;
  requireCredentialMatch?: boolean;
  scriptName?: string;
}

export interface ScriptGuardResult {
  ok: true;
  projectId: string;
  isEmulator: boolean;
  allowProdExplicit: boolean;
  credentialSource: string;
  serviceAccount: Record<string, unknown> | null;
  extras: Record<string, string | boolean>;
}
