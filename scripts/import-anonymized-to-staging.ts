import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import * as dotenv from "dotenv";
import { parseCliArgs, validateScriptGuard, ScriptGuardError } from "./_guard";

dotenv.config();

export interface NormalizedExportCollections {
  chambres: Record<string, any>[];
  clients: Record<string, any>[];
  commandes: Record<string, any>[];
  evenements: Record<string, any>[];
  factures: Record<string, any>[];
  menu: Record<string, any>[];
  reservations: Record<string, any>[];
  stock: Record<string, any>[];
  tables: Record<string, any>[];
  utilisateurs: Record<string, any>[];
  "fiches-techniques"?: Record<string, any>[];
  employes?: Record<string, any>[];
  avances_salaire?: Record<string, any>[];
  bulletins_paie?: Record<string, any>[];
  publicConfig?: Record<string, any>[];
  config?: Record<string, any>[];
}

function toRecordList(raw: unknown): Record<string, any>[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.filter((item): item is Record<string, any> => Boolean(item && typeof item === "object"));
  }
  if (typeof raw === "object") {
    return Object.entries(raw as Record<string, any>)
      .filter(([, value]) => Boolean(value && typeof value === "object"))
      .map(([key, value]) => ({ id: (value as any).id || key, ...(value as Record<string, any>) }));
  }
  return [];
}

/**
 * Anonymise toutes les PII (noms, téléphones, emails, adresses, CIN, NIF/STAT, salaires)
 * tout en préservant strictement la topologie legacy d'Oka Lodge (ex: chambreId seul sans stays,
 * factures sans typeDocument, produits stock sans stockTheorique, utilisateurs sans statut).
 */
export function anonymizeExportDataset(rawInput: Record<string, any>): NormalizedExportCollections {
  const source = (rawInput && typeof rawInput.collections === "object" ? rawInput.collections : rawInput) || {};

  const rawClients = toRecordList(source.clients);
  const clientNameById = new Map<string, string>();
  const clients = rawClients.map((c, idx) => {
    const n = idx + 1;
    const anonName = `Client Anonyme #${n}`;
    if (c.id) clientNameById.set(String(c.id), anonName);
    const out: Record<string, any> = { ...c, nom: anonName };
    if ("telephone" in c && c.telephone) out.telephone = `+261 34 00 000 ${String(n).padStart(2, "0")}`;
    if ("email" in c && c.email) out.email = `client.${n}@staging.invalid`;
    if ("adresse" in c && c.adresse) out.adresse = `Adresse Staging #${n}`;
    if ("agenceVoyage" in c && c.agenceVoyage) out.agenceVoyage = `Agence Staging #${n}`;
    if ("reference" in c && c.reference) out.reference = `REF-STAGING-${n}`;
    return out;
  });

  const rawUsers = toRecordList(source.utilisateurs);
  const utilisateurs = rawUsers.map((u, idx) => {
    const n = idx + 1;
    const roleTag = String(u.role || "staff").toLowerCase().replace(/[^a-z0-9_]/g, "");
    const out: Record<string, any> = {
      ...u,
      nom: `Staff Staging #${n}`,
      login: `staff.${n}.${roleTag}@staging.invalid`,
    };
    return out;
  });

  const rawReservations = toRecordList(source.reservations);
  const reservations = rawReservations.map((r, idx) => {
    const out: Record<string, any> = { ...r };
    if ("clientNom" in r && r.clientNom) {
      out.clientNom = (r.clientId && clientNameById.get(String(r.clientId))) || `Client Anonyme #${idx + 1}`;
    }
    if ("notes" in r && r.notes) out.notes = "Note anonymisée (staging)";
    if ("createdBy" in r && r.createdBy) out.createdBy = "staff.staging@staging.invalid";
    if ("updatedBy" in r && r.updatedBy) out.updatedBy = "staff.staging@staging.invalid";
    return out;
  });

  const rawFactures = toRecordList(source.factures);
  const factures = rawFactures.map((f, idx) => {
    const n = idx + 1;
    const out: Record<string, any> = {
      ...f,
      clientNom: (f.clientId && clientNameById.get(String(f.clientId))) || `Client Facturé #${n}`,
    };
    if ("clientTelephone" in f && f.clientTelephone) out.clientTelephone = `+261 34 00 000 ${String(n).padStart(2, "0")}`;
    if ("clientEmail" in f && f.clientEmail) out.clientEmail = `facture.${n}@staging.invalid`;
    if ("clientAdresse" in f && f.clientAdresse) out.clientAdresse = `Adresse Facture #${n}`;
    if ("agenceVoyage" in f && f.agenceVoyage) out.agenceVoyage = `Agence Staging #${n}`;
    if ("notes" in f && f.notes) out.notes = "Note facture anonymisée (staging)";
    if ("createdBy" in f && f.createdBy) out.createdBy = "staff.staging@staging.invalid";
    if (Array.isArray(f.lignes)) {
      out.lignes = f.lignes.map((l: any) => {
        if (!l || typeof l !== "object") return l;
        const lineCopy = { ...l };
        if ("noteSpeciale" in lineCopy && lineCopy.noteSpeciale) {
          lineCopy.noteSpeciale = "Note anonymisée";
        }
        return lineCopy;
      });
    }
    return out;
  });

  const rawEvenements = toRecordList(source.evenements);
  const evenements = rawEvenements.map((ev, idx) => {
    const out: Record<string, any> = { ...ev };
    if ("contact" in ev && ev.contact) out.contact = `Contact Anonyme #${idx + 1}`;
    if ("notes" in ev && ev.notes) out.notes = "Détail événement anonymisé";
    return out;
  });

  // Préserve le schéma legacy stockProduits -> stock sans inventer stockTheorique ou prixUnitaire
  const rawStock = toRecordList(source.stock ?? source.stockProduits);
  const stock = rawStock.map((s) => ({ ...s }));

  const result: NormalizedExportCollections = {
    chambres: toRecordList(source.chambres),
    clients,
    commandes: toRecordList(source.commandes),
    evenements,
    factures,
    menu: toRecordList(source.menu),
    reservations,
    stock,
    tables: toRecordList(source.tables),
    utilisateurs,
  };

  if (source["fiches-techniques"]) {
    result["fiches-techniques"] = toRecordList(source["fiches-techniques"]);
  }

  if (source.employes) {
    result.employes = toRecordList(source.employes).map((emp, idx) => {
      const n = idx + 1;
      const out: Record<string, any> = {
        ...emp,
        nom: "EMPLOYE",
        prenom: `Staging #${n}`,
        salaireBase: 500000,
      };
      if ("tauxHoraire" in emp) out.tauxHoraire = 2885;
      if ("telephone" in emp && emp.telephone) out.telephone = `+261 34 00 001 ${String(n).padStart(2, "0")}`;
      if ("email" in emp && emp.email) out.email = `employe.${n}@staging.invalid`;
      if ("adresse" in emp && emp.adresse) out.adresse = `Adresse Employé #${n}`;
      if ("cin" in emp && emp.cin) out.cin = `000000000${String(n).padStart(3, "0")}`;
      if ("cnapsNumber" in emp && emp.cnapsNumber) out.cnapsNumber = `CNAPS-STAGING-${n}`;
      if ("ostieNumber" in emp && emp.ostieNumber) out.ostieNumber = `OSTIE-STAGING-${n}`;
      return out;
    });
  }

  if (source.avances_salaire) {
    result.avances_salaire = toRecordList(source.avances_salaire).map((av, idx) => ({
      ...av,
      employeNom: `EMPLOYE Staging #${idx + 1}`,
      montant: 50000,
      motif: "Motif anonymisé",
      ...(av.referencePaiement ? { referencePaiement: `REF-STG-${idx + 1}` } : {}),
    }));
  }

  if (source.bulletins_paie) {
    result.bulletins_paie = toRecordList(source.bulletins_paie).map((b, idx) => ({
      ...b,
      employeNom: `EMPLOYE Staging #${idx + 1}`,
      salaireBase: 500000,
      montantHeuresSup: 0,
      totalPrimes: 0,
      salaireBrut: 500000,
      totalCotisationsSalariales: 10000,
      irsa: 15000,
      avancesDeduites: 0,
      totalRetenues: 25000,
      salaireNet: 475000,
      ...(b.detailsPaiement ? { detailsPaiement: "Compte anonymisé (staging)" } : {}),
    }));
  }

  for (const cfgKey of ["publicConfig", "config"] as const) {
    if (source[cfgKey]) {
      result[cfgKey] = toRecordList(source[cfgKey]).map((cfg) => {
        const out: Record<string, any> = { ...cfg };
        if ("nif" in cfg && cfg.nif) out.nif = "0000000000-STAGING";
        if ("stat" in cfg && cfg.stat) out.stat = "000000000000-STAGING";
        if ("rcs" in cfg && cfg.rcs) out.rcs = "RCS-STAGING";
        if ("rib" in cfg && cfg.rib) out.rib = "00000 00000 00000000000 00";
        if ("nomCompte" in cfg && cfg.nomCompte) out.nomCompte = "Titulaire Staging";
        if ("mvola" in cfg && cfg.mvola) out.mvola = "034 00 000 00";
        if ("nomCompteMvola" in cfg && cfg.nomCompteMvola) out.nomCompteMvola = "Compte Staging";
        if ("telephone" in cfg && cfg.telephone) out.telephone = "+261 34 00 000 00";
        if ("email" in cfg && cfg.email) out.email = "contact@staging.invalid";
        if ("adresse" in cfg && cfg.adresse) out.adresse = "Adresse Établissement Staging";
        return out;
      });
    }
  }

  return result;
}

export function validateStagingImportArgs(
  argv: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd()
) {
  const parsed = parseCliArgs(argv);
  const inputPath = typeof parsed.extras.input === "string" ? parsed.extras.input.trim() : "";
  if (!inputPath) {
    throw new ScriptGuardError("Flag obligatoire manquant : --input=<chemin_export_json>", "MISSING_INPUT");
  }

  const tenantId =
    typeof parsed.extras.tenant === "string" && parsed.extras.tenant.trim()
      ? parsed.extras.tenant.trim()
      : "okalodge-staging";

  const isFirestoreEmulator = Boolean(env.FIRESTORE_EMULATOR_HOST);
  const guard = validateScriptGuard({
    argv,
    env,
    cwd,
    allowedProjects: isFirestoreEmulator ? null : ["reshpro-staging"],
    requireCredentialMatch: !isFirestoreEmulator,
    scriptName: "import-anonymized-to-staging",
  });

  return {
    ...guard,
    inputPath: path.resolve(cwd, inputPath),
    tenantId,
  };
}

async function runCli() {
  let config;
  try {
    config = validateStagingImportArgs();
  } catch (err: any) {
    console.error(`❌ ${err?.message || err}`);
    process.exit(1);
  }

  if (!fs.existsSync(config.inputPath)) {
    console.error(`❌ Fichier d'export local introuvable : ${config.inputPath}`);
    process.exit(1);
  }

  const rawJson = JSON.parse(fs.readFileSync(config.inputPath, "utf8"));
  const anonymized = anonymizeExportDataset(rawJson);

  try {
    if (config.isEmulator) {
      initializeApp({ projectId: config.projectId });
    } else {
      initializeApp({ credential: cert((config.serviceAccount ?? "./service-account.json") as any) });
    }
  } catch {}

  const db = getFirestore();
  const basePath = `tenants/${config.tenantId}`;

  await db.doc(basePath).set(
    {
      createdAt: new Date().toISOString(),
      environment: config.isEmulator ? "emulator" : "staging",
      anonymizedImport: true,
    },
    { merge: true }
  );

  let totalDocs = 0;
  for (const [collectionName, docs] of Object.entries(anonymized)) {
    if (!Array.isArray(docs) || docs.length === 0) continue;
    const batch = db.batch();
    for (const item of docs) {
      const docId = String(item.id || db.collection(`${basePath}/${collectionName}`).doc().id);
      const ref = db.collection(`${basePath}/${collectionName}`).doc(docId);
      batch.set(ref, { ...item, id: docId, tenantId: config.tenantId }, { merge: true });
      totalDocs++;
    }
    await batch.commit();
  }

  console.log(
    `✅ Import anonymisé terminé vers '${config.projectId}' (${basePath}) : ${totalDocs} document(s) importé(s).`
  );
  process.exit(0);
}

const isMain =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  runCli().catch((err) => {
    console.error("❌ Échec import anonymisé staging :", err);
    process.exit(1);
  });
}
