import fs from "node:fs";
import path from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

const PROJECT_ID = "reshpro-staging";
let testEnv: RulesTestEnvironment;

function parseEmulatorHost() {
  const raw = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
  const [host, portStr] = raw.split(":");
  return { host, port: Number(portStr) || 8080 };
}

describe("firestore.rules — Isolation multi-tenant & RBAC (C03, ADR-002)", () => {
  beforeAll(async () => {
    const { host, port } = parseEmulatorHost();
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        host,
        port,
        rules: fs.readFileSync(path.resolve(process.cwd(), "firestore.rules"), "utf8"),
      },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, "tenants/tenant-a/publicConfig/main"), {
        nom: "Hotel Alpha",
      });
      await setDoc(doc(db, "tenants/tenant-a/config/main"), {
        nom: "Hotel Alpha",
        invoicePrefix: "ALP",
        subscription: { status: "active", endDate: "2027-01-01", plan: "premium" },
        modules: { hebergement: true, restaurant: true, stock: true, fichesTechniques: true, analyseEcarts: true, iaPredicitions: false, multiSite: false },
        policies: { dircomScope: "all", billingMode: "per_stay" },
      });
      await setDoc(doc(db, "tenants/tenant-a/employes/emp1"), {
        nom: "Salaire Secret",
        salaireBase: 800000,
      });
      await setDoc(doc(db, "tenants/tenant-a/factures/f1"), {
        numero: "ALP-2026-0001",
        totalTTC: 150000,
      });
      await setDoc(doc(db, "tenants/tenant-a/utilisateurs/u-admin"), {
        login: "admin@a.com",
        role: "admin",
      });
      await setDoc(doc(db, "tenants/tenant-a/utilisateurs/u-rec"), {
        login: "rec@a.com",
        role: "reception",
      });
      await setDoc(doc(db, "tenants/tenant-b/factures/fb1"), {
        numero: "BET-2026-0001",
        totalTTC: 99000,
      });
      await setDoc(doc(db, "superadmin/global"), { version: 1 });
    });
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  it("publicConfig lisible sans auth ; admin/direction peuvent modifier infos fiscales hors subscription/modules/policies ; create/delete Super-Admin", async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(anonDb, "tenants/tenant-a/publicConfig/main")));
    await assertFails(
      setDoc(doc(anonDb, "tenants/tenant-a/publicConfig/main"), { nom: "Pirate" }, { merge: true })
    );

    const receptionDb = testEnv
      .authenticatedContext("u-rec", {
        tenantId: "tenant-a",
        role: "reception",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    await assertFails(
      updateDoc(doc(receptionDb, "tenants/tenant-a/publicConfig/main"), { nif: "999" })
    );

    const adminADb = testEnv
      .authenticatedContext("u-admin", {
        tenantId: "tenant-a",
        role: "admin",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    // 1. admin peut mettre à jour nif/mvola dans publicConfig/main (Financier.tsx)
    await assertSucceeds(
      updateDoc(doc(adminADb, "tenants/tenant-a/publicConfig/main"), {
        nif: "1234567890",
        mvola: "034 11 222 33",
      })
    );
    // 2. admin est refusé s'il tente de toucher subscription dans publicConfig/main
    await assertFails(
      updateDoc(doc(adminADb, "tenants/tenant-a/publicConfig/main"), {
        subscription: { status: "active", startDate: "2026-01-01", endDate: "2099-01-01", plan: "premium" },
      })
    );
    await assertFails(
      setDoc(doc(adminADb, "tenants/tenant-a/publicConfig/other"), { nom: "Bypass Create" })
    );

    const superDb = testEnv
      .authenticatedContext("sa-1", { superAdmin: true })
      .firestore();
    await assertSucceeds(
      updateDoc(doc(superDb, "tenants/tenant-a/publicConfig/main"), { nom: "Hotel Alpha Updated" })
    );
  });

  it("resp_hebergement peut mettre à jour hebergementTaxes/hebergementPacks dans config/main mais pas modules ou subscription", async () => {
    const respHebDb = testEnv
      .authenticatedContext("u-heb", {
        tenantId: "tenant-a",
        role: "resp_hebergement",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();

    // 3. resp_hebergement peut mettre à jour hebergementTaxes / hebergementPacks dans config/main (Tarifs.tsx)
    await assertSucceeds(
      setDoc(
        doc(respHebDb, "tenants/tenant-a/config/main"),
        {
          hebergementTaxes: [{ id: "taxe_communale", nom: "Taxe Communale", typeCalcul: "fixe", montant: 4500, actif: true }],
          hebergementPacks: [{ id: "pack_bb", nom: "Bed & Breakfast", typeCalcul: "par_personne_nuit", prix: 25000 }],
        },
        { merge: true }
      )
    );

    // 4. resp_hebergement est refusé s'il tente de modifier modules ou subscription dans config/main
    await assertFails(
      updateDoc(doc(respHebDb, "tenants/tenant-a/config/main"), {
        modules: { hebergement: true, restaurant: true, stock: true, fichesTechniques: true, analyseEcarts: true, rhPlanningPaie: true },
      })
    );
    await assertFails(
      updateDoc(doc(respHebDb, "tenants/tenant-a/config/main"), {
        subscription: { status: "active", startDate: "2026-01-01", endDate: "2099-01-01", plan: "premium" },
      })
    );
  });

  it("interdit la lecture et l'écriture inter-tenant même pour un rôle admin", async () => {
    const adminADb = testEnv
      .authenticatedContext("u-admin", {
        tenantId: "tenant-a",
        role: "admin",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();

    await assertSucceeds(getDoc(doc(adminADb, "tenants/tenant-a/factures/f1")));
    await assertFails(getDoc(doc(adminADb, "tenants/tenant-b/factures/fb1")));
    await assertFails(
      setDoc(doc(adminADb, "tenants/tenant-b/factures/fb2"), { totalTTC: 1 })
    );
  });

  it("refuse à un admin tenant de modifier subscription, modules ou policies dans config/main", async () => {
    const adminADb = testEnv
      .authenticatedContext("u-admin", {
        tenantId: "tenant-a",
        role: "admin",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();

    // Champ non protégé autorisé
    await assertSucceeds(
      updateDoc(doc(adminADb, "tenants/tenant-a/config/main"), { invoicePrefix: "ALP2" })
    );
    // Champs protégés strictement interdits
    await assertFails(
      updateDoc(doc(adminADb, "tenants/tenant-a/config/main"), {
        "subscription.status": "active",
        subscription: { status: "active", startDate: "2026-01-01", endDate: "2099-01-01", plan: "premium" },
      })
    );
    await assertFails(
      updateDoc(doc(adminADb, "tenants/tenant-a/config/main"), {
        modules: { hebergement: true, restaurant: true, stock: true, fichesTechniques: true, analyseEcarts: true, rhPlanningPaie: true },
      })
    );
    await assertFails(
      updateDoc(doc(adminADb, "tenants/tenant-a/config/main"), {
        policies: { dircomScope: "own" },
      })
    );
  });

  it("restreint RH (employes) aux rôles habilités et interdit serveur/cuisine/reception", async () => {
    const serveurDb = testEnv
      .authenticatedContext("u-srv", {
        tenantId: "tenant-a",
        role: "serveur",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    await assertFails(getDoc(doc(serveurDb, "tenants/tenant-a/employes/emp1")));
    await assertFails(
      setDoc(doc(serveurDb, "tenants/tenant-a/employes/emp2"), { nom: "X" })
    );

    const comptableDb = testEnv
      .authenticatedContext("u-compta", {
        tenantId: "tenant-a",
        role: "comptable",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    await assertSucceeds(getDoc(doc(comptableDb, "tenants/tenant-a/employes/emp1")));
  });

  it("refuse factures en écriture aux rôles cuisine/bar/serveur et autorise comptoir/comptable", async () => {
    const cuisineDb = testEnv
      .authenticatedContext("u-cook", {
        tenantId: "tenant-a",
        role: "cuisine",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    await assertFails(
      setDoc(doc(cuisineDb, "tenants/tenant-a/factures/f2"), { totalTTC: 5000 })
    );

    const comptoirDb = testEnv
      .authenticatedContext("u-cash", {
        tenantId: "tenant-a",
        role: "comptoir",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    await assertSucceeds(
      setDoc(doc(comptoirDb, "tenants/tenant-a/factures/f2"), { totalTTC: 5000 })
    );
  });

  it("refuse toute collection inconnue (suppression catch-all) et bloque les tenants expirés ou suspendus", async () => {
    const adminDb = testEnv
      .authenticatedContext("u-admin", {
        tenantId: "tenant-a",
        role: "admin",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    await assertFails(
      setDoc(doc(adminDb, "tenants/tenant-a/unknown_collection/x"), { foo: "bar" })
    );

    const expiredAdminDb = testEnv
      .authenticatedContext("u-admin", {
        tenantId: "tenant-a",
        role: "admin",
        subUntil: Date.now() - 60_000,
      })
      .firestore();
    await assertFails(getDoc(doc(expiredAdminDb, "tenants/tenant-a/factures/f1")));

    const suspendedAdminDb = testEnv
      .authenticatedContext("u-admin", {
        tenantId: "tenant-a",
        role: "admin",
        suspended: true,
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    await assertFails(getDoc(doc(suspendedAdminDb, "tenants/tenant-a/factures/f1")));
  });

  it("protège utilisateurs contre l'auto-promotion et permet la lecture de son propre profil uniquement", async () => {
    const receptionDb = testEnv
      .authenticatedContext("u-rec", {
        tenantId: "tenant-a",
        role: "reception",
        email: "rec@a.com",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();

    await assertSucceeds(getDoc(doc(receptionDb, "tenants/tenant-a/utilisateurs/u-rec")));
    await assertFails(getDoc(doc(receptionDb, "tenants/tenant-a/utilisateurs/u-admin")));
    await assertFails(
      updateDoc(doc(receptionDb, "tenants/tenant-a/utilisateurs/u-rec"), { role: "admin" })
    );
  });

  it("réserve /superadmin/** strictement aux tokens superAdmin=true", async () => {
    const adminADb = testEnv
      .authenticatedContext("u-admin", {
        tenantId: "tenant-a",
        role: "admin",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    await assertFails(getDoc(doc(adminADb, "superadmin/global")));

    const superDb = testEnv
      .authenticatedContext("sa-1", { superAdmin: true })
      .firestore();
    await assertSucceeds(getDoc(doc(superDb, "superadmin/global")));
  });

  it("protège /tenants/{tenantId}/roomLocks/{lockId} selon le rôle et l'isolation tenant (E20)", async () => {
    const receptionADb = testEnv
      .authenticatedContext("u-rec", {
        tenantId: "tenant-a",
        role: "reception",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    const serveurADb = testEnv
      .authenticatedContext("u-srv", {
        tenantId: "tenant-a",
        role: "serveur",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    const receptionBDb = testEnv
      .authenticatedContext("u-rec-b", {
        tenantId: "tenant-b",
        role: "reception",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();

    const lockPath = "tenants/tenant-a/roomLocks/ch101_2026-05-10";
    await assertSucceeds(
      setDoc(doc(receptionADb, lockPath), {
        reservationId: "res-1",
        chambreId: "ch101",
        date: "2026-05-10",
      })
    );
    await assertSucceeds(getDoc(doc(receptionADb, lockPath)));

    // Un rôle restaurant (serveur) ou un autre tenant (tenant-b) ne peut ni lire ni écrire un verrou hébergement
    await assertFails(getDoc(doc(serveurADb, lockPath)));
    await assertFails(setDoc(doc(serveurADb, lockPath), { reservationId: "hijack" }));
    await assertFails(getDoc(doc(receptionBDb, lockPath)));
    await assertFails(setDoc(doc(receptionBDb, lockPath), { reservationId: "cross-tenant" }));
  });

  it("rend /tenants/{tenantId}/mouvements-stock append-only pour les rôles métier et réserve update/delete à superAdmin (T05)", async () => {
    const economatADb = testEnv
      .authenticatedContext("u-eco", {
        tenantId: "tenant-a",
        role: "economat",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    const adminADb = testEnv
      .authenticatedContext("u-admin", {
        tenantId: "tenant-a",
        role: "admin",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    const economatBDb = testEnv
      .authenticatedContext("u-eco-b", {
        tenantId: "tenant-b",
        role: "economat",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    const superDb = testEnv
      .authenticatedContext("sa-1", { superAdmin: true })
      .firestore();

    const mvtPath = "tenants/tenant-a/mouvements-stock/mvt-1";

    // economat peut créer et lire
    await assertSucceeds(
      setDoc(doc(economatADb, mvtPath), {
        produitId: "prod-1",
        type: "Consommation",
        quantite: 2,
        delta: -2,
        createdAt: "2026-06-01T10:00:00.000Z",
      })
    );
    await assertSucceeds(getDoc(doc(economatADb, mvtPath)));

    // Tenant étranger refusé en lecture et écriture
    await assertFails(getDoc(doc(economatBDb, mvtPath)));
    await assertFails(setDoc(doc(economatBDb, "tenants/tenant-a/mouvements-stock/mvt-2"), { quantite: 1 }));

    // Append-only strict : même economat ou admin tenant ne peut ni modifier ni supprimer
    await assertFails(updateDoc(doc(economatADb, mvtPath), { quantite: 99 }));
    await assertFails(deleteDoc(doc(economatADb, mvtPath)));
    await assertFails(updateDoc(doc(adminADb, mvtPath), { quantite: 99 }));
    await assertFails(deleteDoc(doc(adminADb, mvtPath)));

    // Super-Admin autorisé
    await assertSucceeds(updateDoc(doc(superDb, mvtPath), { note: "Correction audit" }));
    await assertSucceeds(deleteDoc(doc(superDb, mvtPath)));
  });

  it("rend /tenants/{tenantId}/paiements append-only et valide montant > 0 (E13)", async () => {
    const comptableADb = testEnv
      .authenticatedContext("u-compta", {
        tenantId: "tenant-a",
        role: "comptable",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    const serveurADb = testEnv
      .authenticatedContext("u-srv", {
        tenantId: "tenant-a",
        role: "serveur",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    const comptableBDb = testEnv
      .authenticatedContext("u-compta-b", {
        tenantId: "tenant-b",
        role: "comptable",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    const superDb = testEnv
      .authenticatedContext("sa-1", { superAdmin: true })
      .firestore();

    const payPath = "tenants/tenant-a/paiements/pay-1";

    // Rôle habilité peut créer (montant > 0) et lire
    await assertSucceeds(
      setDoc(doc(comptableADb, payPath), {
        factureId: "fac-1",
        type: "reglement",
        montant: 50000,
        modePaiement: "especes",
        dateYMD: "2026-12-09",
        moisYMD: "2026-12",
      })
    );
    await assertSucceeds(getDoc(doc(comptableADb, payPath)));

    // Montant <= 0 refusé même pour comptable
    await assertFails(
      setDoc(doc(comptableADb, "tenants/tenant-a/paiements/pay-zero"), {
        factureId: "fac-1",
        type: "reglement",
        montant: 0,
        modePaiement: "especes",
      })
    );

    // Rôle serveur non habilité & autre tenant refusés en lecture et création
    await assertFails(getDoc(doc(serveurADb, payPath)));
    await assertFails(
      setDoc(doc(serveurADb, "tenants/tenant-a/paiements/pay-srv"), {
        factureId: "fac-1",
        type: "reglement",
        montant: 1000,
      })
    );
    await assertFails(getDoc(doc(comptableBDb, payPath)));
    await assertFails(
      setDoc(doc(comptableBDb, "tenants/tenant-a/paiements/pay-cross"), {
        factureId: "fac-1",
        type: "reglement",
        montant: 1000,
      })
    );

    // Append-only strict : comptable ne peut ni modifier ni supprimer un mouvement de caisse
    await assertFails(updateDoc(doc(comptableADb, payPath), { montant: 1 }));
    await assertFails(deleteDoc(doc(comptableADb, payPath)));

    // Super-Admin autorisé
    await assertSucceeds(updateDoc(doc(superDb, payPath), { note: "Audit OK" }));
    await assertSucceeds(deleteDoc(doc(superDb, payPath)));
  });

  it("Lot 5C : autorise serveur sur mouvements-stock, resto sur clients, bloque delete counters/factures officielles & écriture directe utilisateurs", async () => {
    const serveurADb = testEnv
      .authenticatedContext("u-srv", {
        tenantId: "tenant-a",
        role: "serveur",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    const chefSalleADb = testEnv
      .authenticatedContext("u-chef", {
        tenantId: "tenant-a",
        role: "chef_salle",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    const adminADb = testEnv
      .authenticatedContext("u-admin", {
        tenantId: "tenant-a",
        role: "admin",
        subUntil: Date.now() + 86400_000,
      })
      .firestore();
    const superDb = testEnv
      .authenticatedContext("sa-1", { superAdmin: true })
      .firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, "tenants/tenant-a/counters/factures_2026"), { current: 1 });
      await setDoc(doc(db, "tenants/tenant-a/factures/pro-1"), {
        numero: "PRO-2026-0001",
        typeDocument: "proforma",
        totalTTC: 50000,
      });
      await setDoc(doc(db, "tenants/tenant-a/factures/off-legacy-1"), {
        numero: "OKA-2026-0001",
        totalTTC: 90000,
      });
    });

    // 1. serveur peut créer dans mouvements-stock (useMarkServed / facturation salle)
    await assertSucceeds(
      setDoc(doc(serveurADb, "tenants/tenant-a/mouvements-stock/mvt-srv-1"), {
        produitId: "prod-1",
        type: "Consommation",
        quantite: 1,
        delta: -1,
      })
    );

    // 2. chef_salle peut créer/lire/modifier un client (Plan.tsx) et serveur peut lire
    await assertSucceeds(
      setDoc(doc(chefSalleADb, "tenants/tenant-a/clients/cli-resto-1"), {
        nom: "Client Table 4",
      })
    );
    await assertSucceeds(
      getDoc(doc(serveurADb, "tenants/tenant-a/clients/cli-resto-1"))
    );

    // 3. counters : admin ne peut pas supprimer un compteur fiscal
    await assertFails(
      deleteDoc(doc(adminADb, "tenants/tenant-a/counters/factures_2026"))
    );
    await assertSucceeds(
      updateDoc(doc(adminADb, "tenants/tenant-a/counters/factures_2026"), { current: 2 })
    );

    // 4. factures : admin ne peut pas supprimer une facture officielle (avec ou sans typeDocument), mais peut supprimer une proforma PRO-*
    await assertFails(deleteDoc(doc(adminADb, "tenants/tenant-a/factures/f1")));
    await assertFails(deleteDoc(doc(adminADb, "tenants/tenant-a/factures/off-legacy-1")));
    await assertSucceeds(deleteDoc(doc(adminADb, "tenants/tenant-a/factures/pro-1")));

    // 5. config/{doc} : admin ne peut pas delete
    await assertFails(deleteDoc(doc(adminADb, "tenants/tenant-a/config/main")));

    // 6. utilisateurs/{userId} : écriture directe refusée même à admin (doit passer par /api/users), autorisée à superAdmin
    await assertFails(
      setDoc(doc(adminADb, "tenants/tenant-a/utilisateurs/bypass-user"), {
        login: "bypass@a.com",
        role: "admin",
      })
    );
    await assertSucceeds(
      setDoc(doc(superDb, "tenants/tenant-a/utilisateurs/sa-seeded"), {
        login: "sa@a.com",
        role: "admin",
      })
    );
  });
});
