import { addDaysToYMD, toHotelYMD } from "./hotelDates";

// Configuration et Types Multi-Tenant (SaaS) pour ResiPro

export interface HebergementPack {
  id: string;
  nom: string;
  description?: string;
  typeCalcul: "par_personne_nuit" | "par_chambre_nuit" | "forfait_fixe";
  prix: number; // Prix en Ariary (Ar)
  isDefault?: boolean;
}

export interface HebergementTaxe {
  id: string;
  nom: string;
  description?: string;
  typeCalcul: "fixe" | "par_nuitee" | "par_chambre_nuitee" | "par_personne_nuitee";
  scope?: "per_reservation" | "per_stay" | "per_night_per_room";
  montant: number; // Prix en Ariary (Ar)
  actif: boolean;
}

export const DEFAULT_HEBERGEMENT_TAXES: HebergementTaxe[] = [
  {
    id: "taxe_communale",
    nom: "Taxe Communale",
    description: "Taxe communale forfaitaire par séjour.",
    typeCalcul: "fixe",
    scope: "per_reservation",
    montant: 4000,
    actif: true,
  },
  {
    id: "vignette_touristique",
    nom: "Vignette Touristique",
    description: "Vignette touristique par nuitée de séjour.",
    typeCalcul: "par_nuitee",
    scope: "per_night_per_room",
    montant: 5000,
    actif: true,
  },
];

export interface TenantPolicies {
  dircomScope?: "all" | "own";
  billingMode?: "per_stay" | "per_reservation";
}

export const GRACE_PERIOD_DAYS = 5;

export interface TenantSubscription {
  status: "active" | "trial" | "expiring_soon" | "grace_period" | "expired" | "suspended";
  startDate: string; // Format YYYY-MM-DD
  endDate: string;   // Format YYYY-MM-DD
  plan: "standard" | "premium" | "custom";
  durationMonths?: number; // ex: 1, 3, 6, 12, ou 0 pour trial
  graceDays?: number;
  expiredMode?: "blocked" | "readonly";
  contactCommercial?: {
    nom?: string;
    telephone?: string;
    email?: string;
  };
  suspendedReason?: string;
  notes?: string;
}

export interface TenantConfig {
  id: string;
  nom: string;
  logoUrl: string;
  invoicePrefix: string;
  currency: string;
  currencySymbol: string;
  nif?: string; // NIF de l'établissement (ex: "À fournir par le client")
  stat?: string; // STAT de l'établissement (ex: "À fournir par le client")
  rcs?: string; // RCS de l'établissement si existant
  adresse?: string; // Adresse physique de l'établissement
  telephone?: string; // Téléphone officiel de l'établissement
  email?: string; // E-mail officiel de facturation
  rib?: string; // Relevé d'identité bancaire pour virement
  nomCompte?: string; // Nom du titulaire du compte bancaire (ex: SARL HOTEL ...)
  mvola?: string; // Numéro MVola (Mobile Money)
  nomCompteMvola?: string; // Nom du titulaire / compte MVola (ex: RAHANTAMALALA VERONIQUE Elisette ou OKA LODGE)
  ordreReglement?: "mvola_first" | "rib_first"; // Ordre d'affichage des conditions de règlement (défaut: "mvola_first")
  conditionsReglementNotes?: string; // Mention personnalisée additionnelle pour les conditions de règlement
  cachetSignatureUrl?: string; // URL de l'image de signature / cachet
  checkInHour: string;
  checkOutHour: string;
  restoSlotDefaultMinutes: number;
  breakfastPrice: number;
  eventRatePerPerson: number;
  subscription?: TenantSubscription;
  policies?: TenantPolicies;
  theme: {
    primary: string;
    secondary: string;
    gradient: string;
  };
  hebergementTypes: string[];
  hebergementPacks?: HebergementPack[];
  hebergementTaxes?: HebergementTaxe[];
  menuCategories: { id: string; label: string; icon?: string }[];
  tableZones: string[];
  stockFamilles: string[];
  stockSousCategories: string[];
  evenementTypes: string[];
  modules: {
    hebergement: boolean;
    restaurant: boolean;
    stock: boolean;
    fichesTechniques: boolean;
    analyseEcarts: boolean;
    iaPredicitions: boolean;
    multiSite: boolean;
    rhPlanningPaie?: boolean;
  };
}

export interface TenantPublicConfig {
  nom: string;
  logoUrl: string;
  nif?: string;
  stat?: string;
  rcs?: string;
  adresse?: string;
  telephone?: string;
  email?: string;
  rib?: string;
  nomCompte?: string;
  mvola?: string;
  nomCompteMvola?: string;
  ordreReglement?: "mvola_first" | "rib_first";
  conditionsReglementNotes?: string;
  cachetSignatureUrl?: string;
  subscription?: TenantSubscription;
  theme: {
    primary: string;
    secondary: string;
    gradient: string;
  };
}

function diffCivilDaysYMD(fromYMD: string, toYMD: string): number {
  const [fy, fm, fd] = fromYMD.split("-").map(Number);
  const [ty, tm, td] = toYMD.split("-").map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  const diff = Math.round((toUtc - fromUtc) / 86400000);
  return diff === 0 ? 0 : diff;
}

function resolveCommercialContact(sub?: TenantSubscription) {
  const commercialTel =
    sub?.contactCommercial?.telephone && !sub.contactCommercial.telephone.includes("00 000 00")
      ? sub.contactCommercial.telephone
      : "034 71 517 89";

  const commercialMail =
    sub?.contactCommercial?.email && !sub.contactCommercial.email.includes("reshpro.mg")
      ? sub.contactCommercial.email
      : "man.wrk@gmail.com";

  return {
    telephone: commercialTel,
    email: commercialMail,
    nom: sub?.contactCommercial?.nom || "Service Commercial ResiPro",
  };
}

export function computeSubscriptionSubUntilMs(sub?: TenantSubscription): number | undefined {
  if (!sub?.endDate) return undefined;
  const endYMD = toHotelYMD(sub.endDate);
  if (!endYMD) return undefined;

  const graceDays =
    typeof sub.graceDays === "number" && sub.graceDays >= 0
      ? Math.floor(sub.graceDays)
      : GRACE_PERIOD_DAYS;
  const graceEndYMD = addDaysToYMD(endYMD, graceDays);
  const dayAfterYMD = addDaysToYMD(graceEndYMD, 1);
  const [y, m, d] = dayAfterYMD.split("-").map(Number);
  if ([y, m, d].some(isNaN)) return undefined;

  // Fin de la journée de grâce en UTC+3 (23:59:59.999 UTC+3)
  return Date.UTC(y, m - 1, d, 0, 0, 0, 0) - 3 * 3600000 - 1;
}

/**
 * Calcul dynamique et sécurisé du statut d'abonnement, période de grâce et jours restants
 * basé strictement sur le calendrier civil hôtelier UTC+3 (sans effet fuseau local ni -0).
 */
export function getSubscriptionDetails(
  sub?: TenantSubscription,
  referenceDate: Date | string = new Date()
) {
  const contactCommercial = resolveCommercialContact(sub);
  const isSuspended = sub?.status === "suspended";
  const effectiveGraceDays =
    typeof sub?.graceDays === "number" && sub.graceDays >= 0
      ? Math.floor(sub.graceDays)
      : GRACE_PERIOD_DAYS;
  const expiredMode = sub?.expiredMode === "readonly" ? ("readonly" as const) : ("blocked" as const);

  const endYMD = sub?.endDate ? toHotelYMD(sub.endDate) : "";

  if (!sub || !endYMD) {
    return {
      status: isSuspended ? ("suspended" as const) : sub?.status === "trial" ? ("trial" as const) : ("active" as const),
      daysRemaining: isSuspended ? 0 : 999,
      isExpired: false,
      isExpiringSoon: false,
      isGracePeriod: false,
      graceDaysRemaining: 0,
      isBlocked: isSuspended,
      expiredMode,
      endDateFormatted: "",
      contactCommercial,
      suspendedReason: sub?.suspendedReason,
    };
  }

  const todayYMD = toHotelYMD(referenceDate) || toHotelYMD(new Date());
  const rawDaysRemaining = diffCivilDaysYMD(todayYMD, endYMD);

  const isPastEndDate = rawDaysRemaining < 0;
  const overdueDays = isPastEndDate ? -rawDaysRemaining : 0;

  // Période de grâce B2B : N jours civils après l'échéance sans couper le service opérationnel
  const isGracePeriod = !isSuspended && isPastEndDate && overdueDays <= effectiveGraceDays;
  const graceDaysRemaining = isGracePeriod
    ? Math.max(0, effectiveGraceDays - overdueDays + 1)
    : 0;

  // Blocage d'accès effectif (ferme) : suspension manuelle ou dépassement total de la période de grâce
  const isBlocked = isSuspended || (isPastEndDate && !isGracePeriod);
  const isExpired = isPastEndDate;
  const isExpiringSoon = !isPastEndDate && rawDaysRemaining <= 10;

  let calculatedStatus: "active" | "trial" | "expiring_soon" | "grace_period" | "expired" | "suspended" =
    "active";
  if (isSuspended) {
    calculatedStatus = "suspended";
  } else if (isBlocked) {
    calculatedStatus = "expired";
  } else if (isGracePeriod) {
    calculatedStatus = "grace_period";
  } else if (isExpiringSoon) {
    calculatedStatus = "expiring_soon";
  } else if (sub.status === "trial") {
    calculatedStatus = "trial";
  }

  const normalizedDaysRemaining = rawDaysRemaining <= 0 ? 0 : rawDaysRemaining;

  return {
    status: calculatedStatus,
    daysRemaining: normalizedDaysRemaining,
    isExpired,
    isExpiringSoon,
    isGracePeriod,
    graceDaysRemaining,
    isBlocked,
    expiredMode,
    endDateFormatted: sub.endDate,
    contactCommercial,
    suspendedReason: sub.suspendedReason,
  };
}
