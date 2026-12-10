import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { initializeApp, cert, getApps, deleteApp, type App } from "firebase-admin/app";
import {
  getFirestore,
  Timestamp,
  GeoPoint,
  DocumentReference,
  type DocumentData,
} from "firebase-admin/firestore";
import { parseCliArgs } from "./_guard";

export interface ExportedDocumentNode {
  id: string;
  relativePath: string;
  exists: boolean;
  data: Record<string, unknown> | null;
  subcollections: Record<string, ExportedDocumentNode[]>;
}

export interface TenantReadonlyBackup {
  schemaVersion: 1;
  exportedAt: string;
  sourceProjectId: string;
  tenantId: string;
  collectionCounts: Record<string, number>;
  totalDocs: number;
  root: ExportedDocumentNode;
}

export const DEFAULT_BACKUP_PATH = "C:\\backups\\okalodge-live-backup-2026-12-10.json";

export function serializeFirestoreValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (value instanceof Timestamp) {
    return {
      __fsType: "Timestamp",
      seconds: value.seconds,
      nanoseconds: value.nanoseconds,
    };
  }
  if (value instanceof Date) {
    return {
      __fsType: "Date",
      iso: value.toISOString(),
    };
  }
  if (value instanceof GeoPoint) {
    return {
      __fsType: "GeoPoint",
      latitude: value.latitude,
      longitude: value.longitude,
    };
  }
  if (value instanceof DocumentReference) {
    return {
      __fsType: "DocumentReference",
      path: value.path,
    };
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return {
      __fsType: "Bytes",
      base64: Buffer.from(value).toString("base64"),
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => serializeFirestoreValue(item));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = serializeFirestoreValue(v);
      }
    }
    return out;
  }
  return value;
}

async function mapInChunks<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  for (let i = 0; i < items.length; i += concurrency) {
    const chunk = items.slice(i, i + concurrency);
    const chunkResults = await Promise.all(chunk.map((item) => fn(item)));
    for (let j = 0; j < chunkResults.length; j++) {
      results[i + j] = chunkResults[j];
    }
  }
  return results;
}

async function readSubcollectionsReadonly(
  docRef: DocumentReference<DocumentData>,
  relativePath: string,
  collectionCounts: Record<string, number>,
  colKeyPrefix: string
): Promise<Record<string, ExportedDocumentNode[]>> {
  const cols = await docRef.listCollections();
  cols.sort((a, b) => a.id.localeCompare(b.id));
  const subcollections: Record<string, ExportedDocumentNode[]> = {};

  for (const col of cols) {
    const colKey = colKeyPrefix ? `${colKeyPrefix}/*/${col.id}` : col.id;
    const [colSnap, listedRefs] = await Promise.all([col.get(), col.listDocuments()]);

    const dataById = new Map<string, Record<string, unknown>>();
    for (const d of colSnap.docs) {
      dataById.set(d.id, serializeFirestoreValue(d.data()) as Record<string, unknown>);
    }

    const refById = new Map<string, DocumentReference<DocumentData>>();
    for (const r of listedRefs) {
      refById.set(r.id, r);
    }
    for (const d of colSnap.docs) {
      if (!refById.has(d.id)) {
        refById.set(d.id, d.ref);
      }
    }

    const sortedIds = Array.from(refById.keys()).sort((a, b) => a.localeCompare(b));
    collectionCounts[colKey] = (collectionCounts[colKey] || 0) + dataById.size;

    const nodes = await mapInChunks(sortedIds, 25, async (id) => {
      const childRef = refById.get(id)!;
      const childRel = relativePath ? `${relativePath}/${col.id}/${id}` : `${col.id}/${id}`;
      const childData = dataById.get(id) ?? null;
      const childSubs = await readSubcollectionsReadonly(
        childRef,
        childRel,
        collectionCounts,
        colKey
      );
      return {
        id,
        relativePath: childRel,
        exists: childData !== null,
        data: childData,
        subcollections: childSubs,
      };
    });

    subcollections[col.id] = nodes;
  }

  return subcollections;
}

async function readDocTreeReadonly(
  docRef: DocumentReference<DocumentData>,
  relativePath: string,
  collectionCounts: Record<string, number>,
  colKeyPrefix: string
): Promise<ExportedDocumentNode> {
  const [snap, subcollections] = await Promise.all([
    docRef.get(),
    readSubcollectionsReadonly(docRef, relativePath, collectionCounts, colKeyPrefix),
  ]);
  const data = snap.exists ? (serializeFirestoreValue(snap.data()) as Record<string, unknown>) : null;

  return {
    id: docRef.id,
    relativePath,
    exists: snap.exists,
    data,
    subcollections,
  };
}

export async function exportTenantReadonly(options?: {
  serviceAccountPath?: string;
  tenantId?: string;
  outputPath?: string;
  expectedProjectId?: string;
}): Promise<TenantReadonlyBackup> {
  const saPath = path.resolve(process.cwd(), options?.serviceAccountPath || "service-account.json");
  if (!fs.existsSync(saPath)) {
    throw new Error(`Clé de service introuvable pour export lecture seule : ${saPath}`);
  }

  const parsedSa = JSON.parse(fs.readFileSync(saPath, "utf8")) as Record<string, unknown>;
  const projectId = typeof parsedSa.project_id === "string" ? parsedSa.project_id : "";
  if (!projectId) {
    throw new Error("project_id manquant dans le fichier service-account.");
  }
  if (options?.expectedProjectId && projectId !== options.expectedProjectId) {
    throw new Error(
      `Projet inattendu pour export lecture seule : attendu '${options.expectedProjectId}', reçu '${projectId}'.`
    );
  }

  const tenantId = (options?.tenantId || "okalodge").trim();
  const outputPath = path.resolve(options?.outputPath || DEFAULT_BACKUP_PATH);
  const appName = `readonly-export-${projectId}-${Date.now()}`;

  let app: App | undefined;
  try {
    const existing = getApps().find((a) => a.name === appName);
    app = existing ?? initializeApp({ credential: cert(parsedSa as any) }, appName);
    const db = getFirestore(app);

    const collectionCounts: Record<string, number> = {};
    const rootRef = db.doc(`tenants/${tenantId}`);
    const root = await readDocTreeReadonly(rootRef, "", collectionCounts, "");

    const totalDocs =
      (root.exists ? 1 : 0) +
      Object.values(collectionCounts).reduce((acc, n) => acc + n, 0);

    const backup: TenantReadonlyBackup = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      sourceProjectId: projectId,
      tenantId,
      collectionCounts,
      totalDocs,
      root,
    };

    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, JSON.stringify(backup, null, 2), "utf8");
    return backup;
  } finally {
    if (app) {
      await deleteApp(app).catch(() => {});
    }
  }
}

async function runCli() {
  const parsed = parseCliArgs(process.argv.slice(2));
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
    expectedProjectId: parsed.project || "resi-pro",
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

const isMain =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  runCli().catch((err) => {
    console.error("❌ Échec export lecture seule :", err?.message || err);
    process.exit(1);
  });
}
