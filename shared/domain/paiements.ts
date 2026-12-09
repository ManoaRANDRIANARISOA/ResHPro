import { z } from "zod";
import {
  Facture,
  Paiement,
  TypePaiement,
  isProformaDocument,
} from "../api";
import { isValidYMD, toHotelYMD } from "../hotelDates";

export interface PaiementInput {
  factureId: string;
  factureNumero?: string;
  reservationId?: string;
  clientId?: string;
  clientNom?: string;
  type: TypePaiement;
  montant: number;
  modePaiement: string;
  datePaiement: string;
  reference?: string;
  note?: string;
  createdBy?: string;
}

const paiementInputSchema = z.object({
  factureId: z.string().trim().min(1, "La facture concernée est requise."),
  factureNumero: z.string().optional(),
  reservationId: z.string().optional(),
  clientId: z.string().optional(),
  clientNom: z.string().optional(),
  type: z.enum(["acompte", "reglement", "remboursement"], {
    errorMap: () => ({ message: "Type de paiement invalide." }),
  }),
  montant: z
    .number({ invalid_type_error: "Le montant doit être un nombre." })
    .finite("Le montant du paiement doit être un nombre fini.")
    .positive("Le montant du paiement doit être strictement supérieur à 0 Ar."),
  modePaiement: z.string().trim().min(1, "Veuillez choisir un mode de paiement."),
  datePaiement: z.string().trim().min(1, "La date de paiement est requise."),
  reference: z.string().optional(),
  note: z.string().optional(),
  createdBy: z.string().optional(),
});

/**
 * Valide un mouvement de paiement / remboursement avant écriture (E13).
 */
export function validatePaiementInput(
  input: PaiementInput
): PaiementInput & { datePaiement: string; dateYMD: string; moisYMD: string } {
  const parsed = paiementInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || "Mouvement de paiement invalide.");
  }

  const rawDate = parsed.data.datePaiement;
  const dateObj = new Date(rawDate);
  if (Number.isNaN(dateObj.getTime())) {
    throw new Error("Date de paiement invalide.");
  }
  const dateYMD = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : toHotelYMD(dateObj);
  if (!isValidYMD(dateYMD)) {
    throw new Error("Date civile de paiement invalide.");
  }

  return {
    ...(parsed.data as PaiementInput),
    datePaiement: /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? `${dateYMD}T12:00:00+03:00`
      : dateObj.toISOString(),
    dateYMD,
    moisYMD: dateYMD.slice(0, 7),
  };
}

export interface FacturePaymentSummary {
  totalEncaisse: number;
  totalRembourse: number;
  netEncaisse: number;
  resteAPayer: number;
  isSolded: boolean;
  hasLedger: boolean;
}

/**
 * Résume la situation d'encaissement d'une facture ou proforma (E13) :
 * - Si la facture utilise le journal `paiements` (`hasPaymentLedger` ou mouvements présents), somme uniquement les mouvements.
 * - Sinon (facture legacy Oka Lodge sans journal), applique le fallback historique `statut === "payee"` / `accompte`.
 */
export function computeFacturePaymentSummary(
  facture: Facture,
  paiementsForFacture: Paiement[] = []
): FacturePaymentSummary {
  const matching = (paiementsForFacture || []).filter(
    (p) => p.factureId === facture.id
  );
  const totalTTC = Math.max(0, Number(facture.totalTTC || 0));
  const hasLedger = Boolean(facture.hasPaymentLedger) || matching.length > 0;

  let totalEncaisse = 0;
  let totalRembourse = 0;
  let netEncaisse = 0;

  if (hasLedger) {
    if (matching.length > 0) {
      for (const p of matching) {
        const amt = Number(p.montant || 0);
        if (!Number.isFinite(amt) || amt <= 0) continue;
        if (p.type === "remboursement") {
          totalRembourse += amt;
        } else {
          totalEncaisse += amt;
        }
      }
      netEncaisse = Math.max(0, totalEncaisse - totalRembourse);
    } else {
      netEncaisse = Math.max(0, Number(facture.montantPaye || 0));
      totalEncaisse = netEncaisse;
    }
  } else if (facture.statut !== "annulee") {
    if (facture.statut === "payee" && !isProformaDocument(facture)) {
      totalEncaisse = totalTTC;
      netEncaisse = totalTTC;
    } else {
      const legacyAcompte = Math.max(0, Number(facture.accompte || 0));
      totalEncaisse = legacyAcompte;
      netEncaisse = legacyAcompte;
    }
  }

  const resteAPayer =
    facture.statut === "annulee" ? 0 : Math.max(0, totalTTC - netEncaisse);
  const isSolded =
    facture.statut !== "annulee" &&
    (totalTTC > 0 ? netEncaisse >= totalTTC : facture.statut === "payee");

  return {
    totalEncaisse,
    totalRembourse,
    netEncaisse,
    resteAPayer,
    isSolded,
    hasLedger,
  };
}

export interface TreasuryFlowsSummary {
  encaissements: number;
  remboursements: number;
  tresorerieNette: number;
  parModePaiement: Record<string, number>;
  parSource: {
    Hebergement: number;
    Restaurant: number;
    Evenement: number;
  };
}

/**
 * Calcule les flux de trésorerie sur une période `[startYMD, endYMD]` (inclusifs, ou global si omis) :
 * 1. Mouvements du journal `paiements` datés dans la période (`acompte` + `reglement` - `remboursement`).
 * 2. Fallback ADR-003 strictement limité aux factures officielles legacy Oka Lodge sans journal (`!hasPaymentLedger` et aucun paiement).
 * Aucun double comptage lors d'une conversion proforma -> facture, ni disparition silencieuse à l'annulation sans remboursement.
 */
export function computeTreasuryFlowsForPeriod(
  factures: Facture[] | undefined | null,
  paiements: Paiement[] | undefined | null,
  startYMD?: string,
  endYMD?: string
): TreasuryFlowsSummary {
  const facturesList = factures || [];
  const paiementsList = paiements || [];

  const facturesById = new Map<string, Facture>();
  const ledgerFactureIds = new Set<string>();
  for (const f of facturesList) {
    facturesById.set(f.id, f);
    if (f.hasPaymentLedger) {
      ledgerFactureIds.add(f.id);
    }
  }
  for (const p of paiementsList) {
    if (p.factureId) ledgerFactureIds.add(p.factureId);
  }

  let encaissements = 0;
  let remboursements = 0;
  const parModePaiement: Record<string, number> = {};
  const parSource = {
    Hebergement: 0,
    Restaurant: 0,
    Evenement: 0,
  };

  const inPeriod = (ymd: string) => {
    if (startYMD && ymd < startYMD) return false;
    if (endYMD && ymd > endYMD) return false;
    return true;
  };

  // 1. Journal immuable des paiements
  for (const p of paiementsList) {
    const amt = Number(p.montant || 0);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    const pYMD = p.dateYMD || toHotelYMD(p.datePaiement || p.createdAt);
    if (!inPeriod(pYMD)) continue;

    const mode = p.modePaiement || "especes";
    const linkedFacture = facturesById.get(p.factureId);
    const src = linkedFacture?.source;

    if (p.type === "remboursement") {
      remboursements += amt;
      parModePaiement[mode] = (parModePaiement[mode] || 0) - amt;
      if (src && src in parSource) {
        parSource[src] -= amt;
      }
    } else {
      encaissements += amt;
      parModePaiement[mode] = (parModePaiement[mode] || 0) + amt;
      if (src && src in parSource) {
        parSource[src] += amt;
      }
    }
  }

  // 2. Fallback ADR-003 : anciennes factures officielles Oka Lodge sans journal paiements
  for (const f of facturesList) {
    if (ledgerFactureIds.has(f.id)) continue;
    if (isProformaDocument(f) || f.statut === "annulee") continue;

    const fYMD = f.dateYMD || toHotelYMD(f.date);
    if (!inPeriod(fYMD)) continue;

    const legacyPaid =
      f.statut === "payee"
        ? Math.max(0, Number(f.totalTTC || 0))
        : Math.max(0, Number(f.accompte || 0));

    if (legacyPaid <= 0) continue;

    encaissements += legacyPaid;
    const mode =
      f.statut === "payee"
        ? f.modePaiement || "especes"
        : f.methodePaiementAccompte || f.modePaiement || "especes";
    parModePaiement[mode] = (parModePaiement[mode] || 0) + legacyPaid;

    if (f.source && f.source in parSource) {
      parSource[f.source] += legacyPaid;
    }
  }

  return {
    encaissements,
    remboursements,
    tresorerieNette: encaissements - remboursements,
    parModePaiement,
    parSource,
  };
}
