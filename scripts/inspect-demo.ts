import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import * as dotenv from "dotenv";

dotenv.config();
initializeApp({ credential: cert("./service-account.json") });
const db = getFirestore();

async function inspectDemo() {
  const tenantId = "demo";
  console.log(`=== Inspecting tenant: ${tenantId} ===`);
  
  const configDoc = await db.doc(`tenants/${tenantId}/config/main`).get();
  console.log("Config main exists:", configDoc.exists);
  if (configDoc.exists) console.log("Config:", JSON.stringify(configDoc.data(), null, 2));
  
  const publicConfigDoc = await db.doc(`tenants/${tenantId}/publicConfig/main`).get();
  console.log("Public config exists:", publicConfigDoc.exists);
  if (publicConfigDoc.exists) console.log("Public Config:", JSON.stringify(publicConfigDoc.data(), null, 2));

  const collections = [
    "chambres",
    "clients",
    "reservations",
    "tables",
    "menu",
    "fiches-techniques",
    "commandes",
    "factures",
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
    if (snap.size > 0 && snap.size <= 3) {
      snap.forEach(d => console.log(`   [${d.id}]:`, JSON.stringify(d.data()).slice(0, 150) + "..."));
    } else if (snap.size > 3) {
      console.log(`   Sample [${snap.docs[0].id}]:`, JSON.stringify(snap.docs[0].data()).slice(0, 150) + "...");
    }
  }

  process.exit(0);
}

inspectDemo().catch(console.error);
