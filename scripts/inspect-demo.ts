import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import * as dotenv from "dotenv";

dotenv.config();
initializeApp({ credential: cert("./service-account.json") });
const db = getFirestore();

const PII_KEYS = new Set([
  "email",
  "telephone",
  "tel",
  "nom",
  "prenom",
  "clientNom",
  "employeNom",
  "rib",
  "mvola",
  "numeroMobile",
  "nomCompte",
  "nomCompteMvola",
  "cin",
  "adresse",
  "clientAdresse",
  "clientEmail",
  "clientTelephone",
  "login",
]);

function summarizeWithoutPii(obj: Record<string, unknown> | undefined) {
  if (!obj) return {};
  const summary: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (PII_KEYS.has(k)) {
      summary[k] = "[MASQUÉ]";
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      summary[k] = `{keys:${Object.keys(v as Record<string, unknown>).join(",")}}`;
    } else {
      summary[k] = v;
    }
  }
  return summary;
}

async function inspectDemo() {
  const tenantId = "demo";
  console.log(`=== Inspecting tenant: ${tenantId} (sortie sans PII) ===`);
  
  const configDoc = await db.doc(`tenants/${tenantId}/config/main`).get();
  console.log("Config main exists:", configDoc.exists);
  if (configDoc.exists) {
    console.log("Config summary:", JSON.stringify(summarizeWithoutPii(configDoc.data()), null, 2));
  }
  
  const publicConfigDoc = await db.doc(`tenants/${tenantId}/publicConfig/main`).get();
  console.log("Public config exists:", publicConfigDoc.exists);
  if (publicConfigDoc.exists) {
    console.log("Public Config keys:", Object.keys(publicConfigDoc.data() || {}).sort().join(", "));
  }

  const collections = [
    "chambres",
    "clients",
    "reservations",
    "tables",
    "menu",
    "fiches-techniques",
    "commandes",
    "factures",
    "paiements",
    "stock",
    "mouvements-stock",
    "ecarts-inventaire",
    "utilisateurs",
    "employes",
    "planning_shifts",
    "pointages",
    "avances_salaire",
    "bulletins_paie",
    "evenements"
  ];

  for (const col of collections) {
    const snap = await db.collection(`tenants/${tenantId}/${col}`).get();
    console.log(`- Collection '${col}': ${snap.size} documents`);
    if (snap.size > 0) {
      const sampleKeys = Object.keys(snap.docs[0].data() || {}).sort().join(", ");
      console.log(`   Schéma exemple [${snap.docs[0].id}]: clés=[${sampleKeys}]`);
    }
  }

  process.exit(0);
}

inspectDemo().catch(console.error);
