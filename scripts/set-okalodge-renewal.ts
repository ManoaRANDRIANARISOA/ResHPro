import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import * as dotenv from "dotenv";
import { requireScriptGuard } from "./_guard";

dotenv.config();

const guard = requireScriptGuard({ scriptName: "set-okalodge-renewal" });

try {
  if (guard.isEmulator) {
    initializeApp({ projectId: guard.projectId });
  } else {
    initializeApp({ credential: cert((guard.serviceAccount ?? "./service-account.json") as any) });
  }
} catch {}

const db = getFirestore();

async function run() {
  console.log("Lecture de l'abonnement actuel de Oka Forest Lodge...");
  const pubRef = db.doc("tenants/okalodge/publicConfig/main");
  const privRef = db.doc("tenants/okalodge/config/main");

  const pubSnap = await pubRef.get();
  const privSnap = await privRef.get();

  const currentPub = pubSnap.data()?.subscription || {};
  const currentPriv = privSnap.data()?.subscription || {};

  console.log("Abonnement actuel (public):", currentPub);
  console.log("Abonnement actuel (privé):", currentPriv);

  const updatedSub = {
    ...currentPub,
    status: "active",
    endDate: "2026-11-20",
    suspendedReason: FieldValue.delete(),
    contactCommercial: currentPub.contactCommercial || {
      telephone: "034 71 517 89",
      email: "man.wrk@gmail.com",
      nom: "Service Commercial ResiPro",
    },
    notes: "Abonnement renouvelé jusqu'au 20/11/2026",
  };

  console.log("Mise à jour avec la nouvelle date d'expiration: 2026-11-20...");
  await pubRef.set({ subscription: updatedSub }, { merge: true });
  await privRef.set({ subscription: updatedSub }, { merge: true });

  const verifyPub = (await pubRef.get()).data()?.subscription;
  const verifyPriv = (await privRef.get()).data()?.subscription;

  console.log("Vérification après mise à jour :");
  console.log("Public subscription:", verifyPub);
  console.log("Private subscription:", verifyPriv);
  console.log("SUCCÈS: Date de renouvellement fixée au 20/11/2026.");
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Erreur:", err);
    process.exit(1);
  });
