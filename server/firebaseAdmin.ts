import { initializeApp, cert, getApps, getApp, App } from "firebase-admin/app";
import { getAuth, Auth } from "firebase-admin/auth";
import { getFirestore, Firestore } from "firebase-admin/firestore";
import * as dotenv from "dotenv";
import fs from "fs";
import path from "path";

dotenv.config();

let cachedAdminApp: App | null = null;
let initErrorLogged = false;

function parseServiceAccountFromEnv(raw: string): Record<string, unknown> {
  const parsed = JSON.parse(raw);
  if (
    !parsed ||
    typeof parsed !== "object" ||
    typeof (parsed as any).project_id !== "string" ||
    typeof (parsed as any).client_email !== "string" ||
    typeof (parsed as any).private_key !== "string"
  ) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT_KEY invalide : structure JSON attendue (project_id, client_email, private_key)."
    );
  }
  return parsed as Record<string, unknown>;
}

/**
 * Initialise paresseusement Firebase Admin SDK sans jamais appeler getApp() à vide
 * ni faire planter le démarrage du serveur (ex. /api/ping) si les credentials manquent.
 */
export function getAdminApp(): App {
  if (cachedAdminApp) {
    return cachedAdminApp;
  }

  if (getApps().length > 0) {
    cachedAdminApp = getApp();
    return cachedAdminApp;
  }

  const rawEnvKey = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (rawEnvKey) {
    const parsed = parseServiceAccountFromEnv(rawEnvKey);
    cachedAdminApp = initializeApp({
      credential: cert(parsed as any),
    });
    return cachedAdminApp;
  }

  const isEmulator = Boolean(
    process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST
  );
  if (isEmulator) {
    const projectId =
      process.env.FIREBASE_PROJECT_ID ||
      process.env.GCLOUD_PROJECT ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      "reshpro-staging";
    cachedAdminApp = initializeApp({ projectId });
    return cachedAdminApp;
  }

  const serviceAccountPath = path.resolve(process.cwd(), "service-account.json");
  if (fs.existsSync(serviceAccountPath)) {
    cachedAdminApp = initializeApp({
      credential: cert(serviceAccountPath),
    });
    return cachedAdminApp;
  }

  const message =
    "Firebase Admin SDK non configuré : fournissez FIREBASE_SERVICE_ACCOUNT_KEY, service-account.json ou les variables d'émulateur.";
  if (!initErrorLogged) {
    console.error(message);
    initErrorLogged = true;
  }
  throw new Error(message);
}

function createLazyAdminProxy<T extends object>(factory: (app: App) => T): T {
  let instance: T | null = null;
  return new Proxy({} as T, {
    get(_target, prop) {
      if (!instance) {
        instance = factory(getAdminApp());
      }
      const value = Reflect.get(instance, prop, instance);
      return typeof value === "function" ? value.bind(instance) : value;
    },
  });
}

export const adminAuth: Auth = createLazyAdminProxy(getAuth);
export const adminDb: Firestore = createLazyAdminProxy(getFirestore);
