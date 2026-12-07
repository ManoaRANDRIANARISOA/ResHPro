import { initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import * as dotenv from "dotenv";
import { requireScriptGuard, resolveProvisionPassword } from "./_guard";

dotenv.config();

const guard = requireScriptGuard({ scriptName: "setup-demo-user" });

try {
  if (guard.isEmulator) {
    initializeApp({ projectId: guard.projectId });
  } else {
    initializeApp({ credential: cert((guard.serviceAccount ?? "./service-account.json") as any) });
  }
} catch {}

const auth = getAuth();

async function run() {
  const adminEmail = process.env.DEMO_ADMIN_EMAIL || "admin@demo.mg";
  const tenantId = "demo";

  try {
    const initialPassword = resolveProvisionPassword("SEED_DEFAULT_PASSWORD");
    const user = await auth.createUser({
      email: adminEmail,
      password: initialPassword,
      displayName: "Admin Demo",
    });
    await auth.setCustomUserClaims(user.uid, { tenantId, role: "admin" });
    console.log(`✅ Compte Administrateur créé pour demo : ${adminEmail} (mot de passe non journalisé).`);
  } catch (e: any) {
    if (e.code === "auth/email-already-exists") {
      const existingUser = await auth.getUserByEmail(adminEmail);
      const existingTenant = existingUser.customClaims?.tenantId as string | undefined;
      if (existingTenant && existingTenant !== tenantId) {
        console.error(`❌ Conflit multi-tenant : ${adminEmail} appartient déjà à '${existingTenant}'.`);
        process.exit(1);
      }
      await auth.setCustomUserClaims(existingUser.uid, { tenantId, role: "admin" });
      console.log(`ℹ️ Le compte ${adminEmail} existe déjà : claims vérifiés sans modifier le mot de passe.`);
    } else {
      console.error(`❌ Erreur création compte ${adminEmail}:`, e);
      process.exit(1);
    }
  }
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
