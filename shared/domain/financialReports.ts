import {
  AvanceSalaire,
  BulletinPaie,
  Chambre,
  Facture,
  Paiement,
  Reservation,
  StockProduit,
  getReservationStays,
  isProformaDocument,
} from "../api";
import { expandStayNightsYMD } from "./hebergementAvailability";
import { addDaysToYMD, diffNightsYMD, toHotelYMD } from "../hotelDates";
import { computeTreasuryFlowsForPeriod } from "./paiements";

export interface MonthPeriodBounds {
  selectedMonth: string; // YYYY-MM
  startYMD: string; // YYYY-MM-01
  endExclusiveYMD: string; // YYYY-(MM+1)-01
  daysInPeriod: number;
}

/**
 * Calcule les bornes civiles UTC+3 [startYMD, endExclusiveYMD) pour un mois YYYY-MM.
 */
export function getMonthPeriodBoundsYMD(selectedMonth: string): MonthPeriodBounds {
  const match = /^(\d{4})-(\d{2})$/.exec((selectedMonth || "").trim());
  const nowYMD = toHotelYMD(new Date());
  const year = match ? Number(match[1]) : Number(nowYMD.slice(0, 4));
  const month = match ? Number(match[2]) : Number(nowYMD.slice(5, 7));

  const safeMonth = month >= 1 && month <= 12 ? month : 1;
  const startYMD = `${year}-${String(safeMonth).padStart(2, "0")}-01`;
  const nextYear = safeMonth === 12 ? year + 1 : year;
  const nextMonth = safeMonth === 12 ? 1 : safeMonth + 1;
  const endExclusiveYMD = `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`;
  const daysInPeriod = Math.max(1, diffNightsYMD(startYMD, endExclusiveYMD));

  return {
    selectedMonth: `${year}-${String(safeMonth).padStart(2, "0")}`,
    startYMD,
    endExclusiveYMD,
    daysInPeriod,
  };
}

export interface RoomOccupancyDatum {
  chambreId: string;
  name: string;
  occupiedNights: number;
  totalDays: number;
  taux: number; // borné [0, 100]
}

export interface PeriodOccupancyResult {
  perRoom: RoomOccupancyDatum[];
  occupiedRoomNights: number;
  capacityRoomNights: number;
  daysInPeriod: number;
  globalOccupancyRate: number; // borné [0, 100]
}

/**
 * Calcule le taux d'occupation réel sur [startYMD, endExclusiveYMD) :
 * - Itère séjour par séjour via getReservationStays(r)
 * - Exclut le jour de départ (check-out) et les réservations/séjours annulés ou no_show
 * - Déduplique les nuits par clé `${chambreId}_${nightYMD}` pour borner strictement dans [0, 100]%
 */
export function calculateRoomOccupancyForPeriod(
  reservations: Reservation[] | undefined | null,
  rooms: Chambre[] | undefined | null,
  startYMD: string,
  endExclusiveYMD: string
): PeriodOccupancyResult {
  const activeRooms = (rooms || []).filter((r) => !r.archivedAt);
  const daysInPeriod = Math.max(1, diffNightsYMD(startYMD, endExclusiveYMD));

  const perRoomNights: Record<string, Set<string>> = {};
  for (const ch of activeRooms) {
    perRoomNights[ch.id] = new Set<string>();
  }
  const occupiedKeys = new Set<string>();

  for (const r of reservations || []) {
    if (r.type !== "hebergement") continue;
    if (r.statut === "annulee" || r.statut === "no_show") continue;

    const stays = getReservationStays(r);
    for (const stay of stays) {
      if (stay.statut === "annulee" || stay.statut === "no_show") continue;
      if (!stay.chambreId || !(stay.chambreId in perRoomNights)) continue;

      const nights = expandStayNightsYMD(stay.dateDebut, stay.dateFin);
      for (const nightYMD of nights) {
        if (nightYMD >= startYMD && nightYMD < endExclusiveYMD) {
          occupiedKeys.add(`${stay.chambreId}_${nightYMD}`);
          perRoomNights[stay.chambreId].add(nightYMD);
        }
      }
    }
  }

  const perRoom: RoomOccupancyDatum[] = activeRooms.map((ch) => {
    const occupiedNights = perRoomNights[ch.id].size;
    const rawPct = Math.round((occupiedNights / daysInPeriod) * 100);
    return {
      chambreId: ch.id,
      name: String(ch.numero || ch.id),
      occupiedNights,
      totalDays: daysInPeriod,
      taux: Math.min(100, Math.max(0, rawPct)),
    };
  });

  const capacityRoomNights = activeRooms.length * daysInPeriod;
  const globalOccupancyRate =
    capacityRoomNights > 0
      ? Math.min(100, Math.max(0, Math.round((occupiedKeys.size / capacityRoomNights) * 1000) / 10))
      : 0;

  return {
    perRoom,
    occupiedRoomNights: occupiedKeys.size,
    capacityRoomNights,
    daysInPeriod,
    globalOccupancyRate,
  };
}

export interface FinancialPeriodSummary {
  selectedMonth: string;
  startYMD: string;
  endExclusiveYMD: string;
  caBySource: {
    Hebergement: number;
    Restaurant: number;
    Evenement: number;
  };
  totalEntreesPeriod: number;
  totalEncaissementsBrutsPeriod: number;
  totalRemboursementsPeriod: number;
  totalFactureOfficielPeriod: number;
  totalEntreesCumulGlobal: number;
  creancesRestantesGlobal: number;
  parModePaiementPeriod: Record<string, number>;
  salairesPayesMois: number;
  salairesEngagesMois: number;
  salairesBrouillonsMois: number;
  avancesDecaisseesMois: number;
  cotisationsTotalesMois: number;
  totalSortiesRHPeriod: number;
  soldeNetExploitationPeriod: number;
  valeurStockActuelle: number;
  periodOfficialFacturesCount: number;
  periodBulletinsCount: number;
}

/**
 * Calcule tous les agrégats financiers et RH sur une période temporelle commune `selectedMonth` (YYYY-MM),
 * tout en conservant l'indicateur distinct de cumul global encaissé pour éviter toute confusion.
 */
export function calculateFinancialSummaryForPeriod(params: {
  factures: Facture[] | undefined | null;
  paiements?: Paiement[] | null;
  bulletins: BulletinPaie[] | undefined | null;
  avances: AvanceSalaire[] | undefined | null;
  stockProduits: StockProduit[] | undefined | null;
  selectedMonth: string;
  isRHActive: boolean;
}): FinancialPeriodSummary {
  const { startYMD, endExclusiveYMD, selectedMonth } = getMonthPeriodBoundsYMD(params.selectedMonth);
  const endInclusiveYMD = addDaysToYMD(endExclusiveYMD, -1);
  const allFactures = params.factures || [];
  const allOfficialActive = allFactures.filter(
    (f) => !isProformaDocument(f) && f.statut !== "annulee"
  );

  const periodOfficialFactures = allOfficialActive.filter((f) => {
    const fYMD = f.dateYMD || toHotelYMD(f.date);
    return fYMD >= startYMD && fYMD < endExclusiveYMD;
  });

  // Trésorerie nette sur la période (journal paiements prioritaire + fallback legacy ADR-003)
  const treasuryPeriod = computeTreasuryFlowsForPeriod(
    allFactures,
    params.paiements,
    startYMD,
    endInclusiveYMD
  );

  const caBySource = treasuryPeriod.parSource;
  const totalEntreesPeriod = treasuryPeriod.tresorerieNette;
  const totalFactureOfficielPeriod = periodOfficialFactures.reduce(
    (acc, f) => acc + Number(f.totalTTC || 0),
    0
  );

  // Cumul global encaissé (compatible avec paiements bornés par mois grâce à montantPaye/hasPaymentLedger)
  const paiementsByFacture = new Map<string, number>();
  for (const p of params.paiements || []) {
    const amt = Number(p.montant || 0);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    const signed = p.type === "remboursement" ? -amt : amt;
    paiementsByFacture.set(
      p.factureId,
      (paiementsByFacture.get(p.factureId) || 0) + signed
    );
  }

  let totalEntreesCumulGlobal = 0;
  let creancesRestantesGlobal = 0;
  for (const f of allFactures) {
    const totalTTC = Math.max(0, Number(f.totalTTC || 0));
    let netPaidForDoc = 0;
    if (f.hasPaymentLedger) {
      netPaidForDoc = Math.max(0, Number(f.montantPaye ?? 0));
      totalEntreesCumulGlobal += netPaidForDoc;
    } else if (paiementsByFacture.has(f.id)) {
      netPaidForDoc = Math.max(0, paiementsByFacture.get(f.id) || 0);
      totalEntreesCumulGlobal += netPaidForDoc;
    } else if (!isProformaDocument(f) && f.statut !== "annulee") {
      netPaidForDoc =
        f.statut === "payee" ? totalTTC : Math.max(0, Number(f.accompte || 0));
      totalEntreesCumulGlobal += netPaidForDoc;
    }

    if (!isProformaDocument(f) && f.statut !== "annulee") {
      creancesRestantesGlobal += Math.max(0, totalTTC - netPaidForDoc);
    }
  }

  const periodBulletins = (params.bulletins || []).filter(
    (b) => !b.periode || b.periode === selectedMonth
  );
  const periodAvances = (params.avances || []).filter(
    (a) => !a.moisConcerne || a.moisConcerne === selectedMonth
  );

  const salairesPayesMois = periodBulletins
    .filter((b) => b.statut === "paye")
    .reduce((acc, b) => acc + Number(b.salaireNet || 0), 0);
  const salairesEngagesMois = periodBulletins
    .filter((b) => b.statut === "valide" || b.statut === "paye")
    .reduce((acc, b) => acc + Number(b.salaireNet || 0), 0);
  const salairesBrouillonsMois = periodBulletins
    .filter((b) => b.statut === "brouillon")
    .reduce((acc, b) => acc + Number(b.salaireNet || 0), 0);

  const avancesDecaisseesMois = periodAvances
    .filter((a) => a.statut === "approuve" || a.statut === "deduit")
    .reduce((acc, a) => acc + Number(a.montant || 0), 0);
  const cotisationsTotalesMois = periodBulletins.reduce(
    (acc, b) => acc + Number(b.totalCotisationsSalariales || 0) + Number(b.irsa || 0),
    0
  );

  const totalSortiesRHPeriod = params.isRHActive
    ? salairesPayesMois + avancesDecaisseesMois
    : 0;
  const soldeNetExploitationPeriod = totalEntreesPeriod - totalSortiesRHPeriod;

  const valeurStockActuelle = (params.stockProduits || [])
    .filter((p) => !p.archivedAt)
    .reduce((acc, p) => acc + Number(p.stock || 0) * Number(p.prixUnitaire || 0), 0);

  return {
    selectedMonth,
    startYMD,
    endExclusiveYMD,
    caBySource,
    totalEntreesPeriod,
    totalEncaissementsBrutsPeriod: treasuryPeriod.encaissements,
    totalRemboursementsPeriod: treasuryPeriod.remboursements,
    totalFactureOfficielPeriod,
    totalEntreesCumulGlobal,
    creancesRestantesGlobal,
    parModePaiementPeriod: treasuryPeriod.parModePaiement,
    salairesPayesMois,
    salairesEngagesMois,
    salairesBrouillonsMois,
    avancesDecaisseesMois,
    cotisationsTotalesMois,
    totalSortiesRHPeriod,
    soldeNetExploitationPeriod,
    valeurStockActuelle,
    periodOfficialFacturesCount: periodOfficialFactures.length,
    periodBulletinsCount: periodBulletins.length,
  };
}
