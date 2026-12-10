import path from "node:path";
import { pathToFileURL } from "node:url";
import { initializeApp, cert, getApps, deleteApp, type App } from "firebase-admin/app";
import { getAuth, type UserRecord } from "firebase-admin/auth";
import { FieldValue, getFirestore, type Firestore } from "firebase-admin/firestore";
import { getReservationStays, type Reservation, type Role } from "../shared/api";
import { collectStaysRoomLockIds, expandStayNightsYMD } from "../shared/domain/hebergementAvailability";
import { isValidYMD, toHotelYMD } from "../shared/hotelDates";
import { computeSubscriptionSubUntilMs, type TenantSubscription } from "../shared/tenant";
import { parseCliArgs, validateScriptGuard } from "./_guard";

const DEFAULT_STAGING_SA = "C:\\backups\\service-account-staging.json";

const ROLE_CANONICAL_MAP: Record<string, Role> = {
  admin: "admin",
  administrateur: "admin",
  "administrateur système": "admin",
  "administrateur systeme": "admin",
  direction: "direction",
  "direction générale": "direction",
  "direction generale": "direction",
  directeur: "direction",
  directrice: "direction",
  dircom: "dircom",
  "dir. commerciale": "dircom",
  "dir. commerciale / ventes": "dircom",
  "direction commerciale": "dircom",
  "directeur commercial": "dircom",
  commercial: "dircom",
  commerciale: "dircom",
  resp_hebergement: "resp_hebergement",
  "responsable hebergement": "resp_hebergement",
  "responsable hébergement": "resp_hebergement",
  reception: "reception",
  "réception": "reception",
  "réception / accueil": "reception",
  resp_resto: "resp_resto",
  "responsable restaurant": "resp_resto",
  chef_salle: "chef_salle",
  "chef de salle": "chef_salle",
  "chef de salle / maître d'hôtel": "chef_salle",
  serveur: "serveur",
  "staff restaurant / serveur": "serveur",
  staff_resto: "serveur",
  staff_restaurant: "serveur",
  cuisine: "cuisine",
  "chef cuisinier": "cuisine",
  "chef cuisinier / cuisine": "cuisine",
  bar: "bar",
  barman: "bar",
  "barman / bar": "bar",
  comptoir: "comptoir",
  "comptoir / caisse": "comptoir",
  economat: "economat",
  "économat": "economat",
  "économat / gestionnaire stock": "economat",
  comptable: "comptable",
  "comptable / trésorerie": "comptable",
};

export function normalizeLegacyRole(rawRole: unknown): Role {
  if (typeof rawRole !== "string" || !rawRole.trim()) return "serveur";
  const clean = rawRole.toLowerCase().trim();
  return ROLE_CANONICAL_MAP[clean] || "serveur";
}

export function stripUndefinedDeep<T>(val: T): T {
  if (Array.isArray(val)) {
    return val.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (val && typeof val === "object" && Object.getPrototypeOf(val) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return val;
}

export function coerceDateInput(val: unknown): string | Date | null {
  if (!val) return null;
  if (typeof val === "string") return val;
  if (val instanceof Date) return val;
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if (typeof obj.toDate === "function") {
      return (obj.toDate as () => Date)();
    }
    if (typeof obj.seconds === "number") {
      return new Date(obj.seconds * 1000);
    }
    if (typeof obj._seconds === "number") {
      return new Date(obj._seconds * 1000);
    }
  }
  return null;
}

export function coerceDateToIso(val: unknown): string | undefined {
  if (typeof val === "string") return val;
  const d = coerceDateInput(val);
  if (d instanceof Date && !isNaN(d.getTime())) {
    return d.toISOString();
  }
  return undefined;
}

export function extractHotelYMD(val: unknown): string {
  const input = coerceDateInput(val);
  return input ? toHotelYMD(input) : "";
}

function stableDeepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => stableDeepEqual(v, b[i]));
  }
  if (typeof a === "object" && typeof b === "object") {
    const objA = a as Record<string, unknown>;
    const objB = b as Record<string, unknown>;
    const keysA = Object.keys(objA).filter((k) => objA[k] !== undefined);
    const keysB = Object.keys(objB).filter((k) => objB[k] !== undefined);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((k) => Object.prototype.hasOwnProperty.call(objB, k) && stableDeepEqual(objA[k], objB[k]));
  }
  return false;
}

export function computeTenantRootPatch(
  existingRoot: Record<string, unknown> | null,
  configData: Record<string, unknown> | null,
  publicConfigData: Record<string, unknown> | null,
  tenantId: string,
  nowIso: string
): Record<string, unknown> | null {
  const resolvedNom =
    (typeof configData?.nom === "string" && configData.nom.trim()) ||
    (typeof publicConfigData?.nom === "string" && publicConfigData.nom.trim()) ||
    tenantId;

  if (!existingRoot) {
    return {
      createdAt: nowIso,
      nom: resolvedNom,
    };
  }

  const patch: Record<string, unknown> = {};
  if (!existingRoot.createdAt) {
    patch.createdAt = nowIso;
  }
  if (!existingRoot.nom) {
    patch.nom = resolvedNom;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

export function computeConfigMainMigration(configData: Record<string, unknown> | null): {
  patch: Record<string, unknown> | null;
  nextConfig: Record<string, unknown> | null;
} {
  if (!configData) {
    return { patch: null, nextConfig: null };
  }

  const patch: Record<string, unknown> = {};
  const nextConfig: Record<string, unknown> = { ...configData };

  // 1. policies
  const existingPolicies =
    configData.policies && typeof configData.policies === "object" && !Array.isArray(configData.policies)
      ? (configData.policies as Record<string, unknown>)
      : null;

  if (!existingPolicies) {
    const defaultPolicies = { dircomScope: "all", billingMode: "per_stay" };
    patch.policies = defaultPolicies;
    nextConfig.policies = defaultPolicies;
  } else {
    const updatedPolicies = { ...existingPolicies };
    let policyChanged = false;
    if (updatedPolicies.dircomScope === undefined) {
      updatedPolicies.dircomScope = "all";
      policyChanged = true;
    }
    if (updatedPolicies.billingMode === undefined) {
      updatedPolicies.billingMode = "per_stay";
      policyChanged = true;
    }
    if (policyChanged) {
      patch.policies = updatedPolicies;
      nextConfig.policies = updatedPolicies;
    }
  }

  // 2. hebergementTaxes: sur chaque taxe "fixe" sans scope, ajouter scope: "per_reservation"
  if (Array.isArray(configData.hebergementTaxes)) {
    let taxesChanged = false;
    const nextTaxes = configData.hebergementTaxes.map((t) => {
      if (t && typeof t === "object" && (t as Record<string, unknown>).typeCalcul === "fixe" && !(t as Record<string, unknown>).scope) {
        taxesChanged = true;
        return { ...(t as Record<string, unknown>), scope: "per_reservation" };
      }
      return t;
    });
    if (taxesChanged) {
      patch.hebergementTaxes = nextTaxes;
      nextConfig.hebergementTaxes = nextTaxes;
    }
  }

  // 3. subscription: ajouter graceDays: 5 et expiredMode: "blocked" si absents
  if (configData.subscription && typeof configData.subscription === "object" && !Array.isArray(configData.subscription)) {
    const sub = { ...(configData.subscription as Record<string, unknown>) };
    let subChanged = false;
    if (sub.graceDays === undefined) {
      sub.graceDays = 5;
      subChanged = true;
    }
    if (sub.expiredMode === undefined) {
      sub.expiredMode = "blocked";
      subChanged = true;
    }
    if (subChanged) {
      patch.subscription = sub;
      nextConfig.subscription = sub;
    }
  }

  return {
    patch: Object.keys(patch).length > 0 ? patch : null,
    nextConfig,
  };
}

export function computePublicConfigMainMigration(
  publicConfigData: Record<string, unknown> | null,
  migratedConfigData: Record<string, unknown> | null
): {
  setPatch: Record<string, unknown> | null;
  deleteFields: string[];
} {
  if (!publicConfigData) {
    return { setPatch: null, deleteFields: [] };
  }

  const deleteFields: string[] = [];
  if (Object.prototype.hasOwnProperty.call(publicConfigData, "modules")) {
    deleteFields.push("modules");
  }

  const setPatch: Record<string, unknown> = {};
  if (migratedConfigData?.subscription && typeof migratedConfigData.subscription === "object") {
    if (!stableDeepEqual(publicConfigData.subscription, migratedConfigData.subscription)) {
      setPatch.subscription = migratedConfigData.subscription;
    }
  }

  return {
    setPatch: Object.keys(setPatch).length > 0 ? setPatch : null,
    deleteFields,
  };
}

function normalizeReservationForStays(docId: string, r: Record<string, unknown>): Reservation {
  const dateDebutIso = coerceDateToIso(r.dateDebut) || "";
  const dateFinIso = coerceDateToIso(r.dateFin);
  const normalizedDetails = Array.isArray(r.chambresDetails)
    ? r.chambresDetails.map((cd: any) => ({
        ...cd,
        dateDebut: coerceDateToIso(cd?.dateDebut) || dateDebutIso,
        dateFin: coerceDateToIso(cd?.dateFin) || dateFinIso || dateDebutIso,
      }))
    : undefined;

  return {
    ...(r as any),
    id: docId,
    dateDebut: dateDebutIso,
    ...(dateFinIso ? { dateFin: dateFinIso } : {}),
    ...(normalizedDetails ? { chambresDetails: normalizedDetails } : {}),
  } as Reservation;
}

export function computeReservationMigration(
  docId: string,
  r: Record<string, unknown>
): {
  patch: Record<string, unknown> | null;
  nextReservation: Record<string, unknown>;
} {
  const patch: Record<string, unknown> = {};
  const existingYMD = typeof r.dateYMD === "string" && isValidYMD(r.dateYMD) ? r.dateYMD : "";
  const derivedYMD = existingYMD || extractHotelYMD(r.dateDebut);

  if (!existingYMD && derivedYMD) {
    patch.dateYMD = derivedYMD;
  }

  const existingMois =
    typeof r.moisYMD === "string" && /^\d{4}-\d{2}$/.test(r.moisYMD) ? r.moisYMD : "";
  if (!existingMois && derivedYMD) {
    patch.moisYMD = derivedYMD.slice(0, 7);
  }

  const hasNonEmptyStays = Array.isArray(r.stays) && r.stays.length > 0;
  if (r.type === "hebergement" && !hasNonEmptyStays) {
    const normalizedInput = normalizeReservationForStays(docId, r);
    const materializedStays = stripUndefinedDeep(getReservationStays(normalizedInput));
    patch.stays = materializedStays;
  }

  const nextReservation = { ...r, ...patch };
  return {
    patch: Object.keys(patch).length > 0 ? patch : null,
    nextReservation,
  };
}

export interface RoomLockBackfillDoc {
  reservationId: string;
  chambreId: string;
  date: string;
  statut: string;
  tenantId: string;
  createdAt: string;
}

export interface RoomLocksBackfillResult {
  locksToCreate: Array<{ lockId: string; data: RoomLockBackfillDoc }>;
  conflictsCount: number;
}

export function computeRoomLocksBackfill(
  reservations: Array<{ id: string; data: Record<string, unknown> }>,
  existingLocksById: Map<string, Record<string, unknown>>,
  todayYMD: string,
  tenantId: string,
  nowIso: string
): RoomLocksBackfillResult {
  const sorted = [...reservations].sort((a, b) => {
    const aKey = String(coerceDateToIso(a.data.createdAt) || coerceDateToIso(a.data.dateDebut) || "");
    const bKey = String(coerceDateToIso(b.data.createdAt) || coerceDateToIso(b.data.dateDebut) || "");
    if (aKey !== bKey) return aKey.localeCompare(bKey);
    return a.id.localeCompare(b.id);
  });

  const plannedByLockId = new Map<string, RoomLockBackfillDoc>();
  const locksToCreate: Array<{ lockId: string; data: RoomLockBackfillDoc }> = [];
  let conflictsCount = 0;

  for (const res of sorted) {
    const r = res.data;
    if (r.type !== "hebergement") continue;
    if (r.statut === "annulee" || r.statut === "no_show") continue;

    const normalized = normalizeReservationForStays(res.id, r);
    const stays = getReservationStays(normalized);
    const eligibleStays = stays.filter((s) => {
      if (s.statut === "annulee" || s.statut === "no_show") return false;
      if (!s.chambreId) return false;
      const nights = expandStayNightsYMD(s.dateDebut, s.dateFin);
      return nights.some((n) => n >= todayYMD);
    });

    if (eligibleStays.length === 0) continue;

    const descriptors = collectStaysRoomLockIds(eligibleStays);
    for (const d of descriptors) {
      const existing = existingLocksById.get(d.lockId);
      if (existing) {
        if (existing.reservationId !== res.id) {
          conflictsCount++;
        }
        continue;
      }

      const planned = plannedByLockId.get(d.lockId);
      if (planned) {
        if (planned.reservationId !== res.id) {
          conflictsCount++;
        }
        continue;
      }

      const lockDoc: RoomLockBackfillDoc = {
        reservationId: res.id,
        chambreId: d.chambreId,
        date: d.nightYMD,
        statut: String(r.statut || "confirmee"),
        tenantId,
        createdAt: nowIso,
      };
      plannedByLockId.set(d.lockId, lockDoc);
      locksToCreate.push({ lockId: d.lockId, data: lockDoc });
    }
  }

  return { locksToCreate, conflictsCount };
}

export function computeFactureMigration(f: Record<string, unknown>): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};

  if (!f.typeDocument) {
    patch.typeDocument = String(f.numero || "").startsWith("PRO-") ? "proforma" : "facture";
  }

  const existingYMD = typeof f.dateYMD === "string" && isValidYMD(f.dateYMD) ? f.dateYMD : "";
  const derivedYMD = existingYMD || extractHotelYMD(f.date);

  if (!existingYMD && derivedYMD) {
    patch.dateYMD = derivedYMD;
  }

  const existingMois =
    typeof f.moisYMD === "string" && /^\d{4}-\d{2}$/.test(f.moisYMD) ? f.moisYMD : "";
  if (!existingMois && derivedYMD) {
    patch.moisYMD = derivedYMD.slice(0, 7);
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

export function computeStockMigration(p: Record<string, unknown>): Record<string, unknown> | null {
  if (
    p.stockTheorique === undefined ||
    typeof p.stockTheorique !== "number" ||
    !Number.isFinite(p.stockTheorique)
  ) {
    const raw = Number(p.stock ?? 0);
    return {
      stockTheorique: Number.isFinite(raw) ? raw : 0,
    };
  }
  return null;
}

export function computeMaintenanceMigration(m: Record<string, unknown>): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  if (m.start !== undefined && m.start !== null && !m.dateDebut) {
    patch.dateDebut = typeof m.start === "string" ? m.start : coerceDateToIso(m.start) ?? m.start;
  }
  if (m.end !== undefined && m.end !== null && !m.dateFin) {
    patch.dateFin = typeof m.end === "string" ? m.end : coerceDateToIso(m.end) ?? m.end;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

export function computeUtilisateurMigration(u: Record<string, unknown>): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};

  if (typeof u.login === "string") {
    const normLogin = u.login.trim().toLowerCase();
    if (normLogin !== u.login) {
      patch.login = normLogin;
    }
  }

  const normRole = normalizeLegacyRole(u.role);
  if (u.role !== normRole) {
    patch.role = normRole;
  }

  if (!u.statut) {
    patch.statut = "Actif";
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

export function validateMigrationGuard(
  argv: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd()
) {
  const parsed = parseCliArgs(argv);
  const isDryRun = !parsed.confirm;
  const effectiveArgv = isDryRun ? [...argv, "--confirm"] : argv;

  const targetProject = parsed.project;
  const defaultSaPath =
    targetProject === "reshpro-staging" ? DEFAULT_STAGING_SA : "service-account.json";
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
    scriptName: "migrate-to-v2-norms",
  });

  const tenantId =
    typeof parsed.extras.tenant === "string" && parsed.extras.tenant.trim()
      ? parsed.extras.tenant.trim()
      : "okalodge";

  const syncClaims = parsed.extras["sync-claims"] === true;

  return {
    ...guard,
    isDryRun,
    tenantId,
    syncClaims,
  };
}

interface WriteOperation {
  type: "set" | "update";
  path: string;
  data: Record<string, unknown>;
  merge?: boolean;
}

async function commitWriteOps(db: Firestore, ops: WriteOperation[]) {
  const BATCH_LIMIT = 400;
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const slice = ops.slice(i, i + BATCH_LIMIT);
    const batch = db.batch();
    for (const op of slice) {
      const ref = db.doc(op.path);
      if (op.type === "set") {
        batch.set(ref, op.data, op.merge ? { merge: true } : {});
      } else {
        batch.update(ref, op.data);
      }
    }
    await batch.commit();
  }
}

async function resolveAuthUserForProfile(
  auth: ReturnType<typeof getAuth>,
  docId: string,
  profile: Record<string, unknown>
): Promise<UserRecord | null> {
  const tryUid = async (uid: string): Promise<UserRecord | null> => {
    try {
      return await auth.getUser(uid);
    } catch (err: any) {
      if (err?.code === "auth/user-not-found") return null;
      throw err;
    }
  };

  if (typeof profile.authUid === "string" && profile.authUid.trim()) {
    const byAuthUid = await tryUid(profile.authUid.trim());
    if (byAuthUid) return byAuthUid;
  }

  const byDocId = await tryUid(docId);
  if (byDocId) return byDocId;

  if (typeof profile.login === "string" && profile.login.trim()) {
    try {
      return await auth.getUserByEmail(profile.login.trim().toLowerCase());
    } catch (err: any) {
      if (err?.code === "auth/user-not-found") return null;
      throw err;
    }
  }

  return null;
}

async function runCli() {
  const config = validateMigrationGuard();
  const appName = `migrate-v2-${config.projectId}-${Date.now()}`;
  let app: App | undefined;

  try {
    const existing = getApps().find((a) => a.name === appName);
    app =
      existing ??
      (config.isEmulator
        ? initializeApp({ projectId: config.projectId }, appName)
        : initializeApp({ credential: cert(config.serviceAccount as any) }, appName));

    const db = getFirestore(app);
    const auth = getAuth(app);
    const t = config.tenantId;
    const base = `tenants/${t}`;
    const nowIso = new Date().toISOString();
    const todayYMD = toHotelYMD(new Date());

    const [
      rootSnap,
      configSnap,
      publicConfigSnap,
      reservationsSnap,
      roomLocksSnap,
      facturesSnap,
      stockSnap,
      maintSnap,
      usersSnap,
    ] = await Promise.all([
      db.doc(base).get(),
      db.doc(`${base}/config/main`).get(),
      db.doc(`${base}/publicConfig/main`).get(),
      db.collection(`${base}/reservations`).get(),
      db.collection(`${base}/roomLocks`).get(),
      db.collection(`${base}/factures`).get(),
      db.collection(`${base}/stock`).get(),
      db.collection(`${base}/chambresMaintenance`).get(),
      db.collection(`${base}/utilisateurs`).get(),
    ]);

    const ops: WriteOperation[] = [];
    const counts = {
      rootCreatedOrUpdated: 0,
      configUpdated: 0,
      publicConfigUpdated: 0,
      reservationsMigrated: 0,
      roomLocksCreated: 0,
      roomLockConflicts: 0,
      facturesMigrated: 0,
      stockMigrated: 0,
      maintenancesMigrated: 0,
      utilisateursMigrated: 0,
      authClaimsSynced: 0,
      authDisabledSynced: 0,
      authUidLinked: 0,
      authSkippedConflictOrSuperAdmin: 0,
      authNotFound: 0,
    };

    const rawConfig = configSnap.exists ? (configSnap.data() as Record<string, unknown>) : null;
    const rawPublicConfig = publicConfigSnap.exists
      ? (publicConfigSnap.data() as Record<string, unknown>)
      : null;
    const rawRoot = rootSnap.exists ? (rootSnap.data() as Record<string, unknown>) : null;

    // 1. Racine & Config
    const rootPatch = computeTenantRootPatch(rawRoot, rawConfig, rawPublicConfig, t, nowIso);
    if (rootPatch) {
      counts.rootCreatedOrUpdated++;
      ops.push({ type: "set", path: base, data: rootPatch, merge: true });
    }

    const { patch: configPatch, nextConfig } = computeConfigMainMigration(rawConfig);
    if (configPatch) {
      counts.configUpdated++;
      ops.push({ type: "set", path: `${base}/config/main`, data: configPatch, merge: true });
    }

    const { setPatch: pubSetPatch, deleteFields: pubDeleteFields } = computePublicConfigMainMigration(
      rawPublicConfig,
      nextConfig
    );
    if (pubSetPatch || pubDeleteFields.length > 0) {
      counts.publicConfigUpdated++;
      const updatePayload: Record<string, unknown> = { ...(pubSetPatch || {}) };
      for (const f of pubDeleteFields) {
        updatePayload[f] = FieldValue.delete();
      }
      ops.push({ type: "update", path: `${base}/publicConfig/main`, data: updatePayload });
    }

    // 2. Réservations & Backfill roomLocks
    const migratedReservations: Array<{ id: string; data: Record<string, unknown> }> = [];
    for (const d of reservationsSnap.docs) {
      const r = d.data() as Record<string, unknown>;
      const { patch, nextReservation } = computeReservationMigration(d.id, r);
      migratedReservations.push({ id: d.id, data: nextReservation });
      if (patch) {
        counts.reservationsMigrated++;
        ops.push({
          type: "set",
          path: `${base}/reservations/${d.id}`,
          data: stripUndefinedDeep(patch),
          merge: true,
        });
      }
    }

    const existingLocksById = new Map<string, Record<string, unknown>>();
    for (const d of roomLocksSnap.docs) {
      existingLocksById.set(d.id, d.data() as Record<string, unknown>);
    }

    const { locksToCreate, conflictsCount } = computeRoomLocksBackfill(
      migratedReservations,
      existingLocksById,
      todayYMD,
      t,
      nowIso
    );
    counts.roomLocksCreated = locksToCreate.length;
    counts.roomLockConflicts = conflictsCount;
    for (const item of locksToCreate) {
      ops.push({
        type: "set",
        path: `${base}/roomLocks/${item.lockId}`,
        data: item.data as unknown as Record<string, unknown>,
      });
    }

    // 3. Factures
    for (const d of facturesSnap.docs) {
      const patch = computeFactureMigration(d.data() as Record<string, unknown>);
      if (patch) {
        counts.facturesMigrated++;
        ops.push({ type: "set", path: `${base}/factures/${d.id}`, data: patch, merge: true });
      }
    }

    // 4. Stock
    for (const d of stockSnap.docs) {
      const patch = computeStockMigration(d.data() as Record<string, unknown>);
      if (patch) {
        counts.stockMigrated++;
        ops.push({ type: "set", path: `${base}/stock/${d.id}`, data: patch, merge: true });
      }
    }

    // 5. Maintenances
    for (const d of maintSnap.docs) {
      const patch = computeMaintenanceMigration(d.data() as Record<string, unknown>);
      if (patch) {
        counts.maintenancesMigrated++;
        ops.push({
          type: "set",
          path: `${base}/chambresMaintenance/${d.id}`,
          data: patch,
          merge: true,
        });
      }
    }

    // 6. Utilisateurs
    const migratedUsers: Array<{ id: string; data: Record<string, unknown> }> = [];
    for (const d of usersSnap.docs) {
      const raw = d.data() as Record<string, unknown>;
      const patch = computeUtilisateurMigration(raw);
      const merged = patch ? { ...raw, ...patch } : raw;
      migratedUsers.push({ id: d.id, data: merged });
      if (patch) {
        counts.utilisateursMigrated++;
        ops.push({ type: "set", path: `${base}/utilisateurs/${d.id}`, data: patch, merge: true });
      }
    }

    if (!config.isDryRun && ops.length > 0) {
      await commitWriteOps(db, ops);
    }

    // 7. Option --sync-claims
    if (config.syncClaims) {
      const sub = (nextConfig?.subscription ?? undefined) as TenantSubscription | undefined;
      const subUntil = computeSubscriptionSubUntilMs(sub);
      const suspended = sub?.status === "suspended";

      for (const uEntry of migratedUsers) {
        const u = uEntry.data;
        const authUser = await resolveAuthUserForProfile(auth, uEntry.id, u);
        if (!authUser) {
          counts.authNotFound++;
          continue;
        }

        const existingClaims = (authUser.customClaims || {}) as Record<string, unknown>;
        const existingTenant =
          typeof existingClaims.tenantId === "string" && existingClaims.tenantId.trim()
            ? existingClaims.tenantId.trim()
            : null;

        if (existingClaims.superAdmin === true || (existingTenant && existingTenant !== t)) {
          counts.authSkippedConflictOrSuperAdmin++;
          continue;
        }

        const role = normalizeLegacyRole(u.role);
        const targetClaims: Record<string, unknown> = {
          tenantId: t,
          role,
          ...(subUntil !== undefined ? { subUntil } : {}),
          suspended,
        };

        const claimsDiff =
          existingClaims.tenantId !== targetClaims.tenantId ||
          existingClaims.role !== targetClaims.role ||
          existingClaims.subUntil !== targetClaims.subUntil ||
          existingClaims.suspended !== targetClaims.suspended;

        if (claimsDiff) {
          counts.authClaimsSynced++;
          if (!config.isDryRun) {
            await auth.setCustomUserClaims(authUser.uid, targetClaims);
          }
        }

        const shouldDisable = String(u.statut || "Actif") !== "Actif";
        if (Boolean(authUser.disabled) !== shouldDisable) {
          counts.authDisabledSynced++;
          if (!config.isDryRun) {
            await auth.updateUser(authUser.uid, { disabled: shouldDisable });
          }
        }

        if (u.authUid !== authUser.uid) {
          counts.authUidLinked++;
          if (!config.isDryRun) {
            await db.doc(`${base}/utilisateurs/${uEntry.id}`).set(
              { authUid: authUser.uid },
              { merge: true }
            );
          }
        }
      }
    }

    const totalMutations =
      counts.rootCreatedOrUpdated +
      counts.configUpdated +
      counts.publicConfigUpdated +
      counts.reservationsMigrated +
      counts.roomLocksCreated +
      counts.facturesMigrated +
      counts.stockMigrated +
      counts.maintenancesMigrated +
      counts.utilisateursMigrated +
      counts.authClaimsSynced +
      counts.authDisabledSynced +
      counts.authUidLinked;

    console.log(
      JSON.stringify(
        {
          mode: config.isDryRun ? "dry-run" : "confirm",
          projectId: config.projectId,
          tenantId: t,
          syncClaims: config.syncClaims,
          totalMutations,
          counts,
          sourceSizes: {
            reservations: reservationsSnap.size,
            roomLocksBefore: roomLocksSnap.size,
            factures: facturesSnap.size,
            stock: stockSnap.size,
            chambresMaintenance: maintSnap.size,
            utilisateurs: usersSnap.size,
          },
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
    console.error("❌ Échec migrate-to-v2-norms :", err?.message || err);
    process.exit(1);
  });
}
