import { initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import * as dotenv from "dotenv";
import { requireScriptGuard, resolveProvisionPassword } from "./_guard";

dotenv.config();

const guard = requireScriptGuard({ scriptName: "setup-auth" });

try {
  if (guard.isEmulator) {
    initializeApp({ projectId: guard.projectId });
  } else {
    initializeApp({ credential: cert((guard.serviceAccount ?? "./service-account.json") as any) });
  }
} catch {}

const auth = getAuth();

interface ProvisionUserSpec {
  email: string;
  displayName: string;
  claims: { tenantId?: string; role?: string; superAdmin?: boolean };
  passwordEnv?: string;
}

const usersToCreate: ProvisionUserSpec[] = [
  {
    email: process.env.SUPERADMIN_EMAIL || "superadmin@resipro.invalid",
    displayName: "Super Admin",
    claims: { superAdmin: true },
    passwordEnv: "SUPERADMIN_INITIAL_PASSWORD",
  },
  // Oka Lodge Users
  { email: "admin@okalodge.mg", displayName: "Oka Admin", claims: { tenantId: "okalodge", role: "admin" } },
  { email: "reception@okalodge.mg", displayName: "Oka Reception", claims: { tenantId: "okalodge", role: "reception" } },
  { email: "chef.salle@okalodge.mg", displayName: "Oka Chef Salle", claims: { tenantId: "okalodge", role: "chef_salle" } },
  { email: "serveur@okalodge.mg", displayName: "Oka Serveur", claims: { tenantId: "okalodge", role: "serveur" } },
  { email: "cuisine@okalodge.mg", displayName: "Oka Cuisine", claims: { tenantId: "okalodge", role: "cuisine" } },
  { email: "bar@okalodge.mg", displayName: "Oka Bar", claims: { tenantId: "okalodge", role: "bar" } },
  { email: "comptoir@okalodge.mg", displayName: "Oka Comptoir", claims: { tenantId: "okalodge", role: "comptoir" } },
  { email: "economat@okalodge.mg", displayName: "Oka Economat", claims: { tenantId: "okalodge", role: "economat" } },
  { email: "comptable@okalodge.mg", displayName: "Oka Comptable", claims: { tenantId: "okalodge", role: "comptable" } },
  { email: "direction@okalodge.mg", displayName: "Oka Direction", claims: { tenantId: "okalodge", role: "direction" } },
  { email: "dircom@okalodge.mg", displayName: "Oka DirCom", claims: { tenantId: "okalodge", role: "dircom" } },
  // Kanana Users
  { email: "admin@kanana.mg", displayName: "Kanana Admin", claims: { tenantId: "kanana", role: "admin" } },
  { email: "reception@kanana.mg", displayName: "Kanana Reception", claims: { tenantId: "kanana", role: "reception" } },
];

async function setupAuth() {
  console.log(`Starting Firebase Auth provisioning on '${guard.projectId}'...`);
  let conflictsOrErrors = 0;

  for (const user of usersToCreate) {
    try {
      let userRecord;
      try {
        userRecord = await auth.getUserByEmail(user.email);
        const existingTenant = userRecord.customClaims?.tenantId as string | undefined;
        if (user.claims.tenantId && existingTenant && existingTenant !== user.claims.tenantId) {
          console.error(
            `❌ Conflit multi-tenant : ${user.email} appartient déjà à '${existingTenant}' (cible '${user.claims.tenantId}').`
          );
          conflictsOrErrors++;
          continue;
        }
        // Ne jamais écraser le mot de passe d'un utilisateur existant
        console.log(`ℹ️ User ${user.email} already exists; updating claims only.`);
      } catch (err: any) {
        if (err.code === "auth/user-not-found") {
          const initialPassword = resolveProvisionPassword(user.passwordEnv || "SEED_DEFAULT_PASSWORD");
          userRecord = await auth.createUser({
            email: user.email,
            password: initialPassword,
            displayName: user.displayName,
          });
          console.log(`➕ Created user ${user.email} (mot de passe initial non journalisé).`);
        } else {
          throw err;
        }
      }

      await auth.setCustomUserClaims(userRecord.uid, user.claims);
      console.log(`✅ Claims synchronisés pour ${user.email}:`, user.claims);
    } catch (error) {
      conflictsOrErrors++;
      console.error(`❌ Error provisioning ${user.email}:`, error);
    }
  }

  if (conflictsOrErrors > 0) {
    console.error(`❌ Provisioning terminé avec ${conflictsOrErrors} erreur(s)/conflit(s).`);
    process.exit(1);
  }

  console.log("Provisioning complete!");
  process.exit(0);
}

setupAuth().catch((err) => {
  console.error(err);
  process.exit(1);
});
