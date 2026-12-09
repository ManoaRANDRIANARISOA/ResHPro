import { z } from "zod";
import {
  AvanceSalaire,
  BulletinPaie,
  CotisationItem,
  Employe,
  PointagePresence,
  PrimeItem,
} from "../api";

/**
 * Forfait mensuel contractuel légal (40h/semaine * 52 / 12).
 */
export const MONTHLY_CONTRACTUAL_HOURS = 173.33;

export const avanceSalaireCreateSchema = z.object({
  employeId: z.string().trim().min(1, "Veuillez sélectionner un salarié."),
  employeNom: z.string().trim().min(1, "Le nom du salarié est requis."),
  moisConcerne: z
    .string()
    .regex(/^\d{4}-\d{2}$/, "Le mois concerné doit être au format AAAA-MM."),
  dateDemande: z.string().trim().min(1, "La date de demande est requise."),
  dateVersement: z.string().optional(),
  montant: z
    .number({
      invalid_type_error: "Le montant de l'avance doit être un nombre.",
    })
    .finite("Le montant de l'avance doit être un nombre fini.")
    .positive("Le montant de l'avance doit être strictement supérieur à 0 Ar."),
  motif: z.string().trim().min(1, "Veuillez préciser un motif."),
  statut: z.enum(["en_attente", "approuve", "deduit", "refuse"]),
  modeVersement: z.enum(["especes", "mobile_money", "virement", "cheque"]),
  referencePaiement: z.string().optional(),
  bulletinPaieId: z.string().optional(),
  notes: z.string().optional(),
});

export const avanceSalaireUpdateSchema = avanceSalaireCreateSchema.partial();

/**
 * Valide la création d'une avance sur salaire (E15).
 */
export function validateAvanceSalaireCreate(
  input: Omit<AvanceSalaire, "id">
): Omit<AvanceSalaire, "id"> {
  const parsed = avanceSalaireCreateSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || "Avance sur salaire invalide.");
  }
  return parsed.data as Omit<AvanceSalaire, "id">;
}

/**
 * Valide une mise à jour partielle d'avance sur salaire (E15).
 */
export function validateAvanceSalaireUpdate(
  input: Partial<AvanceSalaire>
): Partial<AvanceSalaire> {
  const parsed = avanceSalaireUpdateSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || "Mise à jour d'avance invalide.");
  }
  return parsed.data as Partial<AvanceSalaire>;
}

/**
 * Filtre strictement les avances déductibles en paie (E15) :
 * uniquement `statut === "approuve"`, non déjà rattachées à un bulletin, et montant > 0.
 */
export function filterEligibleAvancesForPayroll(
  avances: AvanceSalaire[],
  employeId: string,
  periode: string
): AvanceSalaire[] {
  return (avances || []).filter(
    (a) =>
      a.employeId === employeId &&
      a.moisConcerne === periode &&
      a.statut === "approuve" &&
      !a.bulletinPaieId &&
      typeof a.montant === "number" &&
      Number.isFinite(a.montant) &&
      a.montant > 0
  );
}

/**
 * Détermine le taux horaire de base appliqué au calcul des heures supplémentaires.
 */
export function resolveHourlyRateForEmployee(
  employe: Pick<Employe, "salaireBase" | "tauxHoraire">
): number {
  if (
    typeof employe.tauxHoraire === "number" &&
    Number.isFinite(employe.tauxHoraire) &&
    employe.tauxHoraire > 0
  ) {
    return employe.tauxHoraire;
  }
  const base = Number.isFinite(employe.salaireBase) ? employe.salaireBase : 0;
  return Math.round(base / MONTHLY_CONTRACTUAL_HOURS);
}

export interface ComputeEmployeePayrollParams {
  employe: Employe;
  periode: string;
  pointages: PointagePresence[];
  avances: AvanceSalaire[];
  numero: string;
  dateEmission?: string;
}

/**
 * Source unique de calcul d'un bulletin de paie (E15, E16, §10.6).
 */
export function computeEmployeePayroll({
  employe,
  periode,
  pointages,
  avances,
  numero,
  dateEmission = new Date().toISOString(),
}: ComputeEmployeePayrollParams): Omit<BulletinPaie, "id"> {
  const empPointages = (pointages || []).filter(
    (p) => p.employeId === employe.id && (p.date || "").startsWith(periode)
  );
  const hasPointagesSurPeriode = empPointages.length > 0;

  // §10.6 : ne jamais écraser un 0h pointé réel par 173.33h
  const heuresNormales = hasPointagesSurPeriode
    ? Math.round(
        empPointages.reduce(
          (acc, p) =>
            acc + (typeof p.heuresNormales === "number" && Number.isFinite(p.heuresNormales) ? p.heuresNormales : 0),
          0
        ) * 100
      ) / 100
    : MONTHLY_CONTRACTUAL_HOURS;

  const heuresSupTotales = empPointages.reduce(
    (acc, p) => acc + (typeof p.heuresSup === "number" && Number.isFinite(p.heuresSup) ? p.heuresSup : 0),
    0
  );

  const tauxHoraireApplique = resolveHourlyRateForEmployee(employe);

  // Barème HS : 25% sur les 8 premières heures, 50% au-delà
  const hs25 = Math.round(Math.min(heuresSupTotales, 8) * 100) / 100;
  const hs50 = Math.round(Math.max(0, heuresSupTotales - 8) * 100) / 100;
  const hs100 = 0;

  const montantHeuresSup25 = Math.round(hs25 * tauxHoraireApplique * 1.25);
  const montantHeuresSup50 = Math.round(hs50 * tauxHoraireApplique * 1.5);
  const montantHeuresSup100 = Math.round(hs100 * tauxHoraireApplique * 2);
  const montantHeuresSup =
    montantHeuresSup25 + montantHeuresSup50 + montantHeuresSup100;

  // Avances approuvées uniquement (E15)
  const eligibleAvances = filterEligibleAvancesForPayroll(
    avances,
    employe.id,
    periode
  );
  const totalAvances = eligibleAvances.reduce((acc, a) => acc + a.montant, 0);
  const avanceIdsDeduites = eligibleAvances
    .map((a) => a.id)
    .filter((id): id is string => Boolean(id));

  const primes: PrimeItem[] = [];
  const totalPrimes = 0;

  const salaireBase = Number.isFinite(employe.salaireBase) ? employe.salaireBase : 0;
  const salaireBrut = salaireBase + montantHeuresSup + totalPrimes;

  const cotisations: CotisationItem[] = [];
  let totalCotisations = 0;

  if (employe.assujettiCnaps) {
    const tauxCnaps = employe.tauxCnapsSalarial || 0.01;
    const montantCnaps = Math.round(salaireBrut * tauxCnaps);
    cotisations.push({
      nom: "CNaPS (1% Salarié)",
      base: salaireBrut,
      taux: tauxCnaps * 100,
      montant: montantCnaps,
    });
    totalCotisations += montantCnaps;
  }

  if (employe.assujettiOstie) {
    const tauxOstie = employe.tauxOstieSalarial || 0.01;
    const montantOstie = Math.round(salaireBrut * tauxOstie);
    cotisations.push({
      nom: "OSTIE / Santé (1% Salarié)",
      base: salaireBrut,
      taux: tauxOstie * 100,
      montant: montantOstie,
    });
    totalCotisations += montantOstie;
  }

  let irsa = 0;
  if (employe.assujettiIrsa) {
    const baseImposable = Math.max(0, salaireBrut - totalCotisations);
    if (baseImposable > 600000) {
      irsa = Math.round((baseImposable - 600000) * 0.2 + 25000);
    } else if (baseImposable > 500000) {
      irsa = Math.round((baseImposable - 500000) * 0.15 + 10000);
    } else if (baseImposable > 400000) {
      irsa = Math.round((baseImposable - 400000) * 0.1 + 3000);
    } else if (baseImposable > 350000) {
      irsa = Math.round((baseImposable - 350000) * 0.05);
    } else {
      irsa = 2000;
    }
    const deductionEnfants = (employe.nbEnfantsCharge || 0) * 2000;
    irsa = Math.max(2000, irsa - deductionEnfants);
  }

  const totalRetenues = totalCotisations + irsa + totalAvances;
  const salaireNet = Math.max(0, salaireBrut - totalRetenues);

  let detailsPaiement = "";
  if (employe.modePaiement === "mobile_money") {
    detailsPaiement = `${employe.coordonneesPaiement?.fournisseurMobile || "Mobile Money"} : ${employe.coordonneesPaiement?.numeroMobile || employe.telephone}`;
  } else if (employe.modePaiement === "virement") {
    detailsPaiement = `${employe.coordonneesPaiement?.banque || "Banque"} - RIB : ${employe.coordonneesPaiement?.rib || "À fournir"}`;
  } else {
    detailsPaiement = "Paiement en espèces contre décharge";
  }

  return {
    numero,
    employeId: employe.id,
    employeNom: `${employe.nom} ${employe.prenom}`.trim(),
    employeMatricule: employe.matricule,
    poste: employe.poste,
    departement: employe.departement,
    periode,
    dateEmission,
    heuresNormales,
    hasPointagesSurPeriode,
    heuresSup25: hs25,
    heuresSup50: hs50,
    heuresSup100: hs100,
    tauxHoraireApplique,
    salaireBase,
    montantHeuresSup,
    montantHeuresSup25,
    montantHeuresSup50,
    montantHeuresSup100,
    primes,
    totalPrimes,
    avantagesEnNature: 0,
    salaireBrut,
    cotisationsSalariales: cotisations,
    totalCotisationsSalariales: totalCotisations,
    irsa,
    avancesDeduites: totalAvances,
    avanceIdsDeduites,
    retenuesAbsences: 0,
    autresRetenues: 0,
    totalRetenues,
    salaireNet,
    modePaiement: employe.modePaiement,
    detailsPaiement,
    statut: "brouillon",
  };
}

export interface BulletinDisplayBreakdown {
  heuresNormales: number;
  tauxHoraireApplique: number;
  montantHeuresSup25: number;
  montantHeuresSup50: number;
  montantHeuresSup100: number;
}

/**
 * Résout les composantes affichées à l'impression (E16) :
 * utilise directement les valeurs persistées si présentes, sinon fallback legacy compatible.
 */
export function resolveBulletinDisplayBreakdown(
  bulletin: Partial<BulletinPaie>,
  employe?: Partial<Employe> | null
): BulletinDisplayBreakdown {
  const hasExplicitHeuresNormales =
    typeof bulletin.heuresNormales === "number" && Number.isFinite(bulletin.heuresNormales);

  const heuresNormales = hasExplicitHeuresNormales
    ? (bulletin.heuresNormales as number)
    : MONTHLY_CONTRACTUAL_HOURS;

  const tauxHoraireApplique =
    typeof bulletin.tauxHoraireApplique === "number" &&
    Number.isFinite(bulletin.tauxHoraireApplique) &&
    bulletin.tauxHoraireApplique > 0
      ? bulletin.tauxHoraireApplique
      : typeof employe?.tauxHoraire === "number" &&
          Number.isFinite(employe.tauxHoraire) &&
          employe.tauxHoraire > 0
        ? employe.tauxHoraire
        : Math.round((bulletin.salaireBase || 0) / MONTHLY_CONTRACTUAL_HOURS);

  const montantHeuresSup25 =
    typeof bulletin.montantHeuresSup25 === "number" &&
    Number.isFinite(bulletin.montantHeuresSup25)
      ? bulletin.montantHeuresSup25
      : Math.round((bulletin.heuresSup25 || 0) * tauxHoraireApplique * 1.25);

  const montantHeuresSup50 =
    typeof bulletin.montantHeuresSup50 === "number" &&
    Number.isFinite(bulletin.montantHeuresSup50)
      ? bulletin.montantHeuresSup50
      : Math.round((bulletin.heuresSup50 || 0) * tauxHoraireApplique * 1.5);

  const montantHeuresSup100 =
    typeof bulletin.montantHeuresSup100 === "number" &&
    Number.isFinite(bulletin.montantHeuresSup100)
      ? bulletin.montantHeuresSup100
      : Math.round((bulletin.heuresSup100 || 0) * tauxHoraireApplique * 2);

  return {
    heuresNormales,
    tauxHoraireApplique,
    montantHeuresSup25,
    montantHeuresSup50,
    montantHeuresSup100,
  };
}

/**
 * Garde de préparation avant génération batch de la paie (E17).
 */
export function isPayrollBatchReady(states: {
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
}): boolean {
  return !states.isLoading && !states.isFetching && !states.isError;
}
