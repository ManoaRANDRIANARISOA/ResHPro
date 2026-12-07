import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "firebase/auth";
import * as dotenv from "dotenv";
import { requireScriptGuard } from "./_guard";

dotenv.config();

const guard = requireScriptGuard({
  scriptName: "test-login",
  requireCredentialMatch: false,
});

const email = process.env.TEST_LOGIN_EMAIL;
const password = process.env.TEST_LOGIN_PASSWORD;

if (!email || !password) {
  console.error("❌ Variables d'environnement TEST_LOGIN_EMAIL et TEST_LOGIN_PASSWORD requises.");
  process.exit(1);
}

const firebaseConfig = {
  apiKey: process.env.VITE_FIREBASE_API_KEY || (guard.isEmulator ? "demo-api-key" : undefined),
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: guard.projectId,
  storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
}

async function testLogin() {
  try {
    const userCredential = await signInWithEmailAndPassword(auth, email!, password!);
    console.log("✅ Success! Logged in as:", userCredential.user.email);
  } catch (error: any) {
    console.error("❌ Login failed:", error.code, error.message);
    process.exit(1);
  }
  process.exit(0);
}

testLogin();
