import { initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import * as dotenv from "dotenv";
import { requireScriptGuard, resolveProvisionPassword } from "./_guard";

dotenv.config();

const guard = requireScriptGuard({ scriptName: "sync-auth-users" });

try {
  if (guard.isEmulator) {
    initializeApp({ projectId: guard.projectId });
  } else {
    initializeApp({ credential: cert((guard.serviceAccount ?? "./service-account.json") as any) });
  }
} catch {}

const auth = getAuth();
const db = getFirestore();

async function syncTenantUsers(tenantId: string): Promise<number> {
  console.log(`\n🔄 Synchronisation des utilisateurs du tenant '${tenantId}'...`);
  const snap = await db.collection(`tenants/${tenantId}/utilisateurs`).get();
  let errors = 0;

  for (const docSnap of snap.docs) {
    const data = docSnap.data();
    const email = (data.login || "").trim().toLowerCase();
    const role = data.role;

    if (!email) continue;
    if (!role || typeof role !== "string") {
      console.error(`❌ Rôle manquant pour l'utilisateur ${email} dans '${tenantId}' : synchronisation ignorée.`);
      errors++;
      continue;
    }

    const nom = data.nom || email;

    try {
      const authUser = await auth.getUserByEmail(email);
      const existingTenant = authUser.customClaims?.tenantId as string | undefined;
      if (existingTenant && existingTenant !== tenantId) {
        console.error(
          `❌ Conflit critique : ${email} (UID: ${authUser.uid}) est déjà rattaché au tenant '${existingTenant}' (refus de réaffectation vers '${tenantId}').`
        );
        errors++;
        continue;
      }
      if (authUser.customClaims?.superAdmin) {
        console.error(`❌ Conflit critique : ${email} est Super Admin, refus d'écrasement de claims par tenant '${tenantId}'.`);
        errors++;
        continue;
      }

      console.log(`ℹ️ Utilisateur Auth ${email} existant (UID: ${authUser.uid}) — mise à jour des claims sans modifier le mot de passe.`);
      await auth.setCustomUserClaims(authUser.uid, { tenantId, role });
    } catch (e: any) {
      if (e.code === "auth/user-not-found") {
        const initialPassword = resolveProvisionPassword("SEED_DEFAULT_PASSWORD");
        const created = await auth.createUser({
          email,
          password: initialPassword,
          displayName: nom,
        });
        await auth.setCustomUserClaims(created.uid, { tenantId, role });
        console.log(`✅ Compte Auth créé pour ${email} (rôle ${role}, mot de passe initial non journalisé).`);
      } else {
        errors++;
        console.error(`❌ Erreur pour ${email}:`, e);
      }
    }
  }

  return errors;
}

async function run() {
  const targetsRaw = guard.extras.tenants;
  const targets =
    typeof targetsRaw === "string" && targetsRaw.trim()
      ? targetsRaw.split(",").map((s) => s.trim()).filter(Boolean)
      : ["demo", "kanana", "okalodge"];

  let totalErrors = 0;
  for (const tenantId of targets) {
    totalErrors += await syncTenantUsers(tenantId);
  }

  if (totalErrors > 0) {
    console.error(`❌ Synchronisation interrompue avec ${totalErrors} conflit(s)/erreur(s).`);
    process.exit(1);
  }

  console.log("\n🎉 Synchronisation terminée !");
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
