import { describe, expect, it } from "vitest";
import type { Facture, Paiement } from "../api";
import {
  computeFacturePaymentSummary,
  computeTreasuryFlowsForPeriod,
  validatePaiementInput,
} from "./paiements";

function makeFacture(overrides: Partial<Facture> = {}): Facture {
  return {
    id: "fac-1",
    numero: "OKA-2026-0001",
    typeDocument: "facture",
    date: "2026-12-01T10:00:00.000Z",
    dateYMD: "2026-12-01",
    moisYMD: "2026-12",
    clientNom: "Client Test",
    source: "Hebergement",
    lignes: [{ description: "Suite", qte: 1, pu: 200000 }],
    totalTTC: 200000,
    accompte: 0,
    statut: "emise",
    ...overrides,
  };
}

function makePaiement(overrides: Partial<Paiement> = {}): Paiement {
  return {
    id: "pay-1",
    factureId: "fac-1",
    type: "acompte",
    montant: 50000,
    modePaiement: "especes",
    datePaiement: "2026-12-01T12:00:00.000Z",
    dateYMD: "2026-12-01",
    moisYMD: "2026-12",
    createdAt: "2026-12-01T12:00:00.000Z",
    ...overrides,
  };
}

describe("shared/domain/paiements — Trésorerie & Paiements fractionnés (E13)", () => {
  it("rejette tout montant <= 0 ou NaN ou type invalide", () => {
    expect(() =>
      validatePaiementInput({
        factureId: "fac-1",
        type: "reglement",
        montant: 0,
        modePaiement: "especes",
        datePaiement: "2026-12-01",
      })
    ).toThrow();

    expect(() =>
      validatePaiementInput({
        factureId: "fac-1",
        type: "reglement",
        montant: -1000,
        modePaiement: "especes",
        datePaiement: "2026-12-01",
      })
    ).toThrow();

    expect(() =>
      validatePaiementInput({
        factureId: "fac-1",
        type: "reglement",
        montant: Number.NaN,
        modePaiement: "especes",
        datePaiement: "2026-12-01",
      })
    ).toThrow();
  });

  it("comptabilise un acompte sur proforma à sa date et une conversion proforma -> facture ne crée AUCUN nouvel encaissement", () => {
    const convertedFacture = makeFacture({
      id: "doc-pro-1",
      typeDocument: "facture",
      numero: "OKA-2026-0012",
      numeroProformaInitiale: "PRO-2026-0005",
      date: "2026-12-10T10:00:00.000Z",
      dateYMD: "2026-12-10",
      accompte: 80000,
      montantPaye: 80000,
      hasPaymentLedger: true,
      statut: "emise",
    });

    const acompteProforma = makePaiement({
      id: "pay-pro-1",
      factureId: "doc-pro-1",
      type: "acompte",
      montant: 80000,
      modePaiement: "mobile_money",
      datePaiement: "2026-12-01T09:00:00.000Z",
      dateYMD: "2026-12-01",
      moisYMD: "2026-12",
    });

    // À la date du versement (01/12) : 80 000 Ar encaissés
    const atDepositDate = computeTreasuryFlowsForPeriod(
      [convertedFacture],
      [acompteProforma],
      "2026-12-01",
      "2026-12-05"
    );
    expect(atDepositDate.encaissements).toBe(80000);
    expect(atDepositDate.tresorerieNette).toBe(80000);

    // À la date de conversion en facture définitive (10/12) : AUCUN nouvel encaissement
    const atConversionDate = computeTreasuryFlowsForPeriod(
      [convertedFacture],
      [acompteProforma],
      "2026-12-10",
      "2026-12-15"
    );
    expect(atConversionDate.encaissements).toBe(0);
    expect(atConversionDate.tresorerieNette).toBe(0);
  });

  it("solde une facture par paiement fractionné (MVola + espèces) et ventile par mode de paiement", () => {
    const facture = makeFacture({
      id: "fac-split",
      totalTTC: 150000,
      hasPaymentLedger: true,
      montantPaye: 150000,
      statut: "payee",
    });
    const p1 = makePaiement({
      id: "p1",
      factureId: "fac-split",
      type: "acompte",
      montant: 60000,
      modePaiement: "mobile_money",
      dateYMD: "2026-12-02",
    });
    const p2 = makePaiement({
      id: "p2",
      factureId: "fac-split",
      type: "reglement",
      montant: 90000,
      modePaiement: "especes",
      dateYMD: "2026-12-05",
    });

    const summary = computeFacturePaymentSummary(facture, [p1, p2]);
    expect(summary.totalEncaisse).toBe(150000);
    expect(summary.totalRembourse).toBe(0);
    expect(summary.netEncaisse).toBe(150000);
    expect(summary.resteAPayer).toBe(0);
    expect(summary.isSolded).toBe(true);

    const flows = computeTreasuryFlowsForPeriod(
      [facture],
      [p1, p2],
      "2026-12-01",
      "2026-12-31"
    );
    expect(flows.tresorerieNette).toBe(150000);
    expect(flows.parModePaiement).toEqual({
      mobile_money: 60000,
      especes: 90000,
    });
  });

  it("conserve l'encaissement après annulation d'une facture payée, puis le déduit après remboursement explicite", () => {
    const cancelledPaidFacture = makeFacture({
      id: "fac-ann",
      totalTTC: 120000,
      hasPaymentLedger: true,
      montantPaye: 120000,
      statut: "annulee",
    });
    const payment = makePaiement({
      id: "p-in",
      factureId: "fac-ann",
      type: "reglement",
      montant: 120000,
      dateYMD: "2026-12-03",
    });

    // Sans remboursement enregistré : l'argent reste en caisse
    const beforeRefund = computeTreasuryFlowsForPeriod(
      [cancelledPaidFacture],
      [payment],
      "2026-12-01",
      "2026-12-31"
    );
    expect(beforeRefund.encaissements).toBe(120000);
    expect(beforeRefund.remboursements).toBe(0);
    expect(beforeRefund.tresorerieNette).toBe(120000);

    // Après remboursement explicite de 120 000 Ar : trésorerie nette = 0
    const refund = makePaiement({
      id: "p-out",
      factureId: "fac-ann",
      type: "remboursement",
      montant: 120000,
      dateYMD: "2026-12-04",
    });
    const afterRefund = computeTreasuryFlowsForPeriod(
      [{ ...cancelledPaidFacture, montantPaye: 0 }],
      [payment, refund],
      "2026-12-01",
      "2026-12-31"
    );
    expect(afterRefund.encaissements).toBe(120000);
    expect(afterRefund.remboursements).toBe(120000);
    expect(afterRefund.tresorerieNette).toBe(0);
  });

  it("préserve la rétrocompatibilité Oka Lodge sans double comptage", () => {
    // Facture historique Oka Lodge sans journal `paiements`
    const legacyPaid = makeFacture({
      id: "oka-legacy-1",
      statut: "payee",
      totalTTC: 300000,
      accompte: 0,
      dateYMD: "2026-12-05",
      source: "Hebergement",
    });
    // Facture avec journal `paiements` + accompte recopié : ne doit JAMAIS être recomptée via fallback
    const ledgerPaid = makeFacture({
      id: "fac-ledger-1",
      statut: "payee",
      totalTTC: 100000,
      accompte: 100000,
      montantPaye: 100000,
      hasPaymentLedger: true,
      dateYMD: "2026-12-06",
      source: "Restaurant",
    });
    const ledgerPayment = makePaiement({
      id: "pay-ledger-1",
      factureId: "fac-ledger-1",
      type: "reglement",
      montant: 100000,
      dateYMD: "2026-12-06",
    });

    const flows = computeTreasuryFlowsForPeriod(
      [legacyPaid, ledgerPaid],
      [ledgerPayment],
      "2026-12-01",
      "2026-12-31"
    );
    expect(flows.encaissements).toBe(400000);
    expect(flows.tresorerieNette).toBe(400000);
    expect(flows.parSource).toEqual({
      Hebergement: 300000,
      Restaurant: 100000,
      Evenement: 0,
    });

    expect(computeFacturePaymentSummary(legacyPaid, []).netEncaisse).toBe(300000);
  });
});
