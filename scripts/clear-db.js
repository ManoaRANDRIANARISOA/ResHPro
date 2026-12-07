import 'dotenv/config';
import { initializeApp } from "firebase/app";
import { getDatabase, ref, set } from "firebase/database";
import { requireScriptGuard } from "./_guard.mjs";

const guard = requireScriptGuard({
  scriptName: "clear-db",
});

if (!process.env.VITE_FIREBASE_DATABASE_URL) {
  console.error("❌ VITE_FIREBASE_DATABASE_URL manquant (RTDB legacy).");
  process.exit(1);
}

const firebaseConfig = {
  apiKey: process.env.VITE_FIREBASE_API_KEY,
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: guard.projectId,
  storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.VITE_FIREBASE_APP_ID,
  databaseURL: process.env.VITE_FIREBASE_DATABASE_URL
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

// On ne vide QUE les données de type transactions et clients,
// On garde: utilisateurs, userAuth, chambres, tables, menu, parametres
const collectionsToClear = [
  "clients",
  "reservations",
  "commandes",
  "stockProduits",
  "factures",
  "evenements",
  "chambresMaintenance"
];

async function clearDB() {
  console.log(`Démarrage de la purge RTDB sur '${guard.projectId}'...`);
  let failures = 0;

  for (const collection of collectionsToClear) {
    try {
      await set(ref(db, collection), []);
      console.log(`[OK] Table vidée : ${collection}`);
    } catch (e) {
      failures++;
      console.error(`[ERREUR] Impossible de vider la table ${collection}:`, e);
    }
  }

  if (failures > 0) {
    console.error(`❌ Purge incomplète : ${failures} erreur(s).`);
    process.exit(1);
  }

  console.log("✅ Purge terminée avec succès !");
  process.exit(0);
}

clearDB().catch((err) => {
  console.error("❌ Erreur fatale purge RTDB:", err);
  process.exit(1);
});
