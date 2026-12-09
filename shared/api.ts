// Types partagés pour ResiPro (Multi-tenant)
import { addDaysToYMD, toHotelYMD } from "./hotelDates";

export type Role =
  | "admin"
  | "direction"
  | "dircom"
  | "resp_hebergement"
  | "reception"
  | "resp_resto"
  | "chef_salle"
  | "serveur"
  | "staff_resto"
  | "cuisine"
  | "bar"
  | "comptoir"
  | "economat"
  | "comptable";

export interface Client {
  id: string;
  nom: string;
  telephone: string;
  email?: string;
  adresse?: string;
  pays?: string;
  type?: string;
  tags?: string;
  reference?: string;
  preferences_alimentaires?: string;
  agenceVoyage?: string;
  origine?: string;
  createdBy?: string;
  archivedAt?: string;
  archivedBy?: string;
}

export interface Chambre {
  id: string;
  numero: string;
  categorie: string;
  capacite: number;
  tarif_base: number;
  statut: "libre" | "occupee" | "maintenance";
  ordre?: number;
  archivedAt?: string;
  archivedBy?: string;
}

export interface ChambreMaintenance {
  id: string;
  chambreId: string;
  dateDebut: string; // ISO ou YYYY-MM-DD (canonique)
  dateFin: string;   // ISO ou YYYY-MM-DD (canonique)
  notes?: string;
  resolved?: boolean;
  // Champs historiques Oka Lodge (ADR-003)
  start?: string;
  end?: string;
}

export function normalizeMaintenanceInterval(
  m: Pick<ChambreMaintenance, "dateDebut" | "dateFin" | "start" | "end">
): { startYMD: string; endYMD: string } | null {
  const startYMD = toHotelYMD(m.dateDebut || m.start);
  if (!startYMD) return null;
  let endYMD = toHotelYMD(m.dateFin || m.end);
  if (!endYMD || endYMD <= startYMD) {
    endYMD = addDaysToYMD(startYMD, 1);
  }
  return { startYMD, endYMD };
}

export function isRoomInMaintenanceDuring(
  room: Pick<Chambre, "id" | "statut"> | undefined | null,
  maintenances: ChambreMaintenance[] | undefined | null,
  startYMD: string,
  endYMD: string
): boolean {
  if (!room || !startYMD) return false;
  const effectiveEnd = endYMD && endYMD > startYMD ? endYMD : addDaysToYMD(startYMD, 1);
  const roomMaintenances = (maintenances || []).filter((m) => m.chambreId === room.id);

  if (roomMaintenances.length > 0) {
    return roomMaintenances.some((m) => {
      const interval = normalizeMaintenanceInterval(m);
      if (!interval) return false;
      return interval.startYMD < effectiveEnd && interval.endYMD > startYMD;
    });
  }

  return room.statut === "maintenance";
}

export interface TableResto {
  id: string;
  numero: string;
  capacite: number;
  emplacement?: string;
  statut: "libre" | "reservee" | "occupee";
  assignedReservationId?: string;
}

export type StayStatus =
  | "en_attente"
  | "confirmee"
  | "arrivee"
  | "terminee"
  | "annulee"
  | "no_show";

export interface Stay {
  id: string; // Ex: "stay_1", "stay_2"
  chambreId: string;
  dateDebut: string; // ISO
  dateFin: string; // ISO
  nuits?: number;
  statut?: StayStatus;
  nbPersonnes?: number;
  tarifBase?: number;
  packId?: string;
  packNom?: string;
  packPrix?: number;
  packTypeCalcul?: "par_personne_nuit" | "par_chambre_nuit" | "forfait_fixe" | string;
  invoiceId?: string; // ID de la proforma ou facture liée
  notes?: string;
}

export interface ReservationChambreDetail {
  chambreId: string;
  dateDebut: string; // ISO
  dateFin: string; // ISO
  nuits?: number;
  tarifBase?: number;
}

export interface Reservation {
  id: string;
  type: "hebergement" | "restaurant" | "evenement";
  clientId?: string;
  chambreId?: string;
  chambreIds?: string[];
  chambresDetails?: ReservationChambreDetail[];
  stays?: Stay[]; // Liste des séjours rattachés au dossier
  tableId?: string;
  tableIds?: string[];
  dateDebut: string; // ISO
  dateFin?: string; // ISO
  heure?: string; // HH:mm (heures pleines)
  heureDebut?: string; // HH:mm (avec minutes précises pour le planning dynamique)
  heureArrivee?: string; // HH:mm (heure réelle d'arrivée du client)
  heureDepart?: string; // HH:mm (heure réelle de départ du client)
  duree?: number; // durée en minutes (par défaut 60)
  nbPersonnes?: number;
  packId?: string;
  packNom?: string;
  packPrix?: number;
  packTypeCalcul?: "par_personne_nuit" | "par_chambre_nuit" | "forfait_fixe" | string;
  accompte?: number;
  methodePaiementAccompte?: string;
  statut:
    | "en_attente"
    | "confirmee"
    | "arrivee"
    | "terminee"
    | "annulee"
    | "no_show";
  gracePeriodMinutes: number;
  notes?: string;
  dateYMD?: string;
  moisYMD?: string;
  createdBy?: string;
  updatedBy?: string;
}

export type { HebergementPack, HebergementTaxe } from "./tenant";

export interface MenuItem {
  id: string;
  categorieId: string;
  nom: string;
  prix: number;
  photoUrl?: string;
  enabled: boolean;
  variants?: { nom: string; priceDelta: number }[];
  ficheTechniqueId?: string;
  coutMatiere?: number;
  margePourcent?: number;
}

export interface Substitution {
  removedProduitId: string;
  addedProduitId: string;
  removedNom: string;
  addedNom: string;
  quantite: number; // Quantité de remplacement à déduire
  unite: string;
}

export interface Commande {
  id: string;
  reservationId: string;
  menuItemId: string;
  quantite: number;
  statut: "saisie" | "envoyee" | "servie" | "annulee";
  motifAnnulation?: string;
  noteSpeciale?: string; // Ajouté pour les changements/concessions
  substitutions?: Substitution[]; // Pour la déduction dynamique de stock
  createdAt: string; // ISO
}

export type FamilleStock = string;
export type SousCategorieStock = string;
export type UniteStock = string;

export interface StockProduit {
  id: string;
  nom: string;
  famille: FamilleStock;
  sousCategorie: SousCategorieStock;
  unite: UniteStock;
  stock: number; // Stock réel (inventaire)
  stockTheorique?: number; // Stock calculé (achats - ventes)
  seuilMin: number;
  photoUrl?: string;
  dailySummary?: any;
  prixUnitaire?: number; // Prix moyen d'achat
  dernierInventaire?: string; // ISO date du dernier inventaire
  pertesJustifiees?: { id?: string; quantite: number; motif: string; date: string }[];
  archivedAt?: string;
  archivedBy?: string;
}

export type TypeMouvementStock =
  | "Achat"
  | "Consommation"
  | "Restitution"
  | "Perte"
  | "Ajustement";

export interface MouvementStock {
  id: string;
  produitId: string;
  produitNom?: string;
  unite?: UniteStock;
  type: TypeMouvementStock;
  quantite: number; // toujours > 0
  delta?: number; // signé (-quantite ou +quantite)
  factureId?: string;
  commandeId?: string;
  dateYMD?: string; // YYYY-MM-DD UTC+3
  moisYMD?: string; // YYYY-MM
  note?: string;
  createdAt: string; // ISO
  userId?: string;
}

export interface FactureLigne {
  id?: string;
  stayId?: string; // ID du séjour rattaché (traçabilité multi-séjours)
  stayPeriodText?: string; // Ex: "Séjour du 10/10/2026 au 12/10/2026 — Ch. 101"
  description: string;
  qte: number;
  pu: number;
  menuItemId?: string; // Ajouté pour décrémenter le stock
  noteSpeciale?: string; // Pour l'impression
  substitutions?: Substitution[]; // Pour la déduction dynamique de stock lors de la facturation/service
}

export interface Facture {
  id: string;
  numero: string;
  typeDocument?: "facture" | "proforma" | "devis";
  date: string; // ISO
  dueDate?: string; // ISO - échéance
  datePaiement?: string; // ISO - date de règlement
  reservationId?: string; // Réservation principale (historique)
  reservationIds?: string[]; // IDs des réservations liées
  stayIds?: string[]; // IDs des séjours regroupés sur cette facture
  clientId?: string;
  clientNom: string;
  clientTelephone?: string;
  clientEmail?: string;
  clientAdresse?: string;
  agenceVoyage?: string; // Nom de l'agence de voyage partenaire si applicable
  source: "Hebergement" | "Restaurant" | "Evenement";
  lignes: FactureLigne[];
  sousTotal?: number; // Total brut avant remise
  remisePourcentage?: number; // Taux de rabais/remise (0 à 10%)
  remiseMontant?: number; // Montant du rabais en Ariary
  totalTTC: number; // Total Net à payer
  accompte?: number; // Acompte payé
  montantPaye?: number; // Net cumulé encaissé (journal paiements / accompte)
  hasPaymentLedger?: boolean; // Indique si la trésorerie de cette facture est pilotée par la collection paiements
  methodePaiementAccompte?: string; // Mode de paiement de l'acompte
  modePaiement?: "especes" | "mobile_money" | "carte" | "virement" | "cheque" | string;
  statut: "emise" | "payee" | "annulee";
  notes?: string;
  createdBy?: string;
  numeroProformaInitiale?: string; // Référence du devis / proforma initial si converti
  dateProformaInitiale?: string; // Date d'émission du devis initial
  stockDecremente?: boolean; // Indique si les ingrédients du stock ont été décomptés
  dateYMD?: string; // YYYY-MM-DD UTC+3
  moisYMD?: string; // YYYY-MM
  updatedAt?: string; // Date ISO de dernière mise à jour
}

export type TypePaiement = "acompte" | "reglement" | "remboursement";

export interface Paiement {
  id: string;
  factureId: string;
  factureNumero?: string;
  reservationId?: string;
  clientId?: string;
  clientNom?: string;
  type: TypePaiement;
  montant: number; // Strictement > 0
  modePaiement: "especes" | "mobile_money" | "carte" | "virement" | "cheque" | string;
  datePaiement: string; // ISO
  dateYMD: string; // YYYY-MM-DD UTC+3
  moisYMD: string; // YYYY-MM
  reference?: string;
  note?: string;
  createdAt: string;
  createdBy?: string;
}

export interface Utilisateur {
  id: string;
  nom: string;
  login: string;
  email?: string;
  role: string;
  statut?: string;
}

export interface Parametres {
  checkInHour: string; // HH:mm
  checkOutHour: string; // HH:mm
  restoSlotDefaultHours: number;
  enableTariffGrids: boolean;
  invoiceNumberFormat: string;
  currency: string;
  invoicePrefix?: string;
  currencySymbol?: string;
  breakfastPrice?: number;
  eventRatePerPerson?: number;
}

// Session d'un événement multi-jours ou dates séparées
export interface EvenementSession {
  id: string;
  date: string; // yyyy-MM-dd
  heures: string; // HH:mm–HH:mm
  nb?: number; // Couverts attendus pour cette séance
  notes?: string;
}

// Événement (avec support multi-jours et tarif manuel)
export interface Evenement {
  id: string;
  nom: string;
  date: string; // yyyy-MM-dd (date principale ou première séance)
  heures: string; // HH:mm–HH:mm
  nb: number; // couverts attendus totaux (informatif)
  contact: string;
  sessions?: EvenementSession[]; // Séances multiples ou dates séparées
  montantTotal?: number; // Montant global convenu avec le client (saisi manuellement par l'établissement)
  factureId?: string; // Facture ou proforma liée
  notes?: string;
  statut?: "planifie" | "confirme" | "annule";
  type?: string;
}

export function generateUniqueStayId(): string {
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `stay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Retourne la liste des séjours d'une réservation avec repli transparent pour les réservations historiques
 */
export function getReservationStays(r: Reservation): Stay[] {
  const staysCount = r.stays?.length || 0;
  const detailsCount = r.chambresDetails?.length || 0;

  // Si chambresDetails contient plus de séjours que stays (ex: cas historique où un ancien bug avait tronqué stays à 1 seul élément),
  // on privilégie chambresDetails pour ne perdre aucun segment de séjour.
  if (detailsCount > staysCount && r.chambresDetails) {
    return r.chambresDetails.map((cd, idx) => ({
      id: `${r.id}_cd_${idx}`,
      chambreId: cd.chambreId,
      dateDebut: cd.dateDebut,
      dateFin: cd.dateFin,
      nuits: cd.nuits,
      tarifBase: cd.tarifBase,
      statut: r.statut,
      nbPersonnes: r.nbPersonnes || 1,
      packId: r.packId,
      packNom: r.packNom,
      packPrix: r.packPrix,
      packTypeCalcul: r.packTypeCalcul,
    }));
  }

  if (staysCount > 0 && r.stays) return r.stays;
  if (detailsCount > 0 && r.chambresDetails) {
    return r.chambresDetails.map((cd, idx) => ({
      id: `${r.id}_cd_${idx}`,
      chambreId: cd.chambreId,
      dateDebut: cd.dateDebut,
      dateFin: cd.dateFin,
      nuits: cd.nuits,
      tarifBase: cd.tarifBase,
      statut: r.statut,
      nbPersonnes: r.nbPersonnes || 1,
      packId: r.packId,
      packNom: r.packNom,
      packPrix: r.packPrix,
      packTypeCalcul: r.packTypeCalcul,
    }));
  }
  const defaultChambreId = (r.chambreIds && r.chambreIds[0]) || r.chambreId || "";
  const sStart = new Date(r.dateDebut);
  const sEnd = r.dateFin ? new Date(r.dateFin) : new Date(sStart.getTime() + 86400000);
  const diffTime = sEnd.getTime() - sStart.getTime();
  const calculatedNights = Math.max(1, Math.round(diffTime / 86400000));

  return [
    {
      id: `${r.id}_s0`,
      chambreId: defaultChambreId,
      dateDebut: r.dateDebut,
      dateFin: r.dateFin || sEnd.toISOString(),
      nuits: calculatedNights,
      statut: r.statut,
      nbPersonnes: r.nbPersonnes || 1,
      packId: r.packId,
      packNom: r.packNom,
      packPrix: r.packPrix,
      packTypeCalcul: r.packTypeCalcul,
    },
  ];
}

/**
 * Détermine si un document de facturation est une proforma ou un devis (non comptabilisé en caisse officielle)
 */
export function isProformaDocument(f?: Pick<Facture, "typeDocument" | "numero"> | null): boolean {
  if (!f) return false;
  if (f.typeDocument === "proforma" || f.typeDocument === "devis") return true;
  if (f.numero && String(f.numero).startsWith("PRO-")) return true;
  return false;
}

/**
 * Détermine si un document est une facture officielle active (comptabilisée dans le CA et le suivi fiscal)
 */
export function isOfficialInvoice(f?: Pick<Facture, "typeDocument" | "numero" | "statut"> | null): boolean {
  if (!f) return false;
  if (isProformaDocument(f)) return false;
  if (f.statut === "annulee") return false;
  return !f.typeDocument || f.typeDocument === "facture";
}

/**
 * Vérifie l'appartenance stricte d'une facture ou proforma à une réservation parente.
 * Ne se base JAMAIS uniquement sur stayIds pour éviter les collisions inter-dossiers (ex: "stay_1").
 */
export function doesInvoiceBelongToReservation(
  f: Pick<Facture, "id" | "reservationId" | "reservationIds"> | null | undefined,
  reservation: Pick<Reservation, "id" | "stays"> | null | undefined
): boolean {
  if (!f || !reservation) return false;
  if (f.reservationId === reservation.id) return true;
  if (Array.isArray(f.reservationIds) && f.reservationIds.includes(reservation.id)) return true;

  // Rétrocompatibilité legacy : document sans reservationId ni reservationIds lié par stay.invoiceId
  const hasExplicitParent = Boolean(f.reservationId) || Boolean(f.reservationIds && f.reservationIds.length > 0);
  if (!hasExplicitParent && (reservation.stays || []).some((s) => s.invoiceId === f.id)) {
    return true;
  }
  return false;
}

function doesInvoiceCoverStay(f: Facture, stay: Stay): boolean {
  if (Array.isArray(f.stayIds) && f.stayIds.length > 0) {
    return f.stayIds.includes(stay.id);
  }
  if (stay.invoiceId === f.id) return true;
  // Document legacy global (sans stayIds renseigné) : couvre tous les séjours de la réservation parente
  return !f.stayIds || f.stayIds.length === 0;
}

/**
 * Retourne la facture officielle active couvrant un séjour précis au sein de sa réservation parente.
 */
export function getStayOfficialInvoice(
  reservation: Reservation,
  stayId: string,
  factures: Facture[]
): Facture | undefined {
  if (!reservation || !stayId || !factures || factures.length === 0) return undefined;
  const stays = getReservationStays(reservation);
  const stay = stays.find((s) => s.id === stayId);
  if (!stay) return undefined;

  return factures.find(
    (f) =>
      isOfficialInvoice(f) &&
      doesInvoiceBelongToReservation(f, reservation) &&
      doesInvoiceCoverStay(f, stay)
  );
}

/**
 * Retourne la proforma / devis actif couvrant un séjour précis au sein de sa réservation parente.
 */
export function getStayActiveProforma(
  reservation: Reservation,
  stayId: string,
  factures: Facture[]
): Facture | undefined {
  if (!reservation || !stayId || !factures || factures.length === 0) return undefined;
  const stays = getReservationStays(reservation);
  const stay = stays.find((s) => s.id === stayId);
  if (!stay) return undefined;

  return factures.find(
    (f) =>
      isProformaDocument(f) &&
      f.statut !== "annulee" &&
      doesInvoiceBelongToReservation(f, reservation) &&
      doesInvoiceCoverStay(f, stay)
  );
}

/**
 * Vérifie si une réservation est couverte par au moins une facture officielle active :
 * - "per_reservation" : true dès qu'une facture officielle active appartient au dossier
 * - "per_stay" (défaut Oka Lodge) : true uniquement si tous les séjours actifs (non annulés / no_show) sont facturés
 */
export function hasDefinitiveInvoice(
  reservation: Reservation,
  factures: Facture[],
  billingMode: "per_stay" | "per_reservation" = "per_stay"
): boolean {
  if (!reservation || !factures || factures.length === 0) return false;
  const linkedOfficial = factures.filter(
    (f) => isOfficialInvoice(f) && doesInvoiceBelongToReservation(f, reservation)
  );
  if (linkedOfficial.length === 0) return false;

  if (billingMode === "per_reservation") {
    return true;
  }

  const activeStays = getReservationStays(reservation).filter(
    (s) => s.statut !== "annulee" && s.statut !== "no_show"
  );
  if (activeStays.length === 0) return false;

  return activeStays.every((s) => Boolean(getStayOfficialInvoice(reservation, s.id, linkedOfficial)));
}

/**
 * Récupère le devis / proforma actif lié à une réservation (appartenance parente stricte exigée).
 */
export function getActiveProforma(reservation: Reservation, factures: Facture[]): Facture | undefined {
  if (!reservation || !factures || factures.length === 0) return undefined;
  const stays = getReservationStays(reservation);
  return factures.find((f) => {
    if (!isProformaDocument(f) || f.statut === "annulee") return false;
    if (!doesInvoiceBelongToReservation(f, reservation)) return false;
    if (f.stayIds && f.stayIds.length > 0) {
      return stays.some((s) => f.stayIds?.includes(s.id));
    }
    return true;
  });
}

/**
 * Détermine si une réservation est en attente de facturation définitive (séjour actif sans facture officielle).
 */
export function isReservationUninvoiced(
  reservation: Reservation,
  factures: Facture[],
  billingMode: "per_stay" | "per_reservation" = "per_stay"
): boolean {
  if (!reservation) return false;
  if (reservation.statut === "annulee" || reservation.statut === "no_show") return false;
  const activeStays = getReservationStays(reservation).filter(
    (s) => s.statut !== "annulee" && s.statut !== "no_show"
  );
  if (activeStays.length === 0) return false;
  return !hasDefinitiveInvoice(reservation, factures, billingMode);
}

// Demo API response used by the starter endpoints
export interface DemoResponse {
  message: string;
}

// ==========================================
// MODULE RESSOURCES HUMAINES & GESTION PAIE
// ==========================================

export type DepartementPersonnel =
  | "hebergement"
  | "restaurant"
  | "cuisine"
  | "bar"
  | "reception"
  | "economat"
  | "direction"
  | "technique"
  | "autre";

export type TypeContrat = "CDI" | "CDD" | "Extra" | "Saisonnier" | "Stage";

export type TypeShift =
  | "travail"
  | "coupure"
  | "repos"
  | "conge_paye"
  | "conge_maladie"
  | "absence_justifiee"
  | "absence_injustifiee"
  | "recuperation"
  | "formation";

export type ModePaiementSalaire = "especes" | "mobile_money" | "virement" | "cheque";

export interface Employe {
  id: string;
  matricule: string;
  nom: string;
  prenom: string;
  departement: DepartementPersonnel;
  poste: string;
  typeContrat: TypeContrat;
  dateEmbauche: string; // YYYY-MM-DD
  dateFinContrat?: string; // YYYY-MM-DD
  statut: "actif" | "conge" | "inactif";
  telephone: string;
  email?: string;
  cin?: string;
  adresse?: string;
  salaireBase: number; // Ariary mensuel
  tauxHoraire?: number; // Ariary par heure
  modePaiement: ModePaiementSalaire;
  coordonneesPaiement?: {
    fournisseurMobile?: "MVola" | "Orange Money" | "Airtel Money" | string;
    numeroMobile?: string;
    banque?: string;
    rib?: string;
  };
  // Cotisations et options flexibles
  assujettiCnaps: boolean;
  tauxCnapsSalarial?: number; // ex: 1%
  cnapsNumber?: string;
  assujettiOstie: boolean;
  tauxOstieSalarial?: number; // ex: 1%
  ostieNumber?: string;
  assujettiIrsa: boolean;
  nbEnfantsCharge?: number;
  userId?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PlanningShift {
  id: string;
  employeId: string;
  employeNom: string;
  departement: DepartementPersonnel;
  date: string; // YYYY-MM-DD
  heureDebut: string; // HH:mm
  heureFin: string; // HH:mm
  pauseMinutes?: number;
  type: TypeShift;
  posteAffecte?: string; // Ex: "Service Terrasse Midi", "Chambres Étage 1", "Plonge & Cuisine Chaud"
  tache?: string; // Instructions ou tâches spécifiques
  notes?: string;
  statut: "planifie" | "confirme" | "effectue" | "absent" | "retard";
  createdAt?: string;
  updatedAt?: string;
}

export interface PointagePresence {
  id: string;
  employeId: string;
  employeNom: string;
  date: string; // YYYY-MM-DD
  heureArriveeReelle?: string; // HH:mm
  heureDepartReelle?: string; // HH:mm
  heuresNormales: number;
  heuresSup: number;
  retardMinutes?: number;
  statut: "present" | "retard" | "absent_justifie" | "absent_injustifie" | "en_conge" | "repos";
  validePar?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AvanceSalaire {
  id: string;
  employeId: string;
  employeNom: string;
  moisConcerne: string; // YYYY-MM
  dateDemande: string; // YYYY-MM-DD
  dateVersement?: string; // YYYY-MM-DD
  montant: number; // Ariary
  motif: string;
  statut: "en_attente" | "approuve" | "deduit" | "refuse";
  modeVersement: ModePaiementSalaire;
  referencePaiement?: string;
  bulletinPaieId?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PrimeItem {
  id: string;
  nom: string;
  montant: number;
  type: "fixe" | "variable";
}

export interface CotisationItem {
  nom: string;
  base: number;
  taux: number;
  montant: number;
}

export interface BulletinPaie {
  id: string;
  numero: string; // ex: "PAY-2026-08-001"
  employeId: string;
  employeNom: string;
  employeMatricule: string;
  poste: string;
  departement: DepartementPersonnel;
  periode: string; // YYYY-MM
  dateEmission: string; // ISO
  datePaiement?: string; // ISO
  heuresNormales: number;
  hasPointagesSurPeriode?: boolean;
  heuresSup25: number;
  heuresSup50: number;
  heuresSup100: number;
  tauxHoraireApplique?: number;
  salaireBase: number;
  montantHeuresSup: number;
  montantHeuresSup25?: number;
  montantHeuresSup50?: number;
  montantHeuresSup100?: number;
  avanceIdsDeduites?: string[];
  primes: PrimeItem[];
  totalPrimes: number;
  avantagesEnNature: number;
  salaireBrut: number;
  cotisationsSalariales: CotisationItem[];
  totalCotisationsSalariales: number;
  irsa: number;
  avancesDeduites: number;
  retenuesAbsences: number;
  autresRetenues: number;
  totalRetenues: number;
  salaireNet: number;
  modePaiement: ModePaiementSalaire;
  detailsPaiement?: string;
  statut: "brouillon" | "valide" | "paye";
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

