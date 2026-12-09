import { describe, expect, it } from "vitest";
import type { Facture } from "@shared/api";
import { buildInitialPaymentFormState } from "./PaiementModal";

const baseFacture: Facture = {
  id: "fac-1",
  numero: "OKA-2026-0001",
  typeDocument: "facture",
  date: "2026-12-01T10:00:00.000Z",
  clientNom: "Client Test",
  source: "Hebergement",
  lignes: [{ description: "Chambre", qte: 1, pu: 150000 }],
  totalTTC: 150000,
  modePaiement: "mobile_money",
  statut: "emise",
};

describe("PaiementModal (M13)", () => {
  it("prépare le formulaire sur le reste à payer pour une facture émise et sur remboursement pour une facture annulée", () => {
    const partial = buildInitialPaymentFormState(
      baseFacture,
      {
        totalEncaisse: 50000,
        totalRembourse: 0,
        netEncaisse: 50000,
        resteAPayer: 100000,
        isSolded: false,
        hasLedger: true,
      },
      "2026-12-09"
    );
    expect(partial.type).toBe("reglement");
    expect(partial.montant).toBe("100000");
    expect(partial.modePaiement).toBe("mobile_money");
    expect(partial.dateYMD).toBe("2026-12-09");

    const cancelled = buildInitialPaymentFormState(
      { ...baseFacture, statut: "annulee" },
      {
        totalEncaisse: 50000,
        totalRembourse: 0,
        netEncaisse: 50000,
        resteAPayer: 0,
        isSolded: false,
        hasLedger: true,
      },
      "2026-12-09"
    );
    expect(cancelled.type).toBe("remboursement");
    expect(cancelled.montant).toBe("50000");
  });
});
