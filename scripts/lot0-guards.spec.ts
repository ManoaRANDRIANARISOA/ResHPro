import { describe, it, expect } from "vitest";
import { validateScriptGuard, ScriptGuardError } from "./_guard";
import { anonymizeExportDataset, validateStagingImportArgs } from "./import-anonymized-to-staging";

describe("Lot 0 — Garde des scripts d'exploitation (_guard.ts)", () => {
  it("refuse une exécution sans --confirm (dry-run par défaut)", () => {
    expect(() =>
      validateScriptGuard({
        argv: ["--project=reshpro-staging"],
        env: { FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080" },
        scriptName: "test-script",
      })
    ).toThrow(ScriptGuardError);

    try {
      validateScriptGuard({
        argv: ["--project=reshpro-staging"],
        env: { FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080" },
      });
    } catch (e: any) {
      expect(e.code).toBe("MISSING_CONFIRM");
    }
  });

  it("refuse un projet manquant ou un projet non autorisé / production sans --allow-prod-explicit", () => {
    expect(() =>
      validateScriptGuard({
        argv: ["--confirm"],
        env: { FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080" },
      })
    ).toThrow(/--project/);

    expect(() =>
      validateScriptGuard({
        argv: ["--confirm", "--project=okalodge-prod"],
        env: {},
      })
    ).toThrow(/production/);

    expect(() =>
      validateScriptGuard({
        argv: ["--confirm", "--project=autre-projet"],
        env: {},
        allowedProjects: ["reshpro-staging"],
      })
    ).toThrow(/non autorisé/);
  });

  it("refuse tout désaccord entre --project et le credential actif", () => {
    const fakeCred = JSON.stringify({ project_id: "autre-firebase-project" });
    expect(() =>
      validateScriptGuard({
        argv: ["--confirm", "--project=reshpro-staging"],
        env: { FIREBASE_SERVICE_ACCOUNT_KEY: fakeCred },
      })
    ).toThrow(/Conflit de projet/);
  });

  it("autorise reshpro-staging avec --confirm et credential cohérent ou émulateur", () => {
    const fakeCred = JSON.stringify({ project_id: "reshpro-staging" });
    const resLive = validateScriptGuard({
      argv: ["--confirm", "--project=reshpro-staging"],
      env: { FIREBASE_SERVICE_ACCOUNT_KEY: fakeCred },
    });
    expect(resLive.ok).toBe(true);
    expect(resLive.projectId).toBe("reshpro-staging");
    expect(resLive.isEmulator).toBe(false);

    const resEmu = validateScriptGuard({
      argv: ["--confirm", "--project=reshpro-staging"],
      env: { FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080" },
    });
    expect(resEmu.ok).toBe(true);
    expect(resEmu.isEmulator).toBe(true);
  });
});

describe("Lot 0 — Anonymisation & Rétrocompatibilité Oka Lodge (import-anonymized-to-staging)", () => {
  it("efface toutes les PII tout en préservant les cas legacy Oka Lodge", () => {
    const syntheticOkaExport = {
      chambres: [{ id: "ch1", numero: "101", categorie: "Bungalow", capacite: 2, tarif_base: 180000, statut: "libre" }],
      clients: [
        {
          id: "cli1",
          nom: "RAKOTO Jean-Pierre",
          telephone: "034 99 888 77",
          email: "jean.rakoto@example.mg",
          adresse: "Lot II A 14 Antananarivo",
          agenceVoyage: "Sensible Tours",
          type: "Particulier",
        },
      ],
      reservations: [
        {
          id: "res1",
          type: "hebergement",
          chambreId: "ch1",
          clientId: "cli1",
          dateDebut: "2026-09-01T21:00:00.000Z",
          dateFin: "2026-09-03T21:00:00.000Z",
          statut: "confirmee",
          gracePeriodMinutes: 0,
          notes: "VIP allergie arachides + tél perso",
        },
      ],
      factures: [
        {
          id: "fac1",
          numero: "PRO-2026-0001",
          reservationId: "res1",
          clientId: "cli1",
          clientNom: "RAKOTO Jean-Pierre",
          clientTelephone: "034 99 888 77",
          clientEmail: "jean.rakoto@example.mg",
          clientAdresse: "Lot II A 14 Antananarivo",
          agenceVoyage: "Sensible Tours",
          source: "Hebergement",
          statut: "emise",
          totalTTC: 360000,
          lignes: [{ description: "Nuitée 101", qte: 2, pu: 180000, noteSpeciale: "Code porte privé" }],
        },
      ],
      stockProduits: [
        {
          id: "stk1",
          nom: "Drap 2 places",
          famille: "Hebergement",
          sousCategorie: "linge",
          unite: "unite",
          seuilMin: 5,
          stock: 12,
        },
      ],
      utilisateurs: [{ id: "u1", nom: "Randria Paul", login: "paul.randria@okalodge.mg", role: "reception" }],
      employes: [
        {
          id: "emp1",
          nom: "RAZAFY",
          prenom: "Noro",
          telephone: "033 12 345 67",
          email: "noro@okalodge.mg",
          cin: "101251099999",
          salaireBase: 1450000,
        },
      ],
      evenements: [
        { id: "ev1", nom: "Séminaire", date: "2026-10-10", heures: "09:00-17:00", nb: 20, statut: "confirme", type: "seminaire", contact: "Mme Rabe 032 00 111 22" },
      ],
    };

    const sanitized = anonymizeExportDataset(syntheticOkaExport);

    // 1. Aucune PII ne doit subsister
    const serialized = JSON.stringify(sanitized);
    expect(serialized).not.toContain("RAKOTO");
    expect(serialized).not.toContain("034 99 888 77");
    expect(serialized).not.toContain("jean.rakoto@example.mg");
    expect(serialized).not.toContain("Lot II A 14");
    expect(serialized).not.toContain("Sensible Tours");
    expect(serialized).not.toContain("Randria Paul");
    expect(serialized).not.toContain("paul.randria@okalodge.mg");
    expect(serialized).not.toContain("RAZAFY");
    expect(serialized).not.toContain("101251099999");
    expect(serialized).not.toContain("1450000");
    expect(serialized).not.toContain("Mme Rabe");

    // 2. Topologie legacy Oka Lodge strictement préservée
    expect(sanitized.reservations[0].chambreId).toBe("ch1");
    expect("stays" in sanitized.reservations[0]).toBe(false);
    expect("typeDocument" in sanitized.factures[0]).toBe(false);
    expect(sanitized.factures[0].numero).toBe("PRO-2026-0001");
    expect("stockTheorique" in sanitized.stock[0]).toBe(false);
    expect("prixUnitaire" in sanitized.stock[0]).toBe(false);
    expect("statut" in sanitized.utilisateurs[0]).toBe(false);
    expect(sanitized.utilisateurs[0].role).toBe("reception");
  });

  it("refuse d'importer vers un projet autre que reshpro-staging hors émulateur", () => {
    expect(() =>
      validateStagingImportArgs(
        ["--confirm", "--project=okalodge-prod", "--input=./oka-lodge-export.json", "--allow-prod-explicit"],
        {}
      )
    ).toThrow(/non autorisé|production/);
  });
});
