export class ScriptGuardError extends Error {
  code: string;
  constructor(message: string, code?: string);
}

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

export function parseCliArgs(argv?: string[]): ParsedCliArgs;
export function isLikelyProdProject(projectId: string): boolean;
export function loadActiveCredentialProjectId(opts?: {
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  serviceAccountPath?: string;
}): {
  projectId: string | null;
  source: string;
  serviceAccount: Record<string, unknown> | null;
};
export function validateScriptGuard(options?: ScriptGuardOptions): ScriptGuardResult;
export function requireScriptGuard(options?: ScriptGuardOptions): ScriptGuardResult;
export function resolveProvisionPassword(envVarName?: string): string;
