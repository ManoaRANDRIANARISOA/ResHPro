import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { doc, limit, QueryConstraint, runTransaction, where } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useTenant } from "@/contexts/TenantContext";
import { useAuth } from "@/contexts/AuthContext";
import { tenantKey } from "@/lib/queryKeys";
import { Facture, Paiement, isProformaDocument } from "@shared/api";
import { toHotelYMD } from "@shared/hotelDates";
import {
  PaiementInput,
  computeFacturePaymentSummary,
  validatePaiementInput,
} from "@shared/domain/paiements";
import {
  cleanData,
  fetchCollection,
  getTenantCollection,
  getTenantDoc,
} from "./utils";
import { facturesKeys } from "./factures";

export const PAIEMENTS_COLLECTION = "paiements";

export const paiementsKeys = {
  all: (tenantId?: string | null, uid?: string | null) =>
    tenantKey(tenantId, uid, "paiements"),
  filtered: (
    tenantId?: string | null,
    uid?: string | null,
    options?: { factureId?: string; moisYMD?: string; limitCount?: number }
  ) =>
    tenantKey(
      tenantId,
      uid,
      "paiements",
      options?.factureId || "",
      options?.moisYMD || "",
      String(options?.limitCount ?? "")
    ),
};

export function usePaiements(options?: {
  factureId?: string;
  moisYMD?: string;
  limitCount?: number;
}) {
  const { tenantId } = useTenant();
  const { user } = useAuth();
  const hasFilter = Boolean(
    options?.factureId || options?.moisYMD || options?.limitCount
  );

  return useQuery({
    queryKey: hasFilter
      ? paiementsKeys.filtered(tenantId, user?.uid, options)
      : paiementsKeys.all(tenantId, user?.uid),
    queryFn: async () => {
      if (!tenantId) return [];
      const constraints: QueryConstraint[] = [];
      if (options?.factureId) {
        constraints.push(where("factureId", "==", options.factureId));
      }
      if (options?.moisYMD) {
        constraints.push(where("moisYMD", "==", options.moisYMD));
      }
      if (options?.limitCount) {
        constraints.push(limit(options.limitCount));
      }
      const list = await fetchCollection<Paiement>(
        tenantId,
        PAIEMENTS_COLLECTION,
        ...constraints
      );
      return (list || []).sort((a, b) =>
        (b.datePaiement || b.createdAt || "").localeCompare(
          a.datePaiement || a.createdAt || ""
        )
      );
    },
    enabled: !!tenantId,
  });
}

export interface RecordPaiementResult {
  paiement: Paiement;
  montantPaye: number;
  statut: Facture["statut"];
}

/**
 * Enregistre atomiquement un versement (`acompte` / `reglement`) ou un `remboursement` (E13),
 * met à jour `montantPaye`, `hasPaymentLedger` et synchronise le `statut` de la facture dans une seule `runTransaction`.
 */
export async function executeRecordPaiementMutation(
  tenantId: string,
  rawInput: PaiementInput,
  userId?: string
): Promise<RecordPaiementResult> {
  if (!tenantId) throw new Error("Tenant ID is required");

  const validated = validatePaiementInput({
    ...rawInput,
    createdBy: rawInput.createdBy || userId,
  });

  const existingForFacture = await fetchCollection<Paiement>(
    tenantId,
    PAIEMENTS_COLLECTION,
    where("factureId", "==", validated.factureId)
  ).catch(() => [] as Paiement[]);

  const factureRef = getTenantDoc(tenantId, "factures", validated.factureId);
  const newPaiementRef = doc(getTenantCollection(tenantId, PAIEMENTS_COLLECTION));
  const nowIso = new Date().toISOString();

  return runTransaction(db, async (tx) => {
    const factureSnap = await tx.get(factureRef);
    if (!factureSnap.exists()) {
      throw new Error("Facture ou proforma introuvable.");
    }

    const currentFacture = {
      id: factureSnap.id,
      ...factureSnap.data(),
    } as Facture;

    if (
      (validated.type === "acompte" || validated.type === "reglement") &&
      currentFacture.statut === "annulee"
    ) {
      throw new Error(
        "Impossible d'enregistrer un encaissement sur une facture annulée."
      );
    }

    const totalTTC = Math.max(0, Number(currentFacture.totalTTC || 0));
    const hasExistingLedger =
      Boolean(currentFacture.hasPaymentLedger) || existingForFacture.length > 0;

    // Base encaissée actuelle avant ce mouvement
    let currentNetEncaisse = 0;
    let legacyBaselineToInit = 0;

    if (currentFacture.hasPaymentLedger && typeof currentFacture.montantPaye === "number") {
      currentNetEncaisse = Math.max(0, currentFacture.montantPaye);
    } else if (existingForFacture.length > 0) {
      currentNetEncaisse = computeFacturePaymentSummary(
        currentFacture,
        existingForFacture
      ).netEncaisse;
    } else {
      // Facture legacy sans journal : préserver son acompte ou règlement complet ADR-003
      legacyBaselineToInit =
        currentFacture.statut === "annulee"
          ? 0
          : currentFacture.statut === "payee" && !isProformaDocument(currentFacture)
            ? totalTTC
            : Math.max(0, Number(currentFacture.accompte || 0));
      currentNetEncaisse = legacyBaselineToInit;
    }

    if (
      validated.type === "remboursement" &&
      validated.montant > currentNetEncaisse
    ) {
      throw new Error(
        `Remboursement refusé : impossible de rembourser ${validated.montant.toLocaleString("fr-FR")} Ar alors que le net encaissé est de ${currentNetEncaisse.toLocaleString("fr-FR")} Ar.`
      );
    }

    const nextNetEncaisse =
      validated.type === "remboursement"
        ? Math.max(0, currentNetEncaisse - validated.montant)
        : currentNetEncaisse + validated.montant;

    const isOfficial = !isProformaDocument(currentFacture);
    let nextStatut: Facture["statut"] = currentFacture.statut;
    if (isOfficial && currentFacture.statut !== "annulee") {
      nextStatut = nextNetEncaisse >= totalTTC ? "payee" : "emise";
    }

    // Initialisation historique du journal pour les factures legacy ayant déjà un acompte / paiement
    if (!hasExistingLedger && legacyBaselineToInit > 0) {
      const legacyDateIso =
        currentFacture.datePaiement || currentFacture.date || nowIso;
      const legacyYMD = currentFacture.dateYMD || toHotelYMD(legacyDateIso);
      const legacyRef = doc(getTenantCollection(tenantId, PAIEMENTS_COLLECTION));
      tx.set(
        legacyRef,
        cleanData({
          factureId: currentFacture.id,
          factureNumero: currentFacture.numero,
          reservationId: currentFacture.reservationId,
          clientId: currentFacture.clientId,
          clientNom: currentFacture.clientNom,
          type: currentFacture.statut === "payee" ? "reglement" : "acompte",
          montant: legacyBaselineToInit,
          modePaiement:
            currentFacture.statut === "payee"
              ? currentFacture.modePaiement || "especes"
              : currentFacture.methodePaiementAccompte ||
                currentFacture.modePaiement ||
                "especes",
          datePaiement: legacyDateIso,
          dateYMD: legacyYMD,
          moisYMD: legacyYMD.slice(0, 7),
          note: "Reprise historique solde facture avant journal paiements",
          createdAt: nowIso,
          createdBy: userId || validated.createdBy,
          tenantId,
        })
      );
    }

    const paiementDoc: Omit<Paiement, "id"> & { tenantId: string } = {
      factureId: currentFacture.id,
      factureNumero: validated.factureNumero || currentFacture.numero,
      reservationId: validated.reservationId || currentFacture.reservationId,
      clientId: validated.clientId || currentFacture.clientId,
      clientNom: validated.clientNom || currentFacture.clientNom,
      type: validated.type,
      montant: validated.montant,
      modePaiement: validated.modePaiement,
      datePaiement: validated.datePaiement,
      dateYMD: validated.dateYMD,
      moisYMD: validated.moisYMD,
      reference: validated.reference,
      note: validated.note,
      createdAt: nowIso,
      createdBy: validated.createdBy || userId,
      tenantId,
    };

    const sanitizedPaiement = cleanData(paiementDoc);
    tx.set(newPaiementRef, sanitizedPaiement);

    const factureUpdates: Partial<Facture> = {
      montantPaye: nextNetEncaisse,
      hasPaymentLedger: true,
      accompte:
        nextStatut === "payee" ? totalTTC : Math.min(totalTTC, nextNetEncaisse),
      statut: nextStatut,
      updatedAt: nowIso,
      ...(validated.type !== "remboursement"
        ? {
            modePaiement: validated.modePaiement,
            datePaiement: validated.datePaiement,
          }
        : {}),
    };
    tx.update(factureRef, cleanData(factureUpdates));

    return {
      paiement: { id: newPaiementRef.id, ...sanitizedPaiement } as Paiement,
      montantPaye: nextNetEncaisse,
      statut: nextStatut,
    };
  });
}

export function useRecordPaiement() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (input: PaiementInput) => {
      if (!tenantId) throw new Error("Tenant ID is required");
      return executeRecordPaiementMutation(
        tenantId,
        input,
        user?.email || user?.uid
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: paiementsKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({ queryKey: facturesKeys.all(tenantId, user?.uid) });
      qc.invalidateQueries({
        queryKey: tenantKey(tenantId, user?.uid, "reservations"),
      });
    },
  });
}
