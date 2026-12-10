import { describe, it, expect } from "vitest";
import {
  computeConfigMainMigration,
  computeFactureMigration,
  computeMaintenanceMigration,
  computePublicConfigMainMigration,
  computeReservationMigration,
  computeRoomLocksBackfill,
  computeStockMigration,
  computeTenantRootPatch,
  computeUtilisateurMigration,
  validateMigrationGuard,
} from "./migrate-to-v2-norms";

describe("Migration aux normes V2 (scripts/migrate-to-v2-norms.ts)", () => {
  it("racine + config/main + publicConfig/main : migration additive et idempotente", () => {
    const nowIso = "2026-12-10T05:00:00.000Z";
    const legacyConfig = {
      nom: "Oka Lodge",
      modules: { hebergement: true, restaurant: true, stock: true },
      hebergementTaxes: [
        { id: "tax1", nom: "Taxe Communale", typeCalcul: "fixe", montant: 4000, actif: true },
        { id: "tax2", nom: "Vignette", typeCalcul: "par_nuitee", scope: "per_night_per_room", montant: 5000, actif: true },
      ],
      subscription: {
        status: "active",
        startDate: "2026-01-01",
        endDate: "2027-01-01",
        plan: "premium",
      },
    };
    const legacyPublicConfig = {
      nom: "Oka Lodge",
      modules: { hebergement: true },
      subscription: {
        status: "active",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        plan: "standard",
      },
    };

    const rootPatch = computeTenantRootPatch(null, legacyConfig, legacyPublicConfig, "okalodge", nowIso);
    expect(rootPatch).toEqual({ createdAt: nowIso, nom: "Oka Lodge" });

    const { patch: cfgPatch, nextConfig } = computeConfigMainMigration(legacyConfig);
    expect(cfgPatch).not.toBeNull();
    expect(cfgPatch?.policies).toEqual({ dircomScope: "all", billingMode: "per_stay" });
    expect((cfgPatch?.hebergementTaxes as any[])[0].scope).toBe("per_reservation");
    expect((cfgPatch?.subscription as any).graceDays).toBe(5);
    expect((cfgPatch?.subscription as any).expiredMode).toBe("blocked");

    const pubPatch1 = computePublicConfigMainMigration(legacyPublicConfig, nextConfig);
    expect(pubPatch1.deleteFields).toEqual(["modules"]);
    expect(pubPatch1.setPatch?.subscription).toEqual(nextConfig?.subscription);

    // 2e passe = 0 diff
    const rootPatch2 = computeTenantRootPatch(rootPatch, nextConfig, legacyPublicConfig, "okalodge", nowIso);
    expect(rootPatch2).toBeNull();

    const { patch: cfgPatch2 } = computeConfigMainMigration(nextConfig);
    expect(cfgPatch2).toBeNull();

    const migratedPub = { nom: "Oka Lodge", subscription: nextConfig?.subscription };
    const pubPatch2 = computePublicConfigMainMigration(migratedPub, nextConfig);
    expect(pubPatch2.deleteFields).toEqual([]);
    expect(pubPatch2.setPatch).toBeNull();
  });

  it("réservations : ajoute dateYMD/moisYMD, matérialise stays si vide, et préserve stay.id existant", () => {
    const legacyRes = {
      type: "hebergement",
      chambreId: "ch-101",
      dateDebut: "2026-12-15T21:00:00.000Z", // 2026-12-16 UTC+3
      dateFin: "2026-12-17T21:00:00.000Z",
      statut: "confirmee",
      nbPersonnes: 2,
    };

    const pass1 = computeReservationMigration("res-legacy", legacyRes);
    expect(pass1.patch?.dateYMD).toBe("2026-12-16");
    expect(pass1.patch?.moisYMD).toBe("2026-12");
    expect(Array.isArray(pass1.patch?.stays)).toBe(true);
    expect((pass1.patch?.stays as any[]).length).toBe(1);
    expect((pass1.patch?.stays as any[])[0].chambreId).toBe("ch-101");

    // Idempotence sur 2e passe
    const pass2 = computeReservationMigration("res-legacy", pass1.nextReservation);
    expect(pass2.patch).toBeNull();

    // Préservation stricte d'un stay.id déjà présent
    const existingStayRes = {
      type: "hebergement",
      dateDebut: "2026-12-20T21:00:00.000Z",
      dateFin: "2026-12-21T21:00:00.000Z",
      statut: "confirmee",
      stays: [
        {
          id: "stay_custom_preserved_999",
          chambreId: "ch-102",
          dateDebut: "2026-12-20T21:00:00.000Z",
          dateFin: "2026-12-21T21:00:00.000Z",
        },
      ],
    };
    const existingPass = computeReservationMigration("res-existing", existingStayRes);
    expect(existingPass.patch?.stays).toBeUndefined();
    expect((existingPass.nextReservation.stays as any[])[0].id).toBe("stay_custom_preserved_999");
  });

  it("backfill roomLocks : ignore annulee/no_show/passé, détecte conflits historiques sans écraser, et est idempotent", () => {
    const todayYMD = "2026-12-10";
    const nowIso = "2026-12-10T05:00:00.000Z";
    const reservations = [
      {
        id: "res-1",
        data: {
          type: "hebergement",
          statut: "confirmee",
          createdAt: "2026-12-01T10:00:00.000Z",
          stays: [
            {
              id: "s1",
              chambreId: "ch-101",
              dateDebut: "2026-12-10",
              dateFin: "2026-12-12",
              statut: "confirmee",
            },
          ],
        },
      },
      {
        id: "res-conflict",
        data: {
          type: "hebergement",
          statut: "confirmee",
          createdAt: "2026-12-02T10:00:00.000Z",
          stays: [
            {
              id: "s2",
              chambreId: "ch-101",
              dateDebut: "2026-12-11",
              dateFin: "2026-12-13",
              statut: "confirmee",
            },
          ],
        },
      },
      {
        id: "res-past",
        data: {
          type: "hebergement",
          statut: "terminee",
          createdAt: "2026-11-01T10:00:00.000Z",
          stays: [
            {
              id: "s3",
              chambreId: "ch-101",
              dateDebut: "2026-11-10",
              dateFin: "2026-11-12",
              statut: "terminee",
            },
          ],
        },
      },
      {
        id: "res-cancelled",
        data: {
          type: "hebergement",
          statut: "annulee",
          createdAt: "2026-12-03T10:00:00.000Z",
          stays: [
            {
              id: "s4",
              chambreId: "ch-105",
              dateDebut: "2026-12-15",
              dateFin: "2026-12-16",
              statut: "annulee",
            },
          ],
        },
      },
    ];

    const pass1 = computeRoomLocksBackfill(reservations, new Map(), todayYMD, "okalodge", nowIso);
    expect(pass1.conflictsCount).toBe(1); // ch-101_2026-12-11 entre res-1 et res-conflict
    const lockIds = pass1.locksToCreate.map((l) => l.lockId).sort();
    expect(lockIds).toEqual(["ch-101_2026-12-10", "ch-101_2026-12-11", "ch-101_2026-12-12"]);
    // Le 1er verrou ch-101_2026-12-11 reste attribué à res-1 (non écrasé par res-conflict)
    expect(pass1.locksToCreate.find((l) => l.lockId === "ch-101_2026-12-11")?.data.reservationId).toBe("res-1");

    // 2e passe avec les verrous créés en base : 0 nouveau verrou créé
    const existingMap = new Map(pass1.locksToCreate.map((l) => [l.lockId, l.data as any]));
    const pass2 = computeRoomLocksBackfill(reservations, existingMap, todayYMD, "okalodge", nowIso);
    expect(pass2.locksToCreate).toEqual([]);
    expect(pass2.conflictsCount).toBe(1);
  });

  it("factures : typeDocument, dateYMD/moisYMD, sans hasPaymentLedger: true", () => {
    const proforma = { numero: "PRO-2026-001", date: "2026-11-14T21:00:00.000Z" };
    const facture = { numero: "OKA-2026-010", date: "2026-11-15T10:00:00.000Z" };

    const p1 = computeFactureMigration(proforma);
    expect(p1).toEqual({ typeDocument: "proforma", dateYMD: "2026-11-15", moisYMD: "2026-11" });
    expect("hasPaymentLedger" in (p1 || {})).toBe(false);
    expect(computeFactureMigration({ ...proforma, ...p1 })).toBeNull();

    const f1 = computeFactureMigration(facture);
    expect(f1).toEqual({ typeDocument: "facture", dateYMD: "2026-11-15", moisYMD: "2026-11" });
    expect("hasPaymentLedger" in (f1 || {})).toBe(false);
    expect(computeFactureMigration({ ...facture, ...f1 })).toBeNull();
  });

  it("stock : stockTheorique initialisé sans jamais ajouter archivedAt: null", () => {
    const legacyProd = { nom: "Eau 1.5L", stock: 24 };
    const p1 = computeStockMigration(legacyProd);
    expect(p1).toEqual({ stockTheorique: 24 });
    expect("archivedAt" in (p1 || {})).toBe(false);
    expect(computeStockMigration({ ...legacyProd, ...p1 })).toBeNull();
  });

  it("chambresMaintenance : renseigne dateDebut/dateFin depuis start/end", () => {
    const m = { chambreId: "ch-1", start: "2026-12-10", end: "2026-12-12" };
    const p1 = computeMaintenanceMigration(m);
    expect(p1).toEqual({ dateDebut: "2026-12-10", dateFin: "2026-12-12" });
    expect(computeMaintenanceMigration({ ...m, ...p1 })).toBeNull();
  });

  it("utilisateurs : normalise login, rôle legacy (sans forcer admin) et statut", () => {
    const u = { login: "  Staff.Resto@OKALODGE.mg ", role: "staff_resto" };
    const p1 = computeUtilisateurMigration(u);
    expect(p1).toEqual({
      login: "staff.resto@okalodge.mg",
      role: "serveur",
      statut: "Actif",
    });
    expect(computeUtilisateurMigration({ ...u, ...p1 })).toBeNull();

    // Un rôle inconnu ne force jamais "admin"
    const uUnknown = { login: "a@b.c", role: "role_inconnu" };
    const pUnknown = computeUtilisateurMigration(uUnknown);
    expect(pUnknown?.role).toBe("serveur");
    expect(pUnknown?.role).not.toBe("admin");
  });

  it("garde CLI : dry-run par défaut, blocage prod sans --allow-prod-explicit", () => {
    const dry = validateMigrationGuard(
      ["--project=reshpro-staging", "--tenant=okalodge"],
      { FIREBASE_SERVICE_ACCOUNT_KEY: JSON.stringify({ project_id: "reshpro-staging" }) }
    );
    expect(dry.isDryRun).toBe(true);
    expect(dry.projectId).toBe("reshpro-staging");

    expect(() =>
      validateMigrationGuard(
        ["--project=resi-pro", "--tenant=okalodge", "--confirm"],
        { FIREBASE_SERVICE_ACCOUNT_KEY: JSON.stringify({ project_id: "resi-pro" }) }
      )
    ).toThrow(/production/);
  });
});
