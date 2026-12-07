import "dotenv/config";
import { initializeApp } from "firebase/app";
import { getDatabase, ref, set } from "firebase/database";
import { requireScriptGuard } from "./scripts/_guard.mjs";

const guard = requireScriptGuard({
  scriptName: "test-firebase-connection",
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
  measurementId: process.env.VITE_FIREBASE_MEASUREMENT_ID,
  databaseURL: process.env.VITE_FIREBASE_DATABASE_URL
};

console.log(`Initializing Firebase (${guard.projectId})...`);
const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

console.log("Attempting to write to 'test_connection'...");

set(ref(db, "test_connection"), {
  timestamp: Date.now(),
  status: "ok",
  message: "Hello from verification script"
})
.then(() => {
  console.log("✅ SUCCESS: Write operation successful!");
  process.exit(0);
})
.catch((error) => {
  console.error("❌ ERROR: Write operation failed.");
  console.error("Code:", error.code);
  console.error("Message:", error.message);
  process.exit(1);
});
