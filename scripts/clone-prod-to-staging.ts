import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { initializeApp, cert, getApps, deleteApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp, GeoPoint, type Firestore } from "firebase-admin/firestore";
import { addDaysToYMD, toHotelYMD } from "../shared/hotelDates";
import { parseCliArgs, validateScriptGuard } from "./_guard";
import {
  DEFAULT_BACKUP_PATH,
  exportTenantReadonly,
  type ExportedDocumentNode,
  type TenantReadonlyBackup,
} from "./export-tenant-readonly";

const DEFAULT_STAGING_SA = "C:\\backups\\service-account-staging.json";

export function deserializeFirestoreValue(value: unknown, db: Firestore): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => deserializeFirestoreValue(item, db));
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (obj.__fsType === "Timestamp" && typeof obj.seconds === "number" && typeof obj.nanoseconds === "number") {
      return new Timestamp(obj.seconds, obj.nanoseconds);
    }
    if (obj.__fsType === "Date" && typeof obj.iso === "string") {
      return new Date(obj.iso);
    }
    if (obj.__fsType === "GeoPoint" && typeof obj.latitude === "number" && typeof obj.longitude === "number") {
      return new GeoPoint(obj.latitude, obj.longitude);
    }
    if (obj.__fsType === "DocumentReference" && typeof obj.path === "string") {
      return db.doc(obj.path);
    }
    if (obj.__fsType === "Bytes" && typeof obj.base64 === "string") {
      return Buffer.from(obj.base64, "base64");
    }

    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        out[k] = deserializeFirestoreValue(v, db);
      }
    }
    return out;
  }
  return value;
}

interface PendingDocWrite {
  fullPath: string;
  colKey: string;
  data: Record<string, unknown>;
}

function collectPendingWrites(
  node: ExportedDocumentNode,
  baseTenantPath: string,
  colKeyPrefix: string,
  out: PendingDocWrite[]
) {
  if (node.exists && node.data !== null) {
    const fullPath = node.relativePath ? `${baseTenantPath}/${node.relativePath}` : baseTenantPath;
    out.push({
      fullPath,
      colKey: colKeyPrefix || "__root__",
      data: node.data,
    });
  }

  for (const [colId, children] of Object.entries(node.subcollections || {})) {
    const nextColKey = colKeyPrefix ? `${colKeyPrefix}/*/${colId}` : colId;
    for (const child of children) {
      collectPendingWrites(child, baseTenantPath, nextColKey, out);
    }
  }
}

async function provisionDemoTenantIfMissing(db: Firestore): Promise<boolean> {
  const cfgRef = db.doc("tenants/demo/config/main");
  const cfgSnap = await cfgRef.get();
  if (cfgSnap.exists) {
    return false;
  }

  const todayYMD = toHotelYMD(new Date());
  const endYMD = addDaysToYMD(todayYMD, 365);
  const subscription = {
    status: "active",
    startDate: todayYMD,
    endDate: endYMD,
    plan: "premium",
    durationMonths: 12,
    graceDays: 5,
    expiredMode: "blocked",
  };

  const theme = {
    primary: "#2563eb",
    secondary: "#10b981",
    gradient: "linear-gradient(135deg, #2563eb, #10b981)",
  };

  const batch = db.batch();
  batch.set(db.doc("tenants/demo"), {
    nom: "Hôtel Demo Staging",
    createdAt: new Date().toISOString(),
  });
  batch.set(db.doc("tenants/demo/publicConfig/main"), {
    nom: "Hôtel Demo Staging",
    logoUrl: "",
    theme,
    subscription,
  });
  batch.set(cfgRef, {
    id: "demo",
    nom: "Hôtel Demo Staging",
    logoUrl: "",
    invoicePrefix: "DEM",
    currency: "MGA",
    currencySymbol: "Ar",
    checkInHour: "14:00",
    checkOutHour: "11:00",
    restoSlotDefaultMinutes: 90,
    breakfastPrice: 15000,
    eventRatePerPerson: 20000,
    theme,
    subscription,
    policies: {
      dircomScope: "all",
      billingMode: "per_stay",
    },
    hebergementTypes: ["Standard", "Suite", "Familiale"],
    menuCategories: [
      { id: "entrees", label: "Entrées" },
      { id: "plats", label: "Plats" },
      { id: "desserts", label: "Desserts" },
      { id: "boissons", label: "Boissons" },
    ],
    tableZones: ["Salle", "Terrasse"],
    stockFamilles: ["Boissons", "Alimentation", "Hebergement"],
    stockSousCategories: ["boisson", "sec", "frais", "linge"],
    evenementTypes: ["seminaire", "banquet", "mariage"],
    modules: {
      hebergement: true,
      restaurant: true,
      stock: true,
      fichesTechniques: true,
      analyseEcarts: true,
      iaPredicitions: false,
      multiSite: false,
      rhPlanningPaie: true,
    },
  });
  await batch.commit();
  return true;
}

async function runExportOnly(argv: string[]) {
  const parsed = parseCliArgs(argv);
  const tenantId =
    typeof parsed.extras.tenant === "string" && parsed.extras.tenant.trim()
      ? parsed.extras.tenant.trim()
      : "okalodge";
  const outputPath =
    typeof parsed.extras.output === "string" && parsed.extras.output.trim()
      ? parsed.extras.output.trim()
      : DEFAULT_BACKUP_PATH;
  const serviceAccountPath =
    typeof parsed.extras["service-account"] === "string" && parsed.extras["service-account"].trim()
      ? parsed.extras["service-account"].trim()
      : "service-account.json";

  const backup = await exportTenantReadonly({
    serviceAccountPath,
    tenantId,
    outputPath,
    expectedProjectId: "resi-pro",
  });

  console.log(
    JSON.stringify(
      {
        mode: "export-only",
        sourceProjectId: backup.sourceProjectId,
        tenantId: backup.tenantId,
        rootExists: backup.root.exists,
        totalDocs: backup.totalDocs,
        collectionCounts: backup.collectionCounts,
        outputPath,
      },
      null,
      2
    )
  );
}

async function runImportStaging(argv: string[]) {
  const parsed = parseCliArgs(argv);
  const serviceAccountPath =
    typeof parsed.extras["service-account"] === "string" && parsed.extras["service-account"].trim()
      ? parsed.extras["service-account"].trim()
      : DEFAULT_STAGING_SA;

  const guard = validateScriptGuard({
    argv,
    serviceAccountPath,
    allowedProjects: ["reshpro-staging"],
    requireCredentialMatch: true,
    scriptName: "clone-prod-to-staging",
  });

  if (!guard.isEmulator && guard.projectId !== "reshpro-staging") {
    throw new Error(`ABORT: Projet cible interdit '${guard.projectId}'. Seul 'reshpro-staging' est autorisé.`);
  }
  const saProjectId = guard.serviceAccount?.project_id;
  if (!guard.isEmulator && saProjectId !== "reshpro-staging") {
    throw new Error(`ABORT: Credential '${String(saProjectId)}' interdit pour import staging.`);
  }

  const inputPath = path.resolve(
    typeof parsed.extras.input === "string" && parsed.extras.input.trim()
      ? parsed.extras.input.trim()
      : DEFAULT_BACKUP_PATH
  );
  if (!fs.existsSync(inputPath)) {
    throw new Error(`Fichier backup introuvable : ${inputPath}`);
  }

  const backup = JSON.parse(fs.readFileSync(inputPath, "utf8")) as TenantReadonlyBackup;
  const targetTenantId =
    typeof parsed.extras.tenant === "string" && parsed.extras.tenant.trim()
      ? parsed.extras.tenant.trim()
      : backup.tenantId || "okalodge";

  const appName = `staging-import-${Date.now()}`;
  let app: App | undefined;
  try {
    const existing = getApps().find((a) => a.name === appName);
    app =
      existing ??
      (guard.isEmulator
        ? initializeApp({ projectId: guard.projectId }, appName)
        : initializeApp({ credential: cert(guard.serviceAccount as any) }, appName));
    const db = getFirestore(app);

    const pending: PendingDocWrite[] = [];
    collectPendingWrites(backup.root, `tenants/${targetTenantId}`, "", pending);

    const BATCH_LIMIT = 400;
    const writtenCounts: Record<string, number> = {};
    for (let i = 0; i < pending.length; i += BATCH_LIMIT) {
      const slice = pending.slice(i, i + BATCH_LIMIT);
      const batch = db.batch();
      for (const item of slice) {
        const docRef = db.doc(item.fullPath);
        const restored = deserializeFirestoreValue(item.data, db) as Record<string, unknown>;
        batch.set(docRef, restored);
        writtenCounts[item.colKey] = (writtenCounts[item.colKey] || 0) + 1;
      }
      await batch.commit();
    }

    const skipDemo = parsed.extras["skip-demo"] === true;
    const demoProvisioned = skipDemo ? false : await provisionDemoTenantIfMissing(db);

    console.log(
      JSON.stringify(
        {
          mode: "import-staging",
          targetProjectId: guard.projectId,
          tenantId: targetTenantId,
          totalWritten: pending.length,
          writtenCounts,
          demoProvisioned,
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

async function runCli() {
  const argv = process.argv.slice(2);
  const parsed = parseCliArgs(argv);
  const exportOnly = parsed.extras["export-only"] === true;
  const importStaging = parsed.extras["import-staging"] === true;

  if (exportOnly === importStaging) {
    throw new Error("Spécifiez exactement un mode : --export-only OU --import-staging.");
  }

  if (exportOnly) {
    await runExportOnly(argv);
  } else {
    await runImportStaging(argv);
  }
}

const isMain =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  runCli().catch((err) => {
    console.error("❌ Échec clone-prod-to-staging :", err?.message || err);
    process.exit(1);
  });
}
