import { describe, expect, it } from "vitest";
import {
  AvanceSalaire,
  Employe,
  PointagePresence,
} from "../api";
import {
  MONTHLY_CONTRACTUAL_HOURS,
  computeEmployeePayroll,
  filterEligibleAvancesForPayroll,
  isPayrollBatchReady,
  resolveBulletinDisplayBreakdown,
  validateAvanceSalaireCreate,
} from "./rhPayroll";
import {
  clearPointageDraftForDate,
  countUnsavedPointageDraftsForDate,
  getPointageDraft,
  getPointageMonthsForRange,
  makePointageDraftKey,
  setPointageDraftField,
} from "./pointageDrafts";

const baseEmploye: Employe = {
  id: "emp1",
  matricule: "EMP-001",
  nom: "RAZAFY",
  prenom: "Jean",
  departement: "restaurant",
  poste: "Serveur",
  typeContrat: "CDI",
  dateEmbauche: "2024-01-01",
  statut: "actif",
  telephone: "0340000000",
  salaireBase: 173330,
  tauxHoraire: 2000,
  modePaiement: "especes",
  assujettiCnaps: false,
  assujettiOstie: false,
  assujettiIrsa: false,
};

describe("rhPayroll (E15, E16, E17, §10.6)", () => {
  it("E15 : n'inclut que les avances approuvées (> 0, non déduites) et rejette <= 0 / NaN", () => {
    const avances: AvanceSalaire[] = [
      {
        id: "av-approuve",
        employeId: "emp1",
        employeNom: "RAZAFY Jean",
        moisConcerne: "2026-12",
        dateDemande: "2026-12-01",
        montant: 40000,
        motif: "Acompte",
        statut: "approuve",
        modeVersement: "especes",
      },
      {
        id: "av-attente",
        employeId: "emp1",
        employeNom: "RAZAFY Jean",
        moisConcerne: "2026-12",
        dateDemande: "2026-12-02",
        montant: 25000,
        motif: "En attente",
        statut: "en_attente",
        modeVersement: "especes",
      },
      {
        id: "av-refuse",
        employeId: "emp1",
        employeNom: "RAZAFY Jean",
        moisConcerne: "2026-12",
        dateDemande: "2026-12-03",
        montant: 15000,
        motif: "Refusé",
        statut: "refuse",
        modeVersement: "especes",
      },
      {
        id: "av-deduit",
        employeId: "emp1",
        employeNom: "RAZAFY Jean",
        moisConcerne: "2026-12",
        dateDemande: "2026-12-04",
        montant: 10000,
        motif: "Déjà déduit",
        statut: "deduit",
        bulletinPaieId: "2026-12_emp1",
        modeVersement: "especes",
      },
    ];

    const eligibles = filterEligibleAvancesForPayroll(avances, "emp1", "2026-12");
    expect(eligibles.map((a) => a.id)).toEqual(["av-approuve"]);

    expect(() =>
      validateAvanceSalaireCreate({
        employeId: "emp1",
        employeNom: "RAZAFY Jean",
        moisConcerne: "2026-12",
        dateDemande: "2026-12-05",
        montant: 0,
        motif: "Zéro",
        statut: "approuve",
        modeVersement: "especes",
      })
    ).toThrow();

    expect(() =>
      validateAvanceSalaireCreate({
        employeId: "emp1",
        employeNom: "RAZAFY Jean",
        moisConcerne: "2026-12",
        dateDemande: "2026-12-05",
        montant: -5000,
        motif: "Négatif",
        statut: "approuve",
        modeVersement: "especes",
      })
    ).toThrow();

    expect(() =>
      validateAvanceSalaireCreate({
        employeId: "emp1",
        employeNom: "RAZAFY Jean",
        moisConcerne: "2026-12",
        dateDemande: "2026-12-05",
        montant: Number.NaN,
        motif: "NaN",
        statut: "approuve",
        modeVersement: "especes",
      })
    ).toThrow();
  });

  it("E16 : calcule exactement base 173 330, tauxHoraire 2000 et 10h HS (25% + 50%) alignés avec l'impression", () => {
    const pointages: PointagePresence[] = [
      {
        id: "pt1",
        employeId: "emp1",
        employeNom: "RAZAFY Jean",
        date: "2026-12-10",
        heuresNormales: 160,
        heuresSup: 10,
        statut: "present",
      },
    ];

    const bulletin = computeEmployeePayroll({
      employe: baseEmploye,
      periode: "2026-12",
      pointages,
      avances: [],
      numero: "PAY-202612-001",
      dateEmission: "2026-12-31T10:00:00.000Z",
    });

    // 8h @ 2000 * 1.25 = 20 000 ; 2h @ 2000 * 1.5 = 6 000 => 26 000
    expect(bulletin.tauxHoraireApplique).toBe(2000);
    expect(bulletin.heuresSup25).toBe(8);
    expect(bulletin.heuresSup50).toBe(2);
    expect(bulletin.montantHeuresSup25).toBe(20000);
    expect(bulletin.montantHeuresSup50).toBe(6000);
    expect(bulletin.montantHeuresSup100).toBe(0);
    expect(bulletin.montantHeuresSup).toBe(26000);
    expect(bulletin.salaireBrut).toBe(173330 + 26000);

    const printed = resolveBulletinDisplayBreakdown(bulletin, baseEmploye);
    expect(printed.tauxHoraireApplique).toBe(2000);
    expect(printed.montantHeuresSup25).toBe(20000);
    expect(printed.montantHeuresSup50).toBe(6000);
    expect(printed.montantHeuresSup25 + printed.montantHeuresSup50).toBe(
      bulletin.montantHeuresSup
    );
  });

  it("§10.6 : distingue 0 heure normale pointée (conserve 0) vs aucun pointage (173.33)", () => {
    const zeroPointage: PointagePresence[] = [
      {
        id: "pt-abs",
        employeId: "emp1",
        employeNom: "RAZAFY Jean",
        date: "2026-12-02",
        heuresNormales: 0,
        heuresSup: 0,
        statut: "absent_injustifie",
      },
    ];

    const withZeroHours = computeEmployeePayroll({
      employe: baseEmploye,
      periode: "2026-12",
      pointages: zeroPointage,
      avances: [],
      numero: "PAY-202612-001",
    });
    expect(withZeroHours.hasPointagesSurPeriode).toBe(true);
    expect(withZeroHours.heuresNormales).toBe(0);
    expect(resolveBulletinDisplayBreakdown(withZeroHours).heuresNormales).toBe(0);

    const withoutAnyPointage = computeEmployeePayroll({
      employe: baseEmploye,
      periode: "2026-12",
      pointages: [],
      avances: [],
      numero: "PAY-202612-002",
    });
    expect(withoutAnyPointage.hasPointagesSurPeriode).toBe(false);
    expect(withoutAnyPointage.heuresNormales).toBe(MONTHLY_CONTRACTUAL_HOURS);
  });

  it("E17 : bloque la génération tant que les sources chargent, rafraîchissent ou sont en erreur", () => {
    expect(
      isPayrollBatchReady({ isLoading: true, isFetching: false, isError: false })
    ).toBe(false);
    expect(
      isPayrollBatchReady({ isLoading: false, isFetching: true, isError: false })
    ).toBe(false);
    expect(
      isPayrollBatchReady({ isLoading: false, isFetching: false, isError: true })
    ).toBe(false);
    expect(
      isPayrollBatchReady({ isLoading: false, isFetching: false, isError: false })
    ).toBe(true);
  });
});

describe("pointageDrafts (E18, §10.6)", () => {
  it("E18 : isole strictement les brouillons par (date, employeId) entre le 2026-12-07 et le 2026-12-08", () => {
    expect(makePointageDraftKey("2026-12-07", "emp1")).toBe("2026-12-07::emp1");
    expect(makePointageDraftKey("2026-12-08", "emp1")).toBe("2026-12-08::emp1");

    let drafts = setPointageDraftField(
      {},
      "2026-12-07",
      "emp1",
      "heureArriveeReelle",
      "09:15"
    );
    drafts = setPointageDraftField(
      drafts,
      "2026-12-08",
      "emp1",
      "heureArriveeReelle",
      "07:45"
    );

    expect(getPointageDraft(drafts, "2026-12-07", "emp1").heureArriveeReelle).toBe(
      "09:15"
    );
    expect(getPointageDraft(drafts, "2026-12-08", "emp1").heureArriveeReelle).toBe(
      "07:45"
    );
    expect(countUnsavedPointageDraftsForDate(drafts, "2026-12-07")).toBe(1);

    // Sauvegarder 2026-12-07 ne doit jamais écraser/effacer 2026-12-08
    drafts = clearPointageDraftForDate(drafts, "2026-12-07", "emp1");
    expect(getPointageDraft(drafts, "2026-12-07", "emp1")).toEqual({});
    expect(getPointageDraft(drafts, "2026-12-08", "emp1").heureArriveeReelle).toBe(
      "07:45"
    );
  });

  it("§10.6 : retourne les deux mois d'une semaine à cheval sur deux mois", () => {
    expect(getPointageMonthsForRange("2026-11-30", "2026-12-06")).toEqual([
      "2026-11",
      "2026-12",
    ]);
    expect(getPointageMonthsForRange("2026-12-07", "2026-12-13")).toEqual([
      "2026-12",
    ]);
  });
});
