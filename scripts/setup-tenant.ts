import { initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import * as dotenv from "dotenv";
import { requireScriptGuard, resolveProvisionPassword } from "./_guard";

dotenv.config();

const guard = requireScriptGuard({ scriptName: "setup-tenant" });

try {
  if (guard.isEmulator) {
    initializeApp({ projectId: guard.projectId });
  } else {
    initializeApp({ credential: cert((guard.serviceAccount ?? "./service-account.json") as any) });
  }
} catch {}

const auth = getAuth();
const db = getFirestore();

const tenantsToProvision = [
  {
    id: "okalodge",
    nom: "Oka Forest Lodge",
    logoUrl: "/assets/logo-oka.jpg",
    theme: { primary: "#6E8EF5", secondary: "#94D3AC" },
    invoicePrefix: "OKA",
    modules: { hebergement: true, restaurant: true, stock: true, fichesTechniques: false, analyseEcarts: false },
    adminEmail: "admin@okalodge.mg",
  },
  {
    id: "kanana",
    nom: "Kanana Camp",
    logoUrl: "",
    theme: { primary: "#8e44ad", secondary: "#f39c12" },
    invoicePrefix: "KAN",
    modules: { hebergement: true, restaurant: true, stock: true, fichesTechniques: true, analyseEcarts: true, rhPlanningPaie: true },
    adminEmail: "admin@kanana.mg",
  },
];

async function run() {
  console.log(`🚀 Provisionnement des locataires sur '${guard.projectId}'...`);
  let errors = 0;

  const superAdminEmail = process.env.SUPERADMIN_EMAIL;
  if (superAdminEmail) {
    try {
      const saRecord = await auth.createUser({
        email: superAdminEmail,
        password: resolveProvisionPassword("SUPERADMIN_INITIAL_PASSWORD"),
        displayName: "Super Admin",
      });
      await auth.setCustomUserClaims(saRecord.uid, { superAdmin: true });
      console.log(`✅ Super Admin créé : ${superAdminEmail} (mot de passe non journalisé).`);
    } catch (e: any) {
      if (e.code === "auth/email-already-exists") {
        console.log(`ℹ️ Super Admin ${superAdminEmail} existe déjà (mot de passe conservé).`);
      } else {
        throw e;
      }
    }
  }

  for (const t of tenantsToProvision) {
    console.log(`\n⏳ Provisionnement de ${t.id}...`);

    await db.doc(`tenants/${t.id}/publicConfig/main`).set({
      nom: t.nom,
      logoUrl: t.logoUrl,
      theme: t.theme,
    });

    await db.doc(`tenants/${t.id}/config/main`).set({
      modules: t.modules,
      invoicePrefix: t.invoicePrefix,
      breakfastPrice: 15000,
      eventRatePerPerson: 15000,
      hebergementTypes: ["standard", "suite", "familiale"],
      menuCategories: [
        { id: "entrees", label: "Entrées", type: "nourriture" },
        { id: "plats", label: "Plats", type: "nourriture" },
        { id: "desserts", label: "Desserts", type: "nourriture" },
        { id: "boissons", label: "Boissons", type: "boisson" },
      ],
    });
    console.log(`✅ Base de données Firestore configurée pour ${t.id}.`);

    let uid = "";
    try {
      const user = await auth.createUser({
        email: t.adminEmail,
        password: resolveProvisionPassword("SEED_DEFAULT_PASSWORD"),
        displayName: `Admin ${t.nom}`,
      });
      await auth.setCustomUserClaims(user.uid, { tenantId: t.id, role: "admin" });
      uid = user.uid;
      console.log(`✅ Compte Administrateur créé : ${t.adminEmail} (mot de passe non journalisé).`);
    } catch (e: any) {
      if (e.code === "auth/email-already-exists") {
        const user = await auth.getUserByEmail(t.adminEmail);
        const existingTenant = user.customClaims?.tenantId as string | undefined;
        if (existingTenant && existingTenant !== t.id) {
          console.error(`❌ Conflit multi-tenant : ${t.adminEmail} appartient déjà à '${existingTenant}'.`);
          errors++;
          continue;
        }
        uid = user.uid;
        console.log(`ℹ️ Le compte ${t.adminEmail} existe déjà (UID conservé).`);
      } else {
        errors++;
        console.error(`❌ Erreur création compte ${t.adminEmail}:`, e);
      }
    }

    if (uid) {
      await db.collection(`tenants/${t.id}/utilisateurs`).doc(uid).set({
        nom: `Admin ${t.nom}`,
        login: t.adminEmail,
        role: "admin",
        statut: "Actif",
      });
      console.log(`✅ Profil Firestore créé pour ${t.adminEmail}`);
    }
  }

  if (errors > 0) {
    console.error(`❌ Provisionnement terminé avec ${errors} erreur(s)/conflit(s).`);
    process.exit(1);
  }

  console.log("\n🎉 Provisionnement terminé avec succès !");
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
