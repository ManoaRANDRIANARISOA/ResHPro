import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import * as dotenv from "dotenv";

dotenv.config();

// SÉCURITÉ ABSOLUE : Vérification du tenant cible
const TARGET_TENANT = "demo";
if (TARGET_TENANT !== "demo") {
  console.error("❌ ERREUR CRITIQUE DE SÉCURITÉ : Le tenant cible DOIT impérativement être 'demo' !");
  process.exit(1);
}

try {
  initializeApp({ credential: cert("./service-account.json") });
} catch (e) {}

const db = getFirestore();

async function runSeed() {
  console.log(`🛡️ Démarrage de la population sécurisée pour le tenant '${TARGET_TENANT}'...`);
  const tPath = `tenants/${TARGET_TENANT}`;

  // 1. MISE À JOUR DES CONFIGURATIONS DE L'ÉTABLISSEMENT DÉMO
  console.log("1/9 Configuration générale & identité de l'établissement...");
  
  const publicConfig = {
    nom: "Hôtel & Eco-Lodge Le Baobab (Démo)",
    logoUrl: "/assets/default-logo.jpg",
    nif: "3001234567",
    stat: "55101 11 2024 0 00123",
    rcs: "2024 B 00456",
    adresse: "Route de la Plage, Nosy Be / Foulpointe",
    telephone: "+261 34 00 123 45",
    email: "contact@hotellebaobab-demo.mg",
    rib: "00009 05001 12345678901 22",
    nomCompte: "SARL HOTEL LE BAOBAB",
    mvola: "034 00 123 45",
    nomCompteMvola: "HOTEL LE BAOBAB DEMO",
    ordreReglement: "mvola_first",
    conditionsReglementNotes: "Règlement par MVola ou Virement bancaire. Acompte de 30% requis à la confirmation.",
    cachetSignatureUrl: "",
    subscription: {
      durationMonths: 12,
      notes: "Espace Officiel de Démonstration ResHPro",
      endDate: "2027-10-31",
      plan: "premium",
      startDate: "2026-10-01",
      status: "active",
      contactCommercial: {
        nom: "Service Commercial ResiPro",
        email: "commercial@reshpro.mg",
        telephone: "034 71 517 89"
      }
    },
    theme: {
      primary: "#0284c7",
      secondary: "#0d9488",
      gradient: "linear-gradient(135deg, #0284c7 0%, #0d9488 100%)"
    }
  };

  const config = {
    ...publicConfig,
    id: TARGET_TENANT,
    invoicePrefix: "DEMO",
    currency: "Ariary",
    currencySymbol: "Ar",
    checkInHour: "14:00",
    checkOutHour: "11:00",
    restoSlotDefaultMinutes: 90,
    breakfastPrice: 15000,
    eventRatePerPerson: 25000,
    modules: {
      hebergement: true,
      restaurant: true,
      stock: true,
      fichesTechniques: true,
      analyseEcarts: true,
      iaPredicitions: false,
      multiSite: false,
      rhPlanningPaie: true
    },
    hebergementTypes: ["Standard", "Suite Deluxe", "Bungalow Vue Mer", "Villa Familiale"],
    hebergementPacks: [
      {
        id: "chambre_seule",
        nom: "Chambre Seule (Logement Simple)",
        description: "Nuitée standard sans repas inclus.",
        typeCalcul: "par_chambre_nuit",
        prix: 0,
        isDefault: true
      },
      {
        id: "pdj_inclus",
        nom: "Formule Petit-Déjeuner (B&B)",
        description: "Nuitée avec buffet petit-déjeuner complet par personne.",
        typeCalcul: "par_personne_nuit",
        prix: 15000
      },
      {
        id: "demi_pension",
        nom: "Formule Demi-Pension",
        description: "Nuitée avec Petit-déjeuner et Dîner gastronomique inclus (hors boissons).",
        typeCalcul: "par_personne_nuit",
        prix: 45000
      },
      {
        id: "pension_complete",
        nom: "Formule Pension Complète",
        description: "Nuitée avec Petit-déjeuner, Déjeuner et Dîner inclus.",
        typeCalcul: "par_personne_nuit",
        prix: 75000
      },
      {
        id: "pack_romantique",
        nom: "Pack Forfait Séjour Romantique",
        description: "Chambre décorée avec fleurs, corbeille de fruits, cocktail et dîner aux chandelles.",
        typeCalcul: "forfait_fixe",
        prix: 120000
      }
    ],
    hebergementTaxes: [
      {
        id: "taxe_communale",
        nom: "Taxe Communale",
        description: "Taxe communale forfaitaire par séjour.",
        typeCalcul: "fixe",
        montant: 4000,
        actif: true
      },
      {
        id: "vignette_touristique",
        nom: "Vignette Touristique",
        description: "Vignette touristique par nuitée de séjour.",
        typeCalcul: "par_nuitee",
        montant: 5000,
        actif: true
      }
    ],
    menuCategories: [
      { id: "entrees", label: "Entrées", icon: "RamenDiningIcon" },
      { id: "plats", label: "Plats", icon: "RestaurantIcon" },
      { id: "desserts", label: "Desserts", icon: "CakeIcon" },
      { id: "boissons", label: "Boissons & Vins", icon: "LocalCafeIcon" },
      { id: "tapas", label: "Tapas & Cocktails", icon: "RestaurantIcon" }
    ],
    tableZones: ["Terrasse Océan", "Salle Intérieure", "Jardin Pergola", "Bar Lounge"],
    stockFamilles: ["Restaurant", "Hebergement"],
    stockSousCategories: ["viandes", "poissons", "legumes", "feculents", "epicerie", "boissons", "alcools", "produits_accueil", "linge", "entretien"],
    evenementTypes: ["banquet", "seminaire", "mariage", "musique", "anniversaire"]
  };

  await db.doc(`${tPath}/publicConfig/main`).set(publicConfig);
  await db.doc(`${tPath}/config/main`).set(config);
  await db.doc(`tenants/${TARGET_TENANT}`).set({ createdAt: new Date().toISOString() }, { merge: true });

  // 2. PURGE SÉLECTIVE DES SOUS-COLLECTIONS DEMO (SÉCURISÉE)
  console.log("2/9 Nettoyage propre et sécurisé des sous-collections 'demo'...");
  const collectionsToClean = [
    "chambres",
    "clients",
    "reservations",
    "tables",
    "menu",
    "fiches-techniques",
    "commandes",
    "factures",
    "counters",
    "stock",
    "mouvements-stock",
    "employes",
    "planning_shifts",
    "pointages",
    "avances_salaire",
    "bulletins_paie",
    "evenements"
  ];

  for (const col of collectionsToClean) {
    const snap = await db.collection(`${tPath}/${col}`).get();
    if (!snap.empty) {
      const batch = db.batch();
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }

  // 3. SEED DU STOCK CENTRALISÉ (RESTAURANT & HÉBERGEMENT)
  console.log("3/9 Création du stock centralisé avec seuils d'alertes & pertes justifiées...");
  
  const stockItemsData = [
    // RESTAURANT
    { id: "stk_zebu", nom: "Filet de Zébu Prime", famille: "Restaurant", sousCategorie: "viandes", unite: "kg", stock: 35, stockTheorique: 38, seuilMin: 10, prixUnitaire: 28000, pertesJustifiees: [{ quantite: 1, motif: "Parage et dégraissage excessif", date: "2026-10-18T10:00:00.000Z" }] },
    { id: "stk_camarons", nom: "Camarons Royaux de Madagascar", famille: "Restaurant", sousCategorie: "poissons", unite: "kg", stock: 15, stockTheorique: 15, seuilMin: 5, prixUnitaire: 45000 },
    { id: "stk_riz", nom: "Riz Rouge de l'Imerina", famille: "Restaurant", sousCategorie: "feculents", unite: "kg", stock: 80, stockTheorique: 80, seuilMin: 20, prixUnitaire: 3500 },
    { id: "stk_patate", nom: "Pommes de Terre Locales", famille: "Restaurant", sousCategorie: "legumes", unite: "kg", stock: 50, stockTheorique: 50, seuilMin: 15, prixUnitaire: 4000 },
    { id: "stk_vanille", nom: "Gousses de Vanille Bourbon (Sambava)", famille: "Restaurant", sousCategorie: "epicerie", unite: "paquet", stock: 8, stockTheorique: 8, seuilMin: 3, prixUnitaire: 30000 },
    { id: "stk_thb", nom: "Bière THB 65cl", famille: "Restaurant", sousCategorie: "boissons", unite: "bouteille", stock: 120, stockTheorique: 122, seuilMin: 24, prixUnitaire: 5000, pertesJustifiees: [{ quantite: 2, motif: "Casse lors du déchargement casiers", date: "2026-10-17T14:30:00.000Z" }] },
    { id: "stk_eau_vive", nom: "Eau Minérale Eau Vive 1.5L", famille: "Restaurant", sousCategorie: "boissons", unite: "bouteille", stock: 18, stockTheorique: 20, seuilMin: 24, prixUnitaire: 2500 }, // ALERTE STOCK BAS ! (18 <= 24)
    { id: "stk_coca", nom: "Coca-Cola 33cl Verre", famille: "Restaurant", sousCategorie: "boissons", unite: "bouteille", stock: 48, stockTheorique: 48, seuilMin: 20, prixUnitaire: 3000 },
    { id: "stk_rhum", nom: "Rhum Arrangé Vanille & Épices", famille: "Restaurant", sousCategorie: "alcools", unite: "bouteille", stock: 10, stockTheorique: 10, seuilMin: 4, prixUnitaire: 25000 },
    { id: "stk_cafe", nom: "Café Arabica d'Itasy Moulu", famille: "Restaurant", sousCategorie: "epicerie", unite: "kg", stock: 4, stockTheorique: 6, seuilMin: 5, prixUnitaire: 22000 }, // ALERTE STOCK BAS ! (4 <= 5)
    { id: "stk_legumes", nom: "Légumes Frais du Marché (Tomates, Oignons)", famille: "Restaurant", sousCategorie: "legumes", unite: "kg", stock: 22, stockTheorique: 25, seuilMin: 10, prixUnitaire: 4500 },
    
    // HÉBERGEMENT (Housekeeping)
    { id: "stk_savon", nom: "Savonnette d'Accueil Baobab 50g", famille: "Hebergement", sousCategorie: "produits_accueil", unite: "piece", stock: 180, stockTheorique: 180, seuilMin: 50, prixUnitaire: 2500 },
    { id: "stk_gel", nom: "Gel Douche & Shampoing 40ml", famille: "Hebergement", sousCategorie: "produits_accueil", unite: "piece", stock: 35, stockTheorique: 45, seuilMin: 50, prixUnitaire: 2000 }, // ALERTE STOCK BAS ! (35 <= 50)
    { id: "stk_serviette", nom: "Serviettes de Bain Coton Grand Format", famille: "Hebergement", sousCategorie: "linge", unite: "piece", stock: 50, stockTheorique: 50, seuilMin: 20, prixUnitaire: 35000 },
    { id: "stk_draps", nom: "Draps Lit Double 100% Coton", famille: "Hebergement", sousCategorie: "linge", unite: "piece", stock: 32, stockTheorique: 32, seuilMin: 15, prixUnitaire: 60000 },
    { id: "stk_pq", nom: "Papier Toilette Écologique", famille: "Hebergement", sousCategorie: "entretien", unite: "paquet", stock: 90, stockTheorique: 90, seuilMin: 40, prixUnitaire: 1800 }
  ];

  for (const s of stockItemsData) {
    await db.doc(`${tPath}/stock/${s.id}`).set({
      ...s,
      tenantId: TARGET_TENANT,
      updatedAt: new Date().toISOString()
    });
  }

  // 4. SEED DU MENU & DES FICHES TECHNIQUES (INTERCONNECTÉS AU STOCK)
  console.log("4/9 Création du Menu et des Fiches Techniques reliées aux ingrédients...");
  
  const menuWithFiches = [
    {
      menuId: "menu_salade_tomates",
      ficheId: "ft_salade_tomates",
      nom: "Salade de Tomates Bio au Combava",
      categorieId: "entrees",
      prix: 18000,
      photoUrl: "https://images.unsplash.com/photo-1592417817098-8f3d69109853?auto=format&fit=crop&w=600&q=80",
      portions: 1,
      ingredients: [
        { produitId: "stk_legumes", quantite: 0.25, unite: "kg" }
      ]
    },
    {
      menuId: "menu_zebu_frites",
      ficheId: "ft_zebu_frites",
      nom: "Pavé de Zébu Prime Grillé & Frites Maison",
      categorieId: "plats",
      prix: 32000,
      photoUrl: "https://images.unsplash.com/photo-1600891964599-f61ba0e24092?auto=format&fit=crop&w=600&q=80",
      portions: 1,
      ingredients: [
        { produitId: "stk_zebu", quantite: 0.25, unite: "kg" },
        { produitId: "stk_patate", quantite: 0.20, unite: "kg" }
      ]
    },
    {
      menuId: "menu_camarons_riz",
      ficheId: "ft_camarons_riz",
      nom: "Camarons Royaux au Beurre d'Ail & Riz Rouge",
      categorieId: "plats",
      prix: 42000,
      photoUrl: "https://images.unsplash.com/photo-1559742811-822873691df8?auto=format&fit=crop&w=600&q=80",
      portions: 1,
      ingredients: [
        { produitId: "stk_camarons", quantite: 0.25, unite: "kg" },
        { produitId: "stk_riz", quantite: 0.15, unite: "kg" }
      ]
    },
    {
      menuId: "menu_creme_brulee",
      ficheId: "ft_creme_brulee",
      nom: "Crème Brûlée à la Vanille Bourbon de Sambava",
      categorieId: "desserts",
      prix: 16000,
      photoUrl: "https://images.unsplash.com/photo-1470124182917-cc6e71b22ecc?auto=format&fit=crop&w=600&q=80",
      portions: 1,
      ingredients: [
        { produitId: "stk_vanille", quantite: 0.05, unite: "paquet" }
      ]
    },
    {
      menuId: "menu_thb",
      ficheId: "ft_thb",
      nom: "Bière THB Fraîche 65cl",
      categorieId: "boissons",
      prix: 9000,
      photoUrl: "https://images.unsplash.com/photo-1608270586620-248524c67de9?auto=format&fit=crop&w=600&q=80",
      portions: 1,
      ingredients: [
        { produitId: "stk_thb", quantite: 1, unite: "bouteille" }
      ]
    },
    {
      menuId: "menu_eau_vive",
      ficheId: "ft_eau_vive",
      nom: "Eau Minérale Eau Vive 1.5L",
      categorieId: "boissons",
      prix: 6000,
      photoUrl: "https://images.unsplash.com/photo-1548839140-29a749e1bc4e?auto=format&fit=crop&w=600&q=80",
      portions: 1,
      ingredients: [
        { produitId: "stk_eau_vive", quantite: 1, unite: "bouteille" }
      ]
    },
    {
      menuId: "menu_cafe",
      ficheId: "ft_cafe",
      nom: "Café Expresso Pur Arabica d'Itasy",
      categorieId: "boissons",
      prix: 5000,
      photoUrl: "https://images.unsplash.com/photo-1510591509098-f4fdc6d0ff04?auto=format&fit=crop&w=600&q=80",
      portions: 1,
      ingredients: [
        { produitId: "stk_cafe", quantite: 0.02, unite: "kg" }
      ]
    },
    {
      menuId: "menu_punch",
      ficheId: "ft_punch",
      nom: "Cocktail Punch Coco & Rhum Arrangé",
      categorieId: "tapas",
      prix: 18000,
      photoUrl: "https://images.unsplash.com/photo-1514362545857-3bc16c4c7d1b?auto=format&fit=crop&w=600&q=80",
      portions: 1,
      ingredients: [
        { produitId: "stk_rhum", quantite: 0.1, unite: "bouteille" }
      ]
    },
    {
      menuId: "menu_tapas_brochettes",
      ficheId: "ft_tapas_brochettes",
      nom: "Assiette de Tapas Créoles (Brochettes & Samoussas)",
      categorieId: "tapas",
      prix: 22000,
      photoUrl: "https://images.unsplash.com/photo-1541544741938-0af808871cc0?auto=format&fit=crop&w=600&q=80",
      portions: 1,
      ingredients: [
        { produitId: "stk_zebu", quantite: 0.1, unite: "kg" },
        { produitId: "stk_legumes", quantite: 0.1, unite: "kg" }
      ]
    }
  ];

  for (const item of menuWithFiches) {
    // 1. Créer la fiche technique
    await db.doc(`${tPath}/fiches-techniques/${item.ficheId}`).set({
      id: item.ficheId,
      menuItemId: item.menuId,
      portions: item.portions,
      ingredients: item.ingredients,
      tenantId: TARGET_TENANT,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });

    // 2. Créer l'item du menu
    await db.doc(`${tPath}/menu/${item.menuId}`).set({
      id: item.menuId,
      nom: item.nom,
      categorieId: item.categorieId,
      prix: item.prix,
      photoUrl: item.photoUrl,
      enabled: true,
      ficheTechniqueId: item.ficheId,
      tenantId: TARGET_TENANT,
      createdAt: new Date().toISOString()
    });
  }

  // 5. SEED DES CHAMBRES HÔTELIÈRES
  console.log("5/9 Création des 8 chambres et bungalows...");
  const chambresData = [
    { id: "ch_01", numero: "01", nom: "Bungalow 01 - Vue Océan", categorie: "Bungalow Vue Mer", capacite: 2, tarif_base: 180000, statut: "occupee", ordre: 1 },
    { id: "ch_02", numero: "02", nom: "Bungalow 02 - Vue Océan", categorie: "Bungalow Vue Mer", capacite: 2, tarif_base: 180000, statut: "libre", ordre: 2 },
    { id: "ch_03", numero: "03", nom: "Bungalow 03 - Jardin Tropical", categorie: "Standard", capacite: 2, tarif_base: 120000, statut: "libre", ordre: 3 },
    { id: "ch_04", numero: "101", nom: "Chambre 101 - Confort", categorie: "Standard", capacite: 2, tarif_base: 110000, statut: "libre", ordre: 4 },
    { id: "ch_05", numero: "102", nom: "Chambre 102 - Confort", categorie: "Standard", capacite: 2, tarif_base: 110000, statut: "libre", ordre: 5 },
    { id: "ch_06", numero: "201", nom: "Suite 201 - Baobab Deluxe", categorie: "Suite Deluxe", capacite: 3, tarif_base: 260000, statut: "occupee", ordre: 6 },
    { id: "ch_07", numero: "202", nom: "Suite 202 - Horizon Deluxe", categorie: "Suite Deluxe", capacite: 3, tarif_base: 260000, statut: "libre", ordre: 7 },
    { id: "ch_08", numero: "301", nom: "Villa Famille - 4 Chambres", categorie: "Villa Familiale", capacite: 6, tarif_base: 420000, statut: "occupee", ordre: 8 }
  ];

  for (const c of chambresData) {
    await db.doc(`${tPath}/chambres/${c.id}`).set({
      ...c,
      tenantId: TARGET_TENANT,
      createdAt: new Date().toISOString()
    });
  }

  // 6. SEED DES CLIENTS (CRM SOURCE UNIQUE DE VÉRITÉ)
  console.log("6/9 Création du répertoire Clients (CRM)...");
  const clientsData = [
    {
      id: "cli_rakoto",
      nom: "Dr. Jean-Pierre Rakotomalala",
      telephone: "034 11 222 33",
      email: "jp.rakoto@moov.mg",
      adresse: "Lot II M 45 Antanimena, Antananarivo",
      pays: "Madagascar",
      type: "Fidèle",
      tags: "VIP, Demi-Pension",
      origine: "Client Direct"
    },
    {
      id: "cli_dubois",
      nom: "Famille Dubois (Thomas & Sophie)",
      telephone: "+33 6 12 34 56 78",
      email: "thomas.dubois@free.fr",
      adresse: "14 Rue des Lilas, 69003 Lyon",
      pays: "France",
      type: "Particulier",
      tags: "Famille, B&B",
      origine: "Site Web"
    },
    {
      id: "cli_orange",
      nom: "Société Orange Madagascar (Séminaire)",
      telephone: "032 00 111 22",
      email: "direction.rh@orange.mg",
      adresse: "Ankorondrano, Antananarivo",
      pays: "Madagascar",
      type: "Entreprise",
      tags: "Corporate, Groupe, Pension Complète",
      origine: "Partenaire Commercial"
    },
    {
      id: "cli_jenkins",
      nom: "Sarah Jenkins & Michael Brown",
      telephone: "+44 7700 900123",
      email: "sarah.jenkins@gmail.com",
      adresse: "22 Baker Street, London",
      pays: "Royaume-Uni",
      type: "Touriste",
      tags: "Pack Romantique, Honeymoon",
      agenceVoyage: "Lemur Safari Madagascar",
      origine: "Agence de Voyage"
    },
    {
      id: "cli_mada_voyages",
      nom: "Madagascar Tourisme Voyages",
      telephone: "020 22 456 78",
      email: "reservations@madavoyages.mg",
      adresse: "Analakely, Antananarivo",
      pays: "Madagascar",
      type: "Agence",
      tags: "Agence Partenaire",
      agenceVoyage: "Madagascar Tourisme Voyages",
      origine: "Agence de Voyage"
    },
    {
      id: "cli_passage",
      nom: "Client de passage",
      telephone: "-",
      email: "",
      adresse: "",
      type: "Comptoir",
      tags: "Bar, Snack",
      origine: "Passage"
    }
  ];

  for (const cl of clientsData) {
    await db.doc(`${tPath}/clients/${cl.id}`).set({
      ...cl,
      tenantId: TARGET_TENANT,
      createdAt: new Date().toISOString()
    });
  }

  // 7. SEED DES TABLES RESTO & COMMANDES
  console.log("7/9 Création des Tables et Commandes actives...");
  const tablesData = [
    { id: "T1", numero: "T1", capacite: 4, emplacement: "Terrasse Océan", statut: "occupee" },
    { id: "T2", numero: "T2", capacite: 2, emplacement: "Terrasse Océan", statut: "libre" },
    { id: "T3", numero: "T3", capacite: 4, emplacement: "Terrasse Océan", statut: "reservee" },
    { id: "T4", numero: "T4", capacite: 4, emplacement: "Salle Intérieure", statut: "occupee" },
    { id: "T5", numero: "T5", capacite: 2, emplacement: "Salle Intérieure", statut: "libre" },
    { id: "T6", numero: "T6", capacite: 6, emplacement: "Jardin Pergola", statut: "libre" },
    { id: "T7", numero: "T7", capacite: 8, emplacement: "Jardin Pergola", statut: "libre" },
    { id: "T8", numero: "T8", capacite: 4, emplacement: "Bar Lounge", statut: "libre" }
  ];

  for (const tb of tablesData) {
    await db.doc(`${tPath}/tables/${tb.id}`).set({
      ...tb,
      tenantId: TARGET_TENANT,
      updatedAt: new Date().toISOString()
    });
  }

  // 8. SEED DES RÉSERVATIONS HÉBERGEMENT & RESTAURATION (ANCRÉES EN OCTOBRE 2026)
  console.log("8/9 Création des Séjours, Réservations interconnectées, Factures & RH...");

  // Réservation 1 : Dr. Rakotomalala (En cours, arrivée le 18/10, départ le 21/10)
  const resa1 = {
    id: "res_rakoto_01",
    type: "hebergement",
    clientId: "cli_rakoto",
    chambreId: "ch_01",
    chambreIds: ["ch_01"],
    dateDebut: "2026-10-18T14:00:00.000Z",
    dateFin: "2026-10-21T11:00:00.000Z",
    nbPersonnes: 2,
    statut: "arrivee",
    packId: "demi_pension",
    packNom: "Formule Demi-Pension",
    packPrix: 45000,
    packTypeCalcul: "par_personne_nuit",
    accompte: 200000,
    methodePaiementAccompte: "MVola",
    gracePeriodMinutes: 30,
    notes: "Client VIP. Décoration fleurs fraîches dans la chambre demandée.",
    stays: [
      {
        id: "stay_rakoto_1",
        chambreId: "ch_01",
        dateDebut: "2026-10-18T14:00:00.000Z",
        dateFin: "2026-10-21T11:00:00.000Z",
        nuits: 3,
        tarifBase: 180000,
        statut: "arrivee",
        nbPersonnes: 2,
        packId: "demi_pension",
        packNom: "Formule Demi-Pension",
        packPrix: 45000,
        packTypeCalcul: "par_personne_nuit",
        invoiceId: "fac_rakoto_01"
      }
    ],
    tenantId: TARGET_TENANT,
    createdAt: "2026-10-15T09:30:00.000Z"
  };

  // Réservation 2 : Famille Dubois (En cours, arrivée le 17/10, départ le 22/10)
  const resa2 = {
    id: "res_dubois_01",
    type: "hebergement",
    clientId: "cli_dubois",
    chambreId: "ch_08",
    chambreIds: ["ch_08"],
    dateDebut: "2026-10-17T14:00:00.000Z",
    dateFin: "2026-10-22T11:00:00.000Z",
    nbPersonnes: 4,
    statut: "arrivee",
    packId: "pdj_inclus",
    packNom: "Formule Petit-Déjeuner (B&B)",
    packPrix: 15000,
    packTypeCalcul: "par_personne_nuit",
    accompte: 600000,
    methodePaiementAccompte: "Virement Bancaire",
    gracePeriodMinutes: 30,
    notes: "Séjour familial. Deux lits d'appoint préparés.",
    stays: [
      {
        id: "stay_dubois_1",
        chambreId: "ch_08",
        dateDebut: "2026-10-17T14:00:00.000Z",
        dateFin: "2026-10-22T11:00:00.000Z",
        nuits: 5,
        tarifBase: 420000,
        statut: "arrivee",
        nbPersonnes: 4,
        packId: "pdj_inclus",
        packNom: "Formule Petit-Déjeuner (B&B)",
        packPrix: 15000,
        packTypeCalcul: "par_personne_nuit"
      }
    ],
    tenantId: TARGET_TENANT,
    createdAt: "2026-10-10T11:00:00.000Z"
  };

  // Réservation 3 : Sarah Jenkins & Michael Brown (Arrivée aujourd'hui 19 Octobre !)
  const resa3 = {
    id: "res_jenkins_01",
    type: "hebergement",
    clientId: "cli_jenkins",
    chambreId: "ch_06",
    chambreIds: ["ch_06"],
    dateDebut: "2026-10-19T14:00:00.000Z",
    dateFin: "2026-10-23T11:00:00.000Z",
    nbPersonnes: 2,
    statut: "confirmee",
    packId: "pack_romantique",
    packNom: "Pack Forfait Séjour Romantique",
    packPrix: 120000,
    packTypeCalcul: "forfait_fixe",
    accompte: 400000,
    methodePaiementAccompte: "Carte Bancaire",
    gracePeriodMinutes: 30,
    notes: "Voyage de noces. Champagne au frais dans la Suite 201.",
    stays: [
      {
        id: "stay_jenkins_1",
        chambreId: "ch_06",
        dateDebut: "2026-10-19T14:00:00.000Z",
        dateFin: "2026-10-23T11:00:00.000Z",
        nuits: 4,
        tarifBase: 260000,
        statut: "confirmee",
        nbPersonnes: 2,
        packId: "pack_romantique",
        packNom: "Pack Forfait Séjour Romantique",
        packPrix: 120000,
        packTypeCalcul: "forfait_fixe"
      }
    ],
    tenantId: TARGET_TENANT,
    createdAt: "2026-10-12T14:00:00.000Z"
  };

  // Réservation 4 : Orange Madagascar — Séminaire Groupe Multi-Chambres (23 au 26 Octobre)
  const resa4 = {
    id: "res_orange_seminaire",
    type: "hebergement",
    clientId: "cli_orange",
    chambreIds: ["ch_03", "ch_04", "ch_05"],
    dateDebut: "2026-10-23T14:00:00.000Z",
    dateFin: "2026-10-26T11:00:00.000Z",
    nbPersonnes: 6,
    statut: "confirmee",
    packId: "pension_complete",
    packNom: "Formule Pension Complète",
    packPrix: 75000,
    packTypeCalcul: "par_personne_nuit",
    gracePeriodMinutes: 30,
    notes: "Séminaire de direction. 3 chambres réservées. Proforma PRO-2026-0001 émise.",
    stays: [
      {
        id: "stay_orange_1",
        chambreId: "ch_03",
        dateDebut: "2026-10-23T14:00:00.000Z",
        dateFin: "2026-10-26T11:00:00.000Z",
        nuits: 3,
        tarifBase: 120000,
        statut: "confirmee",
        nbPersonnes: 2,
        packId: "pension_complete",
        packNom: "Formule Pension Complète",
        packPrix: 75000,
        packTypeCalcul: "par_personne_nuit",
        invoiceId: "pro_orange_01"
      },
      {
        id: "stay_orange_2",
        chambreId: "ch_04",
        dateDebut: "2026-10-23T14:00:00.000Z",
        dateFin: "2026-10-26T11:00:00.000Z",
        nuits: 3,
        tarifBase: 110000,
        statut: "confirmee",
        nbPersonnes: 2,
        packId: "pension_complete",
        packNom: "Formule Pension Complète",
        packPrix: 75000,
        packTypeCalcul: "par_personne_nuit",
        invoiceId: "pro_orange_01"
      },
      {
        id: "stay_orange_3",
        chambreId: "ch_05",
        dateDebut: "2026-10-23T14:00:00.000Z",
        dateFin: "2026-10-26T11:00:00.000Z",
        nuits: 3,
        tarifBase: 110000,
        statut: "confirmee",
        nbPersonnes: 2,
        packId: "pension_complete",
        packNom: "Formule Pension Complète",
        packPrix: 75000,
        packTypeCalcul: "par_personne_nuit",
        invoiceId: "pro_orange_01"
      }
    ],
    tenantId: TARGET_TENANT,
    createdAt: "2026-10-14T08:00:00.000Z"
  };

  // Réservation 5 : Séjour terminé la semaine dernière (12 au 16 Octobre) avec Facture soldée
  const resa5 = {
    id: "res_mada_voyages_01",
    type: "hebergement",
    clientId: "cli_mada_voyages",
    chambreId: "ch_02",
    chambreIds: ["ch_02"],
    dateDebut: "2026-10-12T14:00:00.000Z",
    dateFin: "2026-10-16T11:00:00.000Z",
    nbPersonnes: 2,
    statut: "terminee",
    packId: "demi_pension",
    packNom: "Formule Demi-Pension",
    packPrix: 45000,
    packTypeCalcul: "par_personne_nuit",
    gracePeriodMinutes: 30,
    stays: [
      {
        id: "stay_mada_1",
        chambreId: "ch_02",
        dateDebut: "2026-10-12T14:00:00.000Z",
        dateFin: "2026-10-16T11:00:00.000Z",
        nuits: 4,
        tarifBase: 180000,
        statut: "terminee",
        nbPersonnes: 2,
        packId: "demi_pension",
        packNom: "Formule Demi-Pension",
        packPrix: 45000,
        packTypeCalcul: "par_personne_nuit",
        invoiceId: "fac_mada_01"
      }
    ],
    tenantId: TARGET_TENANT,
    createdAt: "2026-10-05T10:00:00.000Z"
  };

  // Réservation 6 : Table Restaurant réservée pour ce soir 19 Octobre à 19h30
  const resa6 = {
    id: "res_resto_ce_soir",
    type: "restaurant",
    clientId: "cli_rakoto",
    tableId: "T3",
    tableIds: ["T3"],
    dateDebut: "2026-10-19T19:30:00.000Z",
    heure: "19:30",
    heureDebut: "19:30",
    duree: 90,
    nbPersonnes: 4,
    statut: "confirmee",
    gracePeriodMinutes: 15,
    notes: "Dîner gastronomique au bord de l'eau. Table préparée.",
    tenantId: TARGET_TENANT,
    createdAt: "2026-10-19T09:00:00.000Z"
  };

  const reservations = [resa1, resa2, resa3, resa4, resa5, resa6];
  for (const r of reservations) {
    await db.doc(`${tPath}/reservations/${r.id}`).set(r);
  }

  // COMMANDES RESTO ACTIVES (Table T1 et Table T4)
  const commandesData = [
    {
      id: "cmd_01",
      reservationId: "table_T1",
      menuItemId: "menu_zebu_frites",
      quantite: 1,
      statut: "servie",
      noteSpeciale: "Cuisson saignante",
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-19T12:15:00.000Z"
    },
    {
      id: "cmd_02",
      reservationId: "table_T1",
      menuItemId: "menu_thb",
      quantite: 1,
      statut: "servie",
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-19T12:05:00.000Z"
    },
    {
      id: "cmd_03",
      reservationId: "table_T1",
      menuItemId: "menu_creme_brulee",
      quantite: 1,
      statut: "envoyee",
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-19T12:40:00.000Z"
    },
    {
      id: "cmd_04",
      reservationId: "table_T4",
      menuItemId: "menu_camarons_riz",
      quantite: 2,
      statut: "envoyee",
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-19T12:35:00.000Z"
    },
    {
      id: "cmd_05",
      reservationId: "table_T4",
      menuItemId: "menu_punch",
      quantite: 2,
      statut: "servie",
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-19T12:20:00.000Z"
    }
  ];

  for (const cmd of commandesData) {
    await db.doc(`${tPath}/commandes/${cmd.id}`).set(cmd);
  }

  // FACTURES & PROFORMAS (CONFORMES AUX RÈGLES FISCALES & SÉPARATION DES SÉQUENCES)
  // Compteurs séquentiels
  await db.doc(`${tPath}/counters/factures_2026`).set({ current: 2 });
  await db.doc(`${tPath}/counters/proformas_2026`).set({ current: 1 });

  const facturesData = [
    // 1. Facture Soldée Séjour Mada Voyages
    {
      id: "fac_mada_01",
      numero: "DEMO-2026-0001",
      typeDocument: "facture",
      date: "2026-10-16T10:00:00.000Z",
      dueDate: "2026-10-16T10:00:00.000Z",
      datePaiement: "2026-10-16T10:30:00.000Z",
      reservationId: "res_mada_voyages_01",
      stayIds: ["stay_mada_1"],
      clientId: "cli_mada_voyages",
      clientNom: "Madagascar Tourisme Voyages",
      clientTelephone: "020 22 456 78",
      clientEmail: "reservations@madavoyages.mg",
      agenceVoyage: "Madagascar Tourisme Voyages",
      source: "Hebergement",
      lignes: [
        { description: "Nuitée Bungalow Vue Mer (Ch. 02) — 4 nuits", qte: 4, pu: 180000 },
        { description: "Supplément Demi-Pension (2 pers x 4 nuits)", qte: 8, pu: 45000 },
        { description: "Taxe Communale de séjour", qte: 1, pu: 4000 },
        { description: "Vignette Touristique (4 nuitées)", qte: 4, pu: 5000 }
      ],
      sousTotal: 1104000,
      remisePourcentage: 5,
      remiseMontant: 55200,
      totalTTC: 1048800,
      modePaiement: "virement",
      statut: "payee",
      notes: "Facture réglée par virement bancaire BNI Madagascar.",
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-16T10:00:00.000Z"
    },
    // 2. Facture Restaurant Comptoir Soldée par MVola
    {
      id: "fac_resto_01",
      numero: "DEMO-2026-0002",
      typeDocument: "facture",
      date: "2026-10-18T21:00:00.000Z",
      dueDate: "2026-10-18T21:00:00.000Z",
      datePaiement: "2026-10-18T21:05:00.000Z",
      clientId: "cli_passage",
      clientNom: "Client de passage",
      clientTelephone: "-",
      source: "Restaurant",
      lignes: [
        { description: "Pavé de Zébu Prime Grillé & Frites Maison", qte: 2, pu: 32000, menuItemId: "menu_zebu_frites" },
        { description: "Bière THB Fraîche 65cl", qte: 2, pu: 9000, menuItemId: "menu_thb" },
        { description: "Crème Brûlée Vanille Bourbon", qte: 1, pu: 16000, menuItemId: "menu_creme_brulee" }
      ],
      sousTotal: 98000,
      totalTTC: 98000,
      modePaiement: "mobile_money",
      statut: "payee",
      notes: "Règlement MVola réf. TX-984210.",
      stockDecremente: true,
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-18T21:00:00.000Z"
    },
    // 3. Facture Émise pour Dr. Rakotomalala (En attente du solde, Acompte reçu par MVola)
    {
      id: "fac_rakoto_01",
      numero: "DEMO-2026-0003",
      typeDocument: "facture",
      date: "2026-10-18T14:30:00.000Z",
      dueDate: "2026-10-21T11:00:00.000Z",
      reservationId: "res_rakoto_01",
      stayIds: ["stay_rakoto_1"],
      clientId: "cli_rakoto",
      clientNom: "Dr. Jean-Pierre Rakotomalala",
      clientTelephone: "034 11 222 33",
      clientEmail: "jp.rakoto@moov.mg",
      source: "Hebergement",
      lignes: [
        { description: "Nuitée Bungalow Vue Mer (Ch. 01) — 3 nuits", qte: 3, pu: 180000 },
        { description: "Formule Demi-Pension (2 pers x 3 nuits)", qte: 6, pu: 45000 },
        { description: "Taxe Communale de séjour", qte: 1, pu: 4000 },
        { description: "Vignette Touristique (3 nuitées)", qte: 3, pu: 5000 }
      ],
      sousTotal: 829000,
      totalTTC: 829000,
      accompte: 200000,
      methodePaiementAccompte: "MVola",
      modePaiement: "mobile_money",
      statut: "emise",
      notes: "Acompte de 200 000 Ar encaissé par MVola à l'arrivée. Solde de 629 000 Ar au check-out.",
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-18T14:30:00.000Z"
    },
    // 4. PROFORMA N° PRO-2026-0001 (Séminaire Orange Madagascar du 23 au 26 Octobre)
    {
      id: "pro_orange_01",
      numero: "PRO-2026-0001",
      typeDocument: "proforma",
      date: "2026-10-14T08:30:00.000Z",
      dueDate: "2026-10-22T18:00:00.000Z",
      reservationId: "res_orange_seminaire",
      stayIds: ["stay_orange_1", "stay_orange_2", "stay_orange_3"],
      clientId: "cli_orange",
      clientNom: "Société Orange Madagascar (Séminaire)",
      clientTelephone: "032 00 111 22",
      clientEmail: "direction.rh@orange.mg",
      source: "Hebergement",
      lignes: [
        { description: "Séjour Bungalow 03 (3 nuits x 120 000 Ar)", qte: 3, pu: 120000 },
        { description: "Séjour Chambre 101 (3 nuits x 110 000 Ar)", qte: 3, pu: 110000 },
        { description: "Séjour Chambre 102 (3 nuits x 110 000 Ar)", qte: 3, pu: 110000 },
        { description: "Forfait Séminaire Pension Complète (6 pers x 3 jours)", qte: 18, pu: 75000 },
        { description: "Mise à disposition Salle Plénière & Vidéoprojecteur", qte: 3, pu: 150000 },
        { description: "Pauses Café Expresso d'Itasy & Mignardises", qte: 6, pu: 25000 }
      ],
      sousTotal: 2970000,
      remisePourcentage: 10,
      remiseMontant: 297000,
      totalTTC: 2673000,
      statut: "emise",
      notes: "Devis Proforma valable jusqu'au 22/10/2026. Bon de commande requis.",
      tenantId: TARGET_TENANT,
      createdAt: "2026-10-14T08:30:00.000Z"
    }
  ];

  for (const f of facturesData) {
    await db.doc(`${tPath}/factures/${f.id}`).set(f);
  }

  // ÉVÉNEMENT PRESTIGE (Ce samedi 24 Octobre)
  const evenementPrestige = {
    id: "evt_jazz_baobab",
    nom: "Soirée Gastronomique & Jazz Océan",
    date: "2026-10-24",
    heures: "19:30–23:30",
    nb: 45,
    contact: "M. Andry R. (Direction Partenariats)",
    statut: "confirme",
    type: "musique",
    montantTotal: 1850000,
    notes: "Menu dégustation 4 services, concert acoustique live sur la terrasse.",
    tenantId: TARGET_TENANT,
    createdAt: "2026-10-10T12:00:00.000Z"
  };
  await db.doc(`${tPath}/evenements/${evenementPrestige.id}`).set(evenementPrestige);

  // 9. MODULE RESSOURCES HUMAINES & PAIE
  console.log("9/9 Création du personnel, planning de la semaine, présences & bulletins de paie...");

  const employesData = [
    {
      id: "emp_001",
      matricule: "EMP-001",
      nom: "RAKOTOARISOA",
      prenom: "Hanta",
      departement: "reception",
      poste: "Chef de Réception",
      typeContrat: "CDI",
      dateEmbauche: "2024-01-15",
      statut: "actif",
      telephone: "034 55 111 22",
      email: "hanta.rakoto@demo.mg",
      salaireBase: 850000,
      modePaiement: "virement",
      assujettiCnaps: true,
      cnapsNumber: "1029384756",
      assujettiOstie: true,
      ostieNumber: "OST-5541",
      assujettiIrsa: true,
      nbEnfantsCharge: 2
    },
    {
      id: "emp_002",
      matricule: "EMP-002",
      nom: "RAZAFINDRABE",
      prenom: "Tiana",
      departement: "cuisine",
      poste: "Chef Cuisinier",
      typeContrat: "CDI",
      dateEmbauche: "2023-06-01",
      statut: "actif",
      telephone: "033 44 222 33",
      email: "tiana.chef@demo.mg",
      salaireBase: 1100000,
      modePaiement: "virement",
      assujettiCnaps: true,
      cnapsNumber: "2039485761",
      assujettiOstie: true,
      ostieNumber: "OST-3329",
      assujettiIrsa: true,
      nbEnfantsCharge: 1
    },
    {
      id: "emp_003",
      matricule: "EMP-003",
      nom: "RASOANANHARY",
      prenom: "Bakoly",
      departement: "hebergement",
      poste: "Gouvernante / Lingerie",
      typeContrat: "CDI",
      dateEmbauche: "2024-03-01",
      statut: "actif",
      telephone: "032 77 333 44",
      salaireBase: 600000,
      modePaiement: "especes",
      assujettiCnaps: true,
      assujettiOstie: true,
      assujettiIrsa: true,
      nbEnfantsCharge: 3
    },
    {
      id: "emp_004",
      matricule: "EMP-004",
      nom: "ANDRIANINA",
      prenom: "Toky",
      departement: "restaurant",
      poste: "Chef de Rang / Serveur",
      typeContrat: "CDI",
      dateEmbauche: "2024-05-10",
      statut: "actif",
      telephone: "034 88 444 55",
      salaireBase: 550000,
      modePaiement: "mobile_money",
      coordonneesPaiement: {
        fournisseurMobile: "MVola",
        numeroMobile: "034 88 444 55"
      },
      assujettiCnaps: true,
      assujettiOstie: true,
      assujettiIrsa: true,
      nbEnfantsCharge: 0
    },
    {
      id: "emp_005",
      matricule: "EMP-005",
      nom: "RANDRIANASOLO",
      prenom: "Faly",
      departement: "bar",
      poste: "Barman & Mixologue",
      typeContrat: "CDD",
      dateEmbauche: "2024-07-01",
      statut: "actif",
      telephone: "033 11 555 66",
      salaireBase: 580000,
      modePaiement: "mobile_money",
      coordonneesPaiement: {
        fournisseurMobile: "Orange Money",
        numeroMobile: "033 11 555 66"
      },
      assujettiCnaps: true,
      assujettiOstie: true,
      assujettiIrsa: true,
      nbEnfantsCharge: 0
    },
    {
      id: "emp_006",
      matricule: "EMP-006",
      nom: "RAMANANDRAIBE",
      prenom: "Nirina",
      departement: "direction",
      poste: "Comptable & Trésorière",
      typeContrat: "CDI",
      dateEmbauche: "2023-11-01",
      statut: "actif",
      telephone: "034 99 666 77",
      email: "nirina.compta@demo.mg",
      salaireBase: 950000,
      modePaiement: "virement",
      assujettiCnaps: true,
      assujettiOstie: true,
      assujettiIrsa: true,
      nbEnfantsCharge: 1
    }
  ];

  for (const emp of employesData) {
    await db.doc(`${tPath}/employes/${emp.id}`).set({
      ...emp,
      tenantId: TARGET_TENANT,
      createdAt: new Date().toISOString()
    });
  }

  // PLANNING DE LA SEMAINE COURANTE (19 au 25 Octobre 2026)
  const currentWeekDays = [
    "2026-10-19",
    "2026-10-20",
    "2026-10-21",
    "2026-10-22",
    "2026-10-23",
    "2026-10-24",
    "2026-10-25"
  ];

  let shiftCounter = 1;
  for (const day of currentWeekDays) {
    // Réception : Hanta
    await db.doc(`${tPath}/planning_shifts/shift_${shiftCounter++}`).set({
      employeId: "emp_001",
      employeNom: "RAKOTOARISOA Hanta",
      departement: "reception",
      date: day,
      heureDebut: "07:00",
      heureFin: "15:00",
      type: "travail",
      posteAffecte: "Accueil, Check-ins et Gestion Caisse",
      statut: "confirme",
      tenantId: TARGET_TENANT
    });

    // Cuisine : Chef Tiana
    await db.doc(`${tPath}/planning_shifts/shift_${shiftCounter++}`).set({
      employeId: "emp_002",
      employeNom: "RAZAFINDRABE Tiana",
      departement: "cuisine",
      date: day,
      heureDebut: "10:30",
      heureFin: "21:30",
      pauseMinutes: 120,
      type: "coupure",
      posteAffecte: "Service Chaud & Fiches Techniques",
      statut: "confirme",
      tenantId: TARGET_TENANT
    });

    // Housekeeping : Bakoly (Repos le dimanche)
    const isSunday = day === "2026-10-25";
    await db.doc(`${tPath}/planning_shifts/shift_${shiftCounter++}`).set({
      employeId: "emp_003",
      employeNom: "RASOANANHARY Bakoly",
      departement: "hebergement",
      date: day,
      heureDebut: isSunday ? "00:00" : "08:00",
      heureFin: isSunday ? "00:00" : "16:00",
      type: isSunday ? "repos" : "travail",
      posteAffecte: isSunday ? "Jour de repos hebdomadaire" : "Nettoyage Chambres et Gestion du Linge",
      statut: "confirme",
      tenantId: TARGET_TENANT
    });

    // Service Resto : Toky
    await db.doc(`${tPath}/planning_shifts/shift_${shiftCounter++}`).set({
      employeId: "emp_004",
      employeNom: "ANDRIANINA Toky",
      departement: "restaurant",
      date: day,
      heureDebut: "11:00",
      heureFin: "22:00",
      pauseMinutes: 120,
      type: "coupure",
      posteAffecte: "Service Terrasse & Prise de commandes",
      statut: "confirme",
      tenantId: TARGET_TENANT
    });

    // Bar : Faly
    await db.doc(`${tPath}/planning_shifts/shift_${shiftCounter++}`).set({
      employeId: "emp_005",
      employeNom: "RANDRIANASOLO Faly",
      departement: "bar",
      date: day,
      heureDebut: "15:00",
      heureFin: "23:00",
      type: "travail",
      posteAffecte: "Bar Lounge & Cocktails",
      statut: "confirme",
      tenantId: TARGET_TENANT
    });
  }

  // POINTAGES RÉCENTS (18 et 19 Octobre 2026)
  const pointages = [
    { id: "emp_001_2026-10-18", employeId: "emp_001", employeNom: "RAKOTOARISOA Hanta", date: "2026-10-18", heureArriveeReelle: "06:55", heureDepartReelle: "15:05", heuresNormales: 8, heuresSup: 0, statut: "present", validePar: "Direction" },
    { id: "emp_002_2026-10-18", employeId: "emp_002", employeNom: "RAZAFINDRABE Tiana", date: "2026-10-18", heureArriveeReelle: "10:25", heureDepartReelle: "22:00", heuresNormales: 8, heuresSup: 1, statut: "present", validePar: "Direction" },
    { id: "emp_001_2026-10-19", employeId: "emp_001", employeNom: "RAKOTOARISOA Hanta", date: "2026-10-19", heureArriveeReelle: "06:58", heuresNormales: 8, heuresSup: 0, statut: "present", validePar: "En cours" }
  ];

  for (const pt of pointages) {
    await db.doc(`${tPath}/pointages/${pt.id}`).set({
      ...pt,
      tenantId: TARGET_TENANT,
      createdAt: new Date().toISOString()
    });
  }

  // AVANCE SUR SALAIRE POUR OCTOBRE
  await db.doc(`${tPath}/avances_salaire/av_toky_oct`).set({
    id: "av_toky_oct",
    employeId: "emp_004",
    employeNom: "ANDRIANINA Toky",
    moisConcerne: "2026-10",
    dateDemande: "2026-10-10",
    dateVersement: "2026-10-11",
    montant: 100000,
    motif: "Frais scolaires rentrée des classes",
    statut: "approuve",
    modeVersement: "mobile_money",
    referencePaiement: "TX-MVOLA-448102",
    tenantId: TARGET_TENANT,
    createdAt: "2026-10-10T09:00:00.000Z"
  });

  // BULLETINS DE PAIE POUR SEPTEMBRE 2026 (VALIDÉS & CONFORMES AUX NORMES MADAGASCAR)
  const bulletins = [
    {
      id: "pay_2026_09_001",
      numero: "PAY-2026-09-001",
      employeId: "emp_001",
      employeNom: "RAKOTOARISOA Hanta",
      employeMatricule: "EMP-001",
      poste: "Chef de Réception",
      departement: "reception",
      periode: "2026-09",
      dateEmission: "2026-09-30T17:00:00.000Z",
      datePaiement: "2026-10-02T10:00:00.000Z",
      heuresNormales: 173.33,
      heuresSup25: 0,
      heuresSup50: 0,
      heuresSup100: 0,
      salaireBase: 850000,
      montantHeuresSup: 0,
      primes: [{ id: "p1", nom: "Prime de responsabilité et assiduité", montant: 50000, type: "fixe" }],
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
      statut: "paye",
      tenantId: TARGET_TENANT
    },
    {
      id: "pay_2026_09_002",
      numero: "PAY-2026-09-002",
      employeId: "emp_002",
      employeNom: "RAZAFINDRABE Tiana",
      employeMatricule: "EMP-002",
      poste: "Chef Cuisinier",
      departement: "cuisine",
      periode: "2026-09",
      dateEmission: "2026-09-30T17:00:00.000Z",
      datePaiement: "2026-10-02T10:00:00.000Z",
      heuresNormales: 173.33,
      heuresSup25: 8,
      heuresSup50: 0,
      heuresSup100: 0,
      salaireBase: 1100000,
      montantHeuresSup: 63460,
      primes: [{ id: "p2", nom: "Prime de rendement cuisine", montant: 80000, type: "fixe" }],
      totalPrimes: 80000,
      avantagesEnNature: 0,
      salaireBrut: 1243460,
      cotisationsSalariales: [
        { nom: "CNaPS (1%)", base: 1243460, taux: 1, montant: 12435 },
        { nom: "OSTIE / Santé (1%)", base: 1243460, taux: 1, montant: 12435 }
      ],
      totalCotisationsSalariales: 24870,
      irsa: 72800,
      avancesDeduites: 0,
      retenuesAbsences: 0,
      autresRetenues: 0,
      totalRetenues: 97670,
      salaireNet: 1145790,
      modePaiement: "virement",
      statut: "paye",
      tenantId: TARGET_TENANT
    }
  ];

  for (const b of bulletins) {
    await db.doc(`${tPath}/bulletins_paie/${b.id}`).set(b);
  }

  console.log("\n=======================================================");
  console.log("🎉 POPULATION DÉMO RÉUSSIE AVEC SUCCÈS !");
  console.log("=======================================================");
  console.log("Tous les modules sont désormais interconnectés à 100% :");
  console.log("✔️ Établissement : Hôtel & Eco-Lodge Le Baobab (Démo)");
  console.log("✔️ Stock : 16 articles (Restaurant & Hébergement) avec seuils d'alertes & pertes");
  console.log("✔️ Menu : 9 spécialités reliées aux fiches techniques et stocks réels");
  console.log("✔️ Hébergement : 8 chambres & bungalows, 3 séjours en cours aujourd'hui");
  console.log("✔️ CRM : 6 fiches clients respectant les règles d'intégrité et conventions");
  console.log("✔️ Resto : 8 tables avec 2 tables actives et commandes réelles");
  console.log("✔️ Factures : Séquence officielle DEMO-2026-XXXX et proforma PRO-2026-0001 étanche");
  console.log("✔️ RH : 6 employés, planning complet du 19 au 25 Octobre, pointages et paie");
  console.log("=======================================================\n");

  process.exit(0);
}

runSeed().catch((err) => {
  console.error("❌ Erreur lors de l'exécution du seed:", err);
  process.exit(1);
});
