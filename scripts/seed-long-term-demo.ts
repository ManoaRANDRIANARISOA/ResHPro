import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import * as dotenv from "dotenv";
import { requireScriptGuard } from "./_guard";

dotenv.config();

const guard = requireScriptGuard({ scriptName: "seed-long-term-demo" });

// SÉCURITÉ ABSOLUE : Vérification du tenant cible
const TARGET_TENANT = "demo";
if (TARGET_TENANT !== "demo") {
  console.error("❌ ERREUR CRITIQUE DE SÉCURITÉ : Le tenant cible DOIT impérativement être 'demo' !");
  process.exit(1);
}

try {
  if (guard.isEmulator) {
    initializeApp({ projectId: guard.projectId });
  } else {
    initializeApp({ credential: cert((guard.serviceAccount ?? "./service-account.json") as any) });
  }
} catch {}

const db = getFirestore();

async function runLongTermSeed() {
  console.log(`🛡️ Démarrage de l'extension long terme (Novembre - Décembre 2026) pour '${TARGET_TENANT}'...`);
  const tPath = `tenants/${TARGET_TENANT}`;

  // =========================================================================
  // 1. MODULE STOCK : AJOUT DES PRODUITS FESTIFS DE FIN D'ANNÉE
  // =========================================================================
  console.log("1/7 Stock : Ajout des ingrédients festifs de fin d'année...");
  const festiveStock = [
    {
      id: "stk_langouste",
      nom: "Langoustes Fraîches de Fort-Dauphin",
      famille: "Restaurant",
      sousCategorie: "poissons",
      unite: "kg",
      stock: 18,
      stockTheorique: 18,
      seuilMin: 5,
      prixUnitaire: 65000,
      tenantId: TARGET_TENANT,
      updatedAt: new Date().toISOString()
    },
    {
      id: "stk_foie_gras",
      nom: "Foie Gras Artisanal de Canard (Behenjy)",
      famille: "Restaurant",
      sousCategorie: "viandes",
      unite: "kg",
      stock: 8,
      stockTheorique: 8,
      seuilMin: 3,
      prixUnitaire: 90000,
      tenantId: TARGET_TENANT,
      updatedAt: new Date().toISOString()
    },
    {
      id: "stk_champagne",
      nom: "Champagne Brut & Méthode Traditionnelle",
      famille: "Restaurant",
      sousCategorie: "alcools",
      unite: "bouteille",
      stock: 36,
      stockTheorique: 36,
      seuilMin: 12,
      prixUnitaire: 45000,
      tenantId: TARGET_TENANT,
      updatedAt: new Date().toISOString()
    }
  ];

  for (const s of festiveStock) {
    await db.doc(`${tPath}/stock/${s.id}`).set(s, { merge: true });
  }

  // =========================================================================
  // 2. MODULE MENU & FICHES TECHNIQUES : AJOUT DES PLATS DE FÊTES LIÉS AU STOCK
  // =========================================================================
  console.log("2/7 Menu & Fiches Techniques : Création des plats festifs et liaisons directes...");
  const festiveMenuFiches = [
    {
      menuId: "menu_foie_gras",
      ficheId: "ft_foie_gras",
      nom: "Terrine de Foie Gras de Behenjy & Confit d'Oignons au Combava",
      categorieId: "entrees",
      prix: 38000,
      portions: 1,
      ingredients: [
        { produitId: "stk_foie_gras", quantite: 0.12, unite: "kg" },
        { produitId: "stk_legumes", quantite: 0.08, unite: "kg" }
      ]
    },
    {
      menuId: "menu_langouste_grillee",
      ficheId: "ft_langouste_grillee",
      nom: "Queue de Langouste Grillée au Beurre Épicé & Riz Rouge",
      categorieId: "plats",
      prix: 68000,
      portions: 1,
      ingredients: [
        { produitId: "stk_langouste", quantite: 0.35, unite: "kg" },
        { produitId: "stk_riz", quantite: 0.15, unite: "kg" }
      ]
    },
    {
      menuId: "menu_coupe_champagne",
      ficheId: "ft_coupe_champagne",
      nom: "Coupe de Champagne Brut Festif",
      categorieId: "boissons",
      prix: 25000,
      portions: 1,
      ingredients: [
        { produitId: "stk_champagne", quantite: 0.15, unite: "bouteille" }
      ]
    }
  ];

  for (const item of festiveMenuFiches) {
    await db.doc(`${tPath}/fiches-techniques/${item.ficheId}`).set({
      id: item.ficheId,
      menuItemId: item.menuId,
      portions: item.portions,
      ingredients: item.ingredients,
      tenantId: TARGET_TENANT,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });

    await db.doc(`${tPath}/menu/${item.menuId}`).set({
      id: item.menuId,
      nom: item.nom,
      categorieId: item.categorieId,
      prix: item.prix,
      enabled: true,
      ficheTechniqueId: item.ficheId,
      tenantId: TARGET_TENANT,
      createdAt: new Date().toISOString()
    });
  }

  // =========================================================================
  // 3. MODULE CRM : AJOUT DES CLIENTS DE FIN D'ANNÉE
  // =========================================================================
  console.log("3/7 CRM : Ajout des fiches clients de fin d'année (entreprises, familles, groupes)...");
  const festiveClients = [
    {
      id: "cli_sgm",
      nom: "Société Générale Madagasikara (Direction)",
      telephone: "020 22 200 44",
      email: "direction.evenements@sgm.mg",
      adresse: "14 Rue Radama, Antaninarenina, Antananarivo",
      pays: "Madagascar",
      type: "Entreprise",
      tags: "Corporate, Séminaire Bilan",
      origine: "Partenaire Commercial"
    },
    {
      id: "cli_andrianampy",
      nom: "Famille Andrianampy (Mamy & Nicole)",
      telephone: "034 22 888 99",
      email: "mamy.andrianampy@gmail.com",
      adresse: "Ivandry, Antananarivo",
      pays: "Madagascar",
      type: "Fidèle",
      tags: "Famille, Weekend Détente",
      origine: "Client Direct"
    },
    {
      id: "cli_delatour",
      nom: "Famille De La Tour (Christian & Hélène)",
      telephone: "+33 6 45 89 12 34",
      email: "christian.delatour@wanadoo.fr",
      adresse: "8 Rue de la Paix, 75002 Paris",
      pays: "France",
      type: "Touriste",
      tags: "Noël, Demi-Pension, Villa Famille",
      agenceVoyage: "Madagascar Tourisme Voyages",
      origine: "Agence de Voyage"
    },
    {
      id: "cli_revel_groupe",
      nom: "Groupe Réveillon 2027 (M. Patrick R.)",
      telephone: "033 12 777 88",
      email: "patrick.r@moov.mg",
      adresse: "Tamatave Port",
      pays: "Madagascar",
      type: "Groupe",
      tags: "Saint-Sylvestre, Multi-Chambres, Festif",
      origine: "Client Direct"
    }
  ];

  for (const c of festiveClients) {
    await db.doc(`${tPath}/clients/${c.id}`).set({
      ...c,
      tenantId: TARGET_TENANT,
      createdAt: new Date().toISOString()
    });
  }

  // =========================================================================
  // 4. MODULE HÉBERGEMENT : RÉSERVATIONS & SÉJOURS NOVEMBRE - DÉCEMBRE 2026
  // (Rigoureusement sans collision et ancrés sur les dates et packs)
  // =========================================================================
  console.log("4/7 Hébergement : Réservations et séjours de Novembre & Décembre 2026...");
  
  const longTermReservations = [
    // NOVEMBRE : Weekend en amoureux Couple Expatrié (06 au 09 Nov 2026)
    {
      id: "res_weekend_nov_01",
      type: "hebergement",
      clientId: "cli_andrianampy",
      chambreId: "ch_02",
      chambreIds: ["ch_02"],
      dateDebut: "2026-11-06T14:00:00.000Z",
      dateFin: "2026-11-09T11:00:00.000Z",
      nbPersonnes: 2,
      statut: "confirmee",
      packId: "demi_pension",
      packNom: "Formule Demi-Pension",
      packPrix: 45000,
      packTypeCalcul: "par_personne_nuit",
      accompte: 250000,
      methodePaiementAccompte: "MVola",
      gracePeriodMinutes: 30,
      notes: "Weekend détente au calme. Bungalow Vue Océan.",
      stays: [
        {
          id: "stay_nov_01",
          chambreId: "ch_02",
          dateDebut: "2026-11-06T14:00:00.000Z",
          dateFin: "2026-11-09T11:00:00.000Z",
          nuits: 3,
          tarifBase: 180000,
          statut: "confirmee",
          nbPersonnes: 2,
          packId: "demi_pension",
          packNom: "Formule Demi-Pension",
          packPrix: 45000,
          packTypeCalcul: "par_personne_nuit"
        }
      ],
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-18T10:00:00.000Z"
    },

    // NOVEMBRE : Séminaire Bilan SGM (14 au 17 Nov 2026) — 4 Chambres (Groupe)
    {
      id: "res_sgm_seminaire",
      type: "hebergement",
      clientId: "cli_sgm",
      chambreIds: ["ch_03", "ch_04", "ch_05", "ch_07"],
      dateDebut: "2026-11-14T14:00:00.000Z",
      dateFin: "2026-11-17T11:00:00.000Z",
      nbPersonnes: 7,
      statut: "confirmee",
      packId: "pension_complete",
      packNom: "Formule Pension Complète",
      packPrix: 75000,
      packTypeCalcul: "par_personne_nuit",
      gracePeriodMinutes: 30,
      notes: "Séminaire annuel Bilan & Stratégie SGM. Proforma PRO-2026-0002 émise.",
      stays: [
        {
          id: "stay_sgm_1",
          chambreId: "ch_03",
          dateDebut: "2026-11-14T14:00:00.000Z",
          dateFin: "2026-11-17T11:00:00.000Z",
          nuits: 3,
          tarifBase: 120000,
          statut: "confirmee",
          nbPersonnes: 2,
          packId: "pension_complete",
          packNom: "Formule Pension Complète",
          packPrix: 75000,
          packTypeCalcul: "par_personne_nuit",
          invoiceId: "pro_sgm_01"
        },
        {
          id: "stay_sgm_2",
          chambreId: "ch_04",
          dateDebut: "2026-11-14T14:00:00.000Z",
          dateFin: "2026-11-17T11:00:00.000Z",
          nuits: 3,
          tarifBase: 110000,
          statut: "confirmee",
          nbPersonnes: 2,
          packId: "pension_complete",
          packNom: "Formule Pension Complète",
          packPrix: 75000,
          packTypeCalcul: "par_personne_nuit",
          invoiceId: "pro_sgm_01"
        },
        {
          id: "stay_sgm_3",
          chambreId: "ch_05",
          dateDebut: "2026-11-14T14:00:00.000Z",
          dateFin: "2026-11-17T11:00:00.000Z",
          nuits: 3,
          tarifBase: 110000,
          statut: "confirmee",
          nbPersonnes: 2,
          packId: "pension_complete",
          packNom: "Formule Pension Complète",
          packPrix: 75000,
          packTypeCalcul: "par_personne_nuit",
          invoiceId: "pro_sgm_01"
        },
        {
          id: "stay_sgm_4",
          chambreId: "ch_07",
          dateDebut: "2026-11-14T14:00:00.000Z",
          dateFin: "2026-11-17T11:00:00.000Z",
          nuits: 3,
          tarifBase: 260000,
          statut: "confirmee",
          nbPersonnes: 1,
          packId: "pension_complete",
          packNom: "Formule Pension Complète",
          packPrix: 75000,
          packTypeCalcul: "par_personne_nuit",
          invoiceId: "pro_sgm_01"
        }
      ],
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-16T14:00:00.000Z"
    },

    // NOVEMBRE : Circuit Mada Voyages (20 au 22 Nov 2026) — 2 Bungalows Océan
    {
      id: "res_mada_circuit_nov",
      type: "hebergement",
      clientId: "cli_mada_voyages",
      chambreIds: ["ch_01", "ch_02"],
      dateDebut: "2026-11-20T14:00:00.000Z",
      dateFin: "2026-11-22T11:00:00.000Z",
      nbPersonnes: 4,
      statut: "confirmee",
      packId: "pdj_inclus",
      packNom: "Formule Petit-Déjeuner (B&B)",
      packPrix: 15000,
      packTypeCalcul: "par_personne_nuit",
      gracePeriodMinutes: 30,
      notes: "Étape côte Est circuit découverte. 2 Bungalows vue mer.",
      stays: [
        {
          id: "stay_mada_nov_1",
          chambreId: "ch_01",
          dateDebut: "2026-11-20T14:00:00.000Z",
          dateFin: "2026-11-22T11:00:00.000Z",
          nuits: 2,
          tarifBase: 180000,
          statut: "confirmee",
          nbPersonnes: 2,
          packId: "pdj_inclus",
          packNom: "Formule Petit-Déjeuner (B&B)",
          packPrix: 15000,
          packTypeCalcul: "par_personne_nuit"
        },
        {
          id: "stay_mada_nov_2",
          chambreId: "ch_02",
          dateDebut: "2026-11-20T14:00:00.000Z",
          dateFin: "2026-11-22T11:00:00.000Z",
          nuits: 2,
          tarifBase: 180000,
          statut: "confirmee",
          nbPersonnes: 2,
          packId: "pdj_inclus",
          packNom: "Formule Petit-Déjeuner (B&B)",
          packPrix: 15000,
          packTypeCalcul: "par_personne_nuit"
        }
      ],
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-15T15:00:00.000Z"
    },

    // DÉCEMBRE : Famille Andrianampy (04 au 07 Déc 2026) — Villa Famille
    {
      id: "res_dec_andrianampy",
      type: "hebergement",
      clientId: "cli_andrianampy",
      chambreId: "ch_08",
      chambreIds: ["ch_08"],
      dateDebut: "2026-12-04T14:00:00.000Z",
      dateFin: "2026-12-07T11:00:00.000Z",
      nbPersonnes: 6,
      statut: "confirmee",
      packId: "pdj_inclus",
      packNom: "Formule Petit-Déjeuner (B&B)",
      packPrix: 15000,
      packTypeCalcul: "par_personne_nuit",
      accompte: 400000,
      methodePaiementAccompte: "MVola",
      gracePeriodMinutes: 30,
      notes: "Séjour famille Villa complète.",
      stays: [
        {
          id: "stay_dec_andrianampy_1",
          chambreId: "ch_08",
          dateDebut: "2026-12-04T14:00:00.000Z",
          dateFin: "2026-12-07T11:00:00.000Z",
          nuits: 3,
          tarifBase: 420000,
          statut: "confirmee",
          nbPersonnes: 6,
          packId: "pdj_inclus",
          packNom: "Formule Petit-Déjeuner (B&B)",
          packPrix: 15000,
          packTypeCalcul: "par_personne_nuit"
        }
      ],
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-17T11:00:00.000Z"
    },

    // DÉCEMBRE : FÊTES DE NOËL (23 au 27 Déc 2026) — Famille De La Tour (Villa + Suite)
    {
      id: "res_noel_delatour",
      type: "hebergement",
      clientId: "cli_delatour",
      chambreIds: ["ch_08", "ch_06"],
      dateDebut: "2026-12-23T14:00:00.000Z",
      dateFin: "2026-12-27T11:00:00.000Z",
      nbPersonnes: 8,
      statut: "confirmee",
      packId: "demi_pension",
      packNom: "Formule Demi-Pension",
      packPrix: 45000,
      packTypeCalcul: "par_personne_nuit",
      accompte: 1800000,
      methodePaiementAccompte: "Virement Bancaire",
      gracePeriodMinutes: 30,
      notes: "Vacances de Noël en famille. Dîner du Réveillon du 24 inclus.",
      stays: [
        {
          id: "stay_noel_1",
          chambreId: "ch_08",
          dateDebut: "2026-12-23T14:00:00.000Z",
          dateFin: "2026-12-27T11:00:00.000Z",
          nuits: 4,
          tarifBase: 420000,
          statut: "confirmee",
          nbPersonnes: 6,
          packId: "demi_pension",
          packNom: "Formule Demi-Pension",
          packPrix: 45000,
          packTypeCalcul: "par_personne_nuit",
          invoiceId: "pro_noel_delatour"
        },
        {
          id: "stay_noel_2",
          chambreId: "ch_06",
          dateDebut: "2026-12-23T14:00:00.000Z",
          dateFin: "2026-12-27T11:00:00.000Z",
          nuits: 4,
          tarifBase: 260000,
          statut: "confirmee",
          nbPersonnes: 2,
          packId: "demi_pension",
          packNom: "Formule Demi-Pension",
          packPrix: 45000,
          packTypeCalcul: "par_personne_nuit",
          invoiceId: "pro_noel_delatour"
        }
      ],
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-18T16:00:00.000Z"
    },

    // DÉCEMBRE : RÉVEILLON DU NOUVEL AN 2027 (28 Déc 2026 au 02 Jan 2027) — Groupe Réveillon
    {
      id: "res_reveillon_groupe",
      type: "hebergement",
      clientId: "cli_revel_groupe",
      chambreIds: ["ch_01", "ch_02", "ch_04", "ch_05", "ch_07"],
      dateDebut: "2026-12-28T14:00:00.000Z",
      dateFin: "2027-01-02T11:00:00.000Z",
      nbPersonnes: 10,
      statut: "confirmee",
      packId: "demi_pension",
      packNom: "Formule Demi-Pension",
      packPrix: 45000,
      packTypeCalcul: "par_personne_nuit",
      accompte: 2500000,
      methodePaiementAccompte: "MVola",
      gracePeriodMinutes: 30,
      notes: "Semaine du Nouvel An 2027 (5 nuits). 5 chambres occupées. Soirée Saint-Sylvestre incluse.",
      stays: [
        {
          id: "stay_rev_1",
          chambreId: "ch_01",
          dateDebut: "2026-12-28T14:00:00.000Z",
          dateFin: "2027-01-02T11:00:00.000Z",
          nuits: 5,
          tarifBase: 180000,
          statut: "confirmee",
          nbPersonnes: 2,
          packId: "demi_pension",
          packNom: "Formule Demi-Pension",
          packPrix: 45000,
          packTypeCalcul: "par_personne_nuit",
          invoiceId: "pro_reveillon_01"
        },
        {
          id: "stay_rev_2",
          chambreId: "ch_02",
          dateDebut: "2026-12-28T14:00:00.000Z",
          dateFin: "2027-01-02T11:00:00.000Z",
          nuits: 5,
          tarifBase: 180000,
          statut: "confirmee",
          nbPersonnes: 2,
          packId: "demi_pension",
          packNom: "Formule Demi-Pension",
          packPrix: 45000,
          packTypeCalcul: "par_personne_nuit",
          invoiceId: "pro_reveillon_01"
        },
        {
          id: "stay_rev_3",
          chambreId: "ch_04",
          dateDebut: "2026-12-28T14:00:00.000Z",
          dateFin: "2027-01-02T11:00:00.000Z",
          nuits: 5,
          tarifBase: 110000,
          statut: "confirmee",
          nbPersonnes: 2,
          packId: "demi_pension",
          packNom: "Formule Demi-Pension",
          packPrix: 45000,
          packTypeCalcul: "par_personne_nuit",
          invoiceId: "pro_reveillon_01"
        },
        {
          id: "stay_rev_4",
          chambreId: "ch_05",
          dateDebut: "2026-12-28T14:00:00.000Z",
          dateFin: "2027-01-02T11:00:00.000Z",
          nuits: 5,
          tarifBase: 110000,
          statut: "confirmee",
          nbPersonnes: 2,
          packId: "demi_pension",
          packNom: "Formule Demi-Pension",
          packPrix: 45000,
          packTypeCalcul: "par_personne_nuit",
          invoiceId: "pro_reveillon_01"
        },
        {
          id: "stay_rev_5",
          chambreId: "ch_07",
          dateDebut: "2026-12-28T14:00:00.000Z",
          dateFin: "2027-01-02T11:00:00.000Z",
          nuits: 5,
          tarifBase: 260000,
          statut: "confirmee",
          nbPersonnes: 2,
          packId: "demi_pension",
          packNom: "Formule Demi-Pension",
          packPrix: 45000,
          packTypeCalcul: "par_personne_nuit",
          invoiceId: "pro_reveillon_01"
        }
      ],
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-19T08:00:00.000Z"
    }
  ];

  for (const r of longTermReservations) {
    await db.doc(`${tPath}/reservations/${r.id}`).set(r, { merge: true });
  }

  // =========================================================================
  // 5. MODULE FACTURES & PROFORMAS DE FIN D'ANNÉE (ÉPROUVÉ & COMPTEURS À JOUR)
  // =========================================================================
  console.log("5/7 Facturation : Enregistrement des devis proformas avec acomptes reçus...");
  
  // Mise à jour du compteur proforma à 4
  await db.doc(`${tPath}/counters/proformas_2026`).set({ current: 4 }, { merge: true });

  const longTermFactures = [
    // Proforma Séminaire SGM
    {
      id: "pro_sgm_01",
      numero: "PRO-2026-0002",
      typeDocument: "proforma",
      date: "2026-10-16T14:30:00.000Z",
      dueDate: "2026-11-10T18:00:00.000Z",
      reservationId: "res_sgm_seminaire",
      stayIds: ["stay_sgm_1", "stay_sgm_2", "stay_sgm_3", "stay_sgm_4"],
      clientId: "cli_sgm",
      clientNom: "Société Générale Madagasikara (Direction)",
      clientTelephone: "020 22 200 44",
      clientEmail: "direction.evenements@sgm.mg",
      source: "Hebergement",
      lignes: [
        { description: "Séjour Bungalow 03 (3 nuits x 120 000 Ar)", qte: 3, pu: 120000 },
        { description: "Séjour Chambre 101 (3 nuits x 110 000 Ar)", qte: 3, pu: 110000 },
        { description: "Séjour Chambre 102 (3 nuits x 110 000 Ar)", qte: 3, pu: 110000 },
        { description: "Séjour Suite Horizon 202 (3 nuits x 260 000 Ar)", qte: 3, pu: 260000 },
        { description: "Forfait Séminaire Pension Complète (7 pers x 3 jours)", qte: 21, pu: 75000 },
        { description: "Cocktail Dînatoire de Clôture Annuelle", qte: 7, pu: 45000 }
      ],
      sousTotal: 3465000,
      remisePourcentage: 5,
      remiseMontant: 173250,
      totalTTC: 3291750,
      statut: "emise",
      notes: "Proforma pour bon de commande SGM. Conditions de paiement à 30 jours.",
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-16T14:30:00.000Z"
    },

    // Proforma Noël Famille De La Tour
    {
      id: "pro_noel_delatour",
      numero: "PRO-2026-0003",
      typeDocument: "proforma",
      date: "2026-10-18T16:30:00.000Z",
      dueDate: "2026-12-15T18:00:00.000Z",
      reservationId: "res_noel_delatour",
      stayIds: ["stay_noel_1", "stay_noel_2"],
      clientId: "cli_delatour",
      clientNom: "Famille De La Tour (Christian & Hélène)",
      clientTelephone: "+33 6 45 89 12 34",
      clientEmail: "christian.delatour@wanadoo.fr",
      agenceVoyage: "Madagascar Tourisme Voyages",
      source: "Hebergement",
      lignes: [
        { description: "Villa Familiale (4 nuits x 420 000 Ar)", qte: 4, pu: 420000 },
        { description: "Suite Deluxe 201 (4 nuits x 260 000 Ar)", qte: 4, pu: 260000 },
        { description: "Formule Demi-Pension Spéciale Fêtes (8 pers x 4 nuits)", qte: 32, pu: 45000 },
        { description: "Menu Réveillon de Noël au Foie Gras & Langouste (8 pers)", qte: 8, pu: 68000 }
      ],
      sousTotal: 4704000,
      totalTTC: 4704000,
      accompte: 1800000,
      methodePaiementAccompte: "Virement Bancaire",
      statut: "emise",
      notes: "Acompte de 1 800 000 Ar reçu par virement bancaire. Solde à l'arrivée le 23 Décembre.",
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-18T16:30:00.000Z"
    },

    // Proforma Groupe Réveillon Nouvel An 2027
    {
      id: "pro_reveillon_01",
      numero: "PRO-2026-0004",
      typeDocument: "proforma",
      date: "2026-10-19T08:30:00.000Z",
      dueDate: "2026-12-20T18:00:00.000Z",
      reservationId: "res_reveillon_groupe",
      stayIds: ["stay_rev_1", "stay_rev_2", "stay_rev_3", "stay_rev_4", "stay_rev_5"],
      clientId: "cli_revel_groupe",
      clientNom: "Groupe Réveillon 2027 (M. Patrick R.)",
      clientTelephone: "033 12 777 88",
      clientEmail: "patrick.r@moov.mg",
      source: "Hebergement",
      lignes: [
        { description: "Séjour 5 Chambres x 5 nuitées Nouvel An", qte: 25, pu: 168000 },
        { description: "Formule Demi-Pension Festive (10 pers x 5 nuits)", qte: 50, pu: 45000 },
        { description: "Pass Soirée Gala Saint-Sylvestre & Champagne (10 pers)", qte: 10, pu: 120000 }
      ],
      sousTotal: 7650000,
      totalTTC: 7650000,
      accompte: 2500000,
      methodePaiementAccompte: "MVola",
      statut: "emise",
      notes: "Acompte de 2 500 000 Ar encaissé par MVola (Réf TX-MVOLA-881203).",
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-19T08:30:00.000Z"
    }
  ];

  for (const f of longTermFactures) {
    await db.doc(`${tPath}/factures/${f.id}`).set(f, { merge: true });
  }

  // =========================================================================
  // 6. MODULE ÉVÉNEMENTS : GRANDS ÉVÉNEMENTS DE NOVEMBRE & DÉCEMBRE
  // =========================================================================
  console.log("6/7 Événements : Ajout des événements phares de fin d'année...");
  const longTermEvents = [
    {
      id: "evt_sgm_bilan",
      nom: "Dîner de Gala & Bilan Annuel — Société Générale Madagasikara",
      date: "2026-11-15",
      heures: "18:00–23:00",
      nb: 35,
      contact: "M. Hery R. (Comité d'Entreprise SGM)",
      statut: "confirme",
      type: "seminaire",
      montantTotal: 2200000,
      notes: "Buffet traiteur chaud, vidéoprojection et remise des trophées de l'année.",
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-16T14:00:00.000Z"
    },
    {
      id: "evt_noel_diner",
      nom: "Dîner Féerique de Noël aux Chandelles",
      date: "2026-12-24",
      heures: "19:30–23:30",
      nb: 50,
      contact: "Accueil & Réception",
      statut: "confirme",
      type: "banquet",
      montantTotal: 2500000,
      notes: "Menu dégustation de Noël : Foie gras, dinde aux marrons et bûche vanille-chocolat.",
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-17T10:00:00.000Z"
    },
    {
      id: "evt_saint_sylvestre_2027",
      nom: "Grand Réveillon de la Saint-Sylvestre 2027 — Les Années Folles",
      date: "2026-12-31",
      heures: "20:00–04:00",
      nb: 80,
      contact: "Direction des Événements Le Baobab",
      statut: "confirme",
      type: "musique",
      montantTotal: 5600000,
      notes: "80 couverts. Menu gastronomique langoustes & champagne, orchestre live et feux d'artifice sur la plage.",
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-18T09:00:00.000Z"
    }
  ];

  for (const ev of longTermEvents) {
    await db.doc(`${tPath}/evenements/${ev.id}`).set(ev, { merge: true });
  }

  // =========================================================================
  // 7. MODULE RH & PAIE : BULLETINS DU PERSONNEL POUR TOUTE L'ÉQUIPE (OCTOBRE 2026)
  // (Preuve d'interconnexion : déduction automatique de l'avance de Toky !)
  // =========================================================================
  console.log("7/7 RH & Paie : Consolidation des bulletins de paie complets d'Octobre 2026...");
  
  const octBulletins = [
    {
      id: "pay_2026_10_001",
      numero: "PAY-2026-10-001",
      employeId: "emp_001",
      employeNom: "RAKOTOARISOA Hanta",
      employeMatricule: "EMP-001",
      poste: "Chef de Réception",
      departement: "reception",
      periode: "2026-10",
      dateEmission: "2026-10-31T17:00:00.000Z",
      heuresNormales: 173.33,
      heuresSup25: 0,
      heuresSup50: 0,
      heuresSup100: 0,
      salaireBase: 850000,
      montantHeuresSup: 0,
      primes: [{ id: "p1", nom: "Prime d'accueil et bilinguisme", montant: 50000, type: "fixe" }],
      totalPrimes: 50000,
      avantagesEnNature: 0,
      salaireBrut: 900000,
      cotisationsSalariales: [
        { nom: "CNaPS (1%)", base: 900000, taux: 1, montant: 9000 },
        { nom: "OSTIE / Santé (1%)", base: 900000, taux: 1, montant: 9000 }
      ],
      totalCotisationsSalariales: 18000,
      irsa: 36400,
      avancesDeduites: 0,
      retenuesAbsences: 0,
      autresRetenues: 0,
      totalRetenues: 54400,
      salaireNet: 845600,
      modePaiement: "virement",
      statut: "valide",
      tenantId: TARGET_TENANT
    },
    {
      id: "pay_2026_10_002",
      numero: "PAY-2026-10-002",
      employeId: "emp_002",
      employeNom: "RAZAFINDRABE Tiana",
      employeMatricule: "EMP-002",
      poste: "Chef Cuisinier",
      departement: "cuisine",
      periode: "2026-10",
      dateEmission: "2026-10-31T17:00:00.000Z",
      heuresNormales: 173.33,
      heuresSup25: 6,
      heuresSup50: 0,
      heuresSup100: 0,
      salaireBase: 1100000,
      montantHeuresSup: 47595,
      primes: [{ id: "p2", nom: "Prime de rendement cuisine", montant: 80000, type: "fixe" }],
      totalPrimes: 80000,
      avantagesEnNature: 0,
      salaireBrut: 1227595,
      cotisationsSalariales: [
        { nom: "CNaPS (1%)", base: 1227595, taux: 1, montant: 12276 },
        { nom: "OSTIE / Santé (1%)", base: 1227595, taux: 1, montant: 12276 }
      ],
      totalCotisationsSalariales: 24552,
      irsa: 71200,
      avancesDeduites: 0,
      retenuesAbsences: 0,
      autresRetenues: 0,
      totalRetenues: 95752,
      salaireNet: 1131843,
      modePaiement: "virement",
      statut: "valide",
      tenantId: TARGET_TENANT
    },
    {
      id: "pay_2026_10_003",
      numero: "PAY-2026-10-003",
      employeId: "emp_003",
      employeNom: "RASOANANHARY Bakoly",
      employeMatricule: "EMP-003",
      poste: "Gouvernante / Lingerie",
      departement: "hebergement",
      periode: "2026-10",
      dateEmission: "2026-10-31T17:00:00.000Z",
      heuresNormales: 173.33,
      heuresSup25: 0,
      heuresSup50: 0,
      heuresSup100: 0,
      salaireBase: 600000,
      montantHeuresSup: 0,
      primes: [],
      totalPrimes: 0,
      avantagesEnNature: 0,
      salaireBrut: 600000,
      cotisationsSalariales: [
        { nom: "CNaPS (1%)", base: 600000, taux: 1, montant: 6000 },
        { nom: "OSTIE / Santé (1%)", base: 600000, taux: 1, montant: 6000 }
      ],
      totalCotisationsSalariales: 12000,
      irsa: 12000,
      avancesDeduites: 0,
      retenuesAbsences: 0,
      autresRetenues: 0,
      totalRetenues: 24000,
      salaireNet: 576000,
      modePaiement: "especes",
      statut: "valide",
      tenantId: TARGET_TENANT
    },
    // Cas Toky : Avance de 100 000 Ar déduite automatiquement du net à payer !
    {
      id: "pay_2026_10_004",
      numero: "PAY-2026-10-004",
      employeId: "emp_004",
      employeNom: "ANDRIANINA Toky",
      employeMatricule: "EMP-004",
      poste: "Chef de Rang / Serveur",
      departement: "restaurant",
      periode: "2026-10",
      dateEmission: "2026-10-31T17:00:00.000Z",
      heuresNormales: 173.33,
      heuresSup25: 0,
      heuresSup50: 0,
      heuresSup100: 0,
      salaireBase: 550000,
      montantHeuresSup: 0,
      primes: [{ id: "p4", nom: "Prime de service terrasse", montant: 30000, type: "fixe" }],
      totalPrimes: 30000,
      avantagesEnNature: 0,
      salaireBrut: 580000,
      cotisationsSalariales: [
        { nom: "CNaPS (1%)", base: 580000, taux: 1, montant: 5800 },
        { nom: "OSTIE / Santé (1%)", base: 580000, taux: 1, montant: 5800 }
      ],
      totalCotisationsSalariales: 11600,
      irsa: 10400,
      avancesDeduites: 100000, // Déduction de l'avance accordée le 10/10 !
      retenuesAbsences: 0,
      autresRetenues: 0,
      totalRetenues: 122000,
      salaireNet: 458000,
      modePaiement: "mobile_money",
      detailsPaiement: "MVola 034 88 444 55",
      statut: "valide",
      tenantId: TARGET_TENANT
    },
    {
      id: "pay_2026_10_005",
      numero: "PAY-2026-10-005",
      employeId: "emp_005",
      employeNom: "RANDRIANASOLO Faly",
      employeMatricule: "EMP-005",
      poste: "Barman & Mixologue",
      departement: "bar",
      periode: "2026-10",
      dateEmission: "2026-10-31T17:00:00.000Z",
      heuresNormales: 173.33,
      heuresSup25: 4,
      heuresSup50: 0,
      heuresSup100: 0,
      salaireBase: 580000,
      montantHeuresSup: 16730,
      primes: [{ id: "p5", nom: "Prime bar & inventaire", montant: 25000, type: "fixe" }],
      totalPrimes: 25000,
      avantagesEnNature: 0,
      salaireBrut: 621730,
      cotisationsSalariales: [
        { nom: "CNaPS (1%)", base: 621730, taux: 1, montant: 6217 },
        { nom: "OSTIE / Santé (1%)", base: 621730, taux: 1, montant: 6217 }
      ],
      totalCotisationsSalariales: 12434,
      irsa: 14200,
      avancesDeduites: 0,
      retenuesAbsences: 0,
      autresRetenues: 0,
      totalRetenues: 26634,
      salaireNet: 595096,
      modePaiement: "mobile_money",
      detailsPaiement: "Orange Money 033 11 555 66",
      statut: "valide",
      tenantId: TARGET_TENANT
    },
    {
      id: "pay_2026_10_006",
      numero: "PAY-2026-10-006",
      employeId: "emp_006",
      employeNom: "RAMANANDRAIBE Nirina",
      employeMatricule: "EMP-006",
      poste: "Comptable & Trésorière",
      departement: "direction",
      periode: "2026-10",
      dateEmission: "2026-10-31T17:00:00.000Z",
      heuresNormales: 173.33,
      heuresSup25: 0,
      heuresSup50: 0,
      heuresSup100: 0,
      salaireBase: 950000,
      montantHeuresSup: 0,
      primes: [{ id: "p6", nom: "Indemnité de caisse et bilans", montant: 50000, type: "fixe" }],
      totalPrimes: 50000,
      avantagesEnNature: 0,
      salaireBrut: 1000000,
      cotisationsSalariales: [
        { nom: "CNaPS (1%)", base: 1000000, taux: 1, montant: 10000 },
        { nom: "OSTIE / Santé (1%)", base: 1000000, taux: 1, montant: 10000 }
      ],
      totalCotisationsSalariales: 20000,
      irsa: 46400,
      avancesDeduites: 0,
      retenuesAbsences: 0,
      autresRetenues: 0,
      totalRetenues: 66400,
      salaireNet: 933600,
      modePaiement: "virement",
      statut: "valide",
      tenantId: TARGET_TENANT
    }
  ];

  for (const b of octBulletins) {
    await db.doc(`${tPath}/bulletins_paie/${b.id}`).set(b, { merge: true });
  }

  console.log("\n=======================================================");
  console.log("🎉 EXTENSION LONG TERME (NOV - DÉC 2026) RÉUSSIE !");
  console.log("=======================================================");
  console.log("✔️ Stock festif : Langoustes, Foie gras Behenjy, Champagne");
  console.log("✔️ Menu festif : 3 nouvelles spécialités avec fiches techniques connectées");
  console.log("✔️ CRM : 4 nouveaux clients d'envergure (SGM, Familles, Groupes)");
  console.log("✔️ Hébergement : Réservations de Novembre, Fêtes de Noël et Réveillon 2027");
  console.log("✔️ Factures : Devis proformas PRO-2026-0002, 0003, 0004 avec acomptes reçus");
  console.log("✔️ Événements : Gala SGM, Dîner Noël et Réveillon Saint-Sylvestre 2027");
  console.log("✔️ RH : Bulletins d'Octobre pour toute l'équipe avec déduction d'avance");
  console.log("=======================================================\n");

  process.exit(0);
}

runLongTermSeed().catch((err) => {
  console.error("❌ Erreur extension long terme:", err);
  process.exit(1);
});
