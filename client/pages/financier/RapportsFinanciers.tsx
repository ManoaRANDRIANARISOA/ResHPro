import { useMemo, useState } from "react";
import {
  Box,
  Paper,
  Typography,
  Grid,
  Stack,
  Button,
  Chip,
  Card,
  TextField,
} from "@mui/material";
import {
  Hotel,
  Restaurant,
  Event as EventIcon,
  Download,
  TrendingUp,
  AccountBalanceWallet,
  People,
  Assessment,
} from "@mui/icons-material";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  LineChart,
  Line,
  CartesianGrid,
  Legend,
  TooltipProps,
} from "recharts";
import {
  useFactures,
  usePaiements,
  useChambres,
  useHebergementReservations,
  useRestoReservations,
  useBulletinsPaie,
  useAvancesSalaire,
  useStockProduits,
} from "@/services/api";
import { useTenant } from "@/contexts/TenantContext";
import { Facture } from "@shared/api";
import { toHotelYMD, parseHotelYMDToNoon } from "@shared/hotelDates";
import {
  calculateFinancialSummaryForPeriod,
  calculateRoomOccupancyForPeriod,
  getMonthPeriodBoundsYMD,
} from "@shared/domain/financialReports";
import { exportToCSV } from "@/lib/export";
import {
  eachDayOfInterval,
  subDays,
  format,
} from "date-fns";
import { fr } from "date-fns/locale";

function CustomTooltip({ active, payload, label }: TooltipProps<number, string>) {
  if (active && payload && payload.length) {
    return (
      <Box
        sx={{
          bgcolor: "background.paper",
          p: 1.5,
          border: "1px solid #e2e8f0",
          borderRadius: 2,
          boxShadow: "0 4px 6px -1px rgba(0,0,0,0.1)",
        }}
      >
        <Typography variant="caption" fontWeight={800} color="text.secondary">
          {label}
        </Typography>
        {payload.map((entry, index) => (
          <Typography key={index} variant="body2" sx={{ color: entry.color, fontWeight: 700 }}>
            {entry.name === "taux" && `Taux d'occupation: ${entry.value}%`}
            {entry.name === "reservations" && `Réservations: ${entry.value}`}
            {entry.name === "revenus" && `Recettes: ${Number(entry.value).toLocaleString("fr-FR")} Ar`}
            {entry.name === "montant" && `Montant: ${Number(entry.value).toLocaleString("fr-FR")} Ar`}
          </Typography>
        ))}
      </Box>
    );
  }
  return null;
}

export default function RapportsFinanciers() {
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    toHotelYMD(new Date()).slice(0, 7)
  );
  const { startYMD, endExclusiveYMD, daysInPeriod } = useMemo(
    () => getMonthPeriodBoundsYMD(selectedMonth),
    [selectedMonth]
  );
  const selectedMonthLabel = useMemo(
    () => format(parseHotelYMDToNoon(startYMD), "MMMM yyyy", { locale: fr }),
    [startYMD]
  );

  const { data: factures } = useFactures();
  const { data: paiementsMois = [] } = usePaiements({ moisYMD: selectedMonth });
  const { data: hebergementAll } = useHebergementReservations();
  const { data: chambresData } = useChambres();
  const { data: restoResas } = useRestoReservations();
  const { data: bulletinsRH = [] } = useBulletinsPaie(selectedMonth);
  const { data: avancesRH = [] } = useAvancesSalaire(selectedMonth);
  const { data: stockProduits = [] } = useStockProduits();
  const { config } = useTenant();

  const isRHActive = Boolean(config?.modules?.rhPlanningPaie);

  // Données Restaurant sur 7 jours (calendrier civil UTC+3)
  const restoResa = useMemo(() => {
    const now = new Date();
    const days = eachDayOfInterval({ start: subDays(now, 6), end: now });
    return days.map((d) => {
      const targetYMD = toHotelYMD(d);
      const count = (restoResas || []).filter((r: any) => {
        const dateStr = r.dateDebut || r.date || "";
        if (!dateStr || r.statut === "annulee") return false;
        return toHotelYMD(dateStr) === targetYMD;
      }).length;
      return {
        name: format(d, "dd MMM", { locale: fr }),
        reservations: count,
      };
    });
  }, [restoResas]);

  // Taux d'occupation exact par chambre sur la période sélectionnée
  const occupancySummary = useMemo(
    () =>
      calculateRoomOccupancyForPeriod(
        hebergementAll,
        chambresData,
        startYMD,
        endExclusiveYMD
      ),
    [hebergementAll, chambresData, startYMD, endExclusiveYMD]
  );
  const occData = occupancySummary.perRoom;

  // Synthèse financière et RH strictement alignée sur selectedMonth
  const cashflowSummary = useMemo(
    () =>
      calculateFinancialSummaryForPeriod({
        factures,
        paiements: paiementsMois,
        bulletins: bulletinsRH,
        avances: avancesRH,
        stockProduits,
        selectedMonth,
        isRHActive,
      }),
    [factures, paiementsMois, bulletinsRH, avancesRH, stockProduits, selectedMonth, isRHActive]
  );

  // Chiffre d'Affaires Encaissé par Activité sur la période sélectionnée
  const ca = useMemo(() => {
    return [
      { name: "Hébergement", revenus: cashflowSummary.caBySource.Hebergement, fill: "#4f46e5" },
      { name: "Restaurant", revenus: cashflowSummary.caBySource.Restaurant, fill: "#f59e0b" },
      { name: "Événements", revenus: cashflowSummary.caBySource.Evenement, fill: "#10b981" },
    ];
  }, [cashflowSummary]);

  const cashflowChartData = useMemo(() => {
    return [
      {
        name: "Hébergement",
        montant: cashflowSummary.caBySource.Hebergement,
        type: "Entrée",
        fill: "#10b981",
      },
      {
        name: "Restaurant",
        montant: cashflowSummary.caBySource.Restaurant,
        type: "Entrée",
        fill: "#059669",
      },
      {
        name: "Événements",
        montant: cashflowSummary.caBySource.Evenement,
        type: "Entrée",
        fill: "#34d399",
      },
      {
        name: "Paie engagée",
        montant: cashflowSummary.salairesEngagesMois,
        type: "Engagement",
        fill: "#f97316",
      },
      {
        name: "Paie payée",
        montant: cashflowSummary.salairesPayesMois,
        type: "Décaissement",
        fill: "#ef4444",
      },
      {
        name: "Avances décaissées",
        montant: cashflowSummary.avancesDecaisseesMois,
        type: "Décaissement",
        fill: "#f87171",
      },
    ];
  }, [cashflowSummary]);

  function handleExportStats() {
    const rows = [
      { Périmètre: selectedMonthLabel, Indicateur: "Recettes Hébergement (encaissées)", Montant: cashflowSummary.caBySource.Hebergement },
      { Périmètre: selectedMonthLabel, Indicateur: "Recettes Restaurant (encaissées)", Montant: cashflowSummary.caBySource.Restaurant },
      { Périmètre: selectedMonthLabel, Indicateur: "Recettes Événements (encaissées)", Montant: cashflowSummary.caBySource.Evenement },
      { Périmètre: selectedMonthLabel, Indicateur: "Encaissements Période (payées + acomptes)", Montant: cashflowSummary.totalEntreesPeriod },
      { Périmètre: "Cumul Global", Indicateur: "Cumul Encaissements Toutes Périodes", Montant: cashflowSummary.totalEntreesCumulGlobal },
      { Périmètre: selectedMonthLabel, Indicateur: "Engagements Paie (bulletins validés/payés)", Montant: cashflowSummary.salairesEngagesMois },
      { Périmètre: selectedMonthLabel, Indicateur: "Décaissements Paie Réels (bulletins payés)", Montant: cashflowSummary.salairesPayesMois },
      { Périmètre: selectedMonthLabel, Indicateur: "Avances Salaires Décaissées", Montant: cashflowSummary.avancesDecaisseesMois },
      { Périmètre: selectedMonthLabel, Indicateur: "Solde Net d'Exploitation Période", Montant: cashflowSummary.soldeNetExploitationPeriod },
      { Périmètre: selectedMonthLabel, Indicateur: `Taux d'Occupation Global (${occupancySummary.occupiedRoomNights}/${occupancySummary.capacityRoomNights} nuitées)`, Montant: occupancySummary.globalOccupancyRate },
    ];
    exportToCSV(rows, `rapport_statistiques_financieres_${selectedMonth}`);
  }

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1400, mx: "auto" }}>
      {/* HEADER SECTION */}
      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        alignItems={{ xs: "flex-start", sm: "center" }}
        spacing={2}
        sx={{ mb: 3 }}
      >
        <Box>
          <Stack direction="row" alignItems="center" spacing={1.5} mb={0.5}>
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: 2.5,
                bgcolor: "#e0e7ff",
                color: "#4338ca",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Assessment />
            </Box>
            <Typography variant="h5" fontWeight={900} color="#0f172a">
              Rapports & Statistiques Financières
            </Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Analyse de rentabilité, taux d'occupation, ventilation d'activité et flux de trésorerie.
          </Typography>
        </Box>

        <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
          <TextField
            type="month"
            size="small"
            label="Période d'analyse"
            value={selectedMonth}
            onChange={(e) => {
              if (e.target.value) setSelectedMonth(e.target.value);
            }}
            InputLabelProps={{ shrink: true }}
            sx={{ bgcolor: "background.paper", minWidth: 170 }}
          />
          <Button
            variant="outlined"
            size="small"
            startIcon={<Download />}
            onClick={handleExportStats}
            sx={{
              fontWeight: 700,
              textTransform: "none",
              borderRadius: 2,
              borderColor: "#cbd5e1",
              color: "#334155",
            }}
          >
            Exporter les données (CSV)
          </Button>
        </Stack>
      </Stack>

      {/* KPI METRIC CARDS */}
      <Grid container spacing={2.5} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card
            elevation={0}
            sx={{
              p: 2.5,
              borderRadius: 3,
              border: "1px solid #bbf7d0",
              bgcolor: "#f0fdf4",
              height: "100%",
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
              <Box>
                <Typography variant="caption" fontWeight={800} color="#166534" textTransform="uppercase">
                  Trésorerie Nette ({selectedMonthLabel})
                </Typography>
                <Typography variant="h5" fontWeight={900} color="#15803d" mt={0.5}>
                  {cashflowSummary.totalEntreesPeriod.toLocaleString("fr-FR")}{" "}
                  <span style={{ fontSize: "0.85rem", fontWeight: 700 }}>Ar</span>
                </Typography>
                <Typography variant="caption" color="#166534" fontWeight={600} mt={0.5} display="block">
                  CA facturé : {cashflowSummary.totalFactureOfficielPeriod.toLocaleString("fr-FR")} Ar · Créances : {cashflowSummary.creancesRestantesGlobal.toLocaleString("fr-FR")} Ar
                </Typography>
              </Box>
              <Box
                sx={{
                  p: 1,
                  borderRadius: 2,
                  bgcolor: "#dcfce7",
                  color: "#166534",
                }}
              >
                <AccountBalanceWallet />
              </Box>
            </Stack>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card
            elevation={0}
            sx={{
              p: 2.5,
              borderRadius: 3,
              border: "1px solid #fecaca",
              bgcolor: "#fef2f2",
              height: "100%",
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
              <Box>
                <Typography variant="caption" fontWeight={800} color="#991b1b" textTransform="uppercase">
                  Engagements Paie {isRHActive ? `(${selectedMonthLabel})` : ""}
                </Typography>
                <Typography variant="h5" fontWeight={900} color="#b91c1c" mt={0.5}>
                  {cashflowSummary.salairesEngagesMois.toLocaleString("fr-FR")}{" "}
                  <span style={{ fontSize: "0.85rem", fontWeight: 700 }}>Ar</span>
                </Typography>
                <Typography variant="caption" color="#991b1b" fontWeight={600} mt={0.5} display="block">
                  Payés : {cashflowSummary.salairesPayesMois.toLocaleString("fr-FR")} Ar ({bulletinsRH.length} bulletins)
                </Typography>
              </Box>
              <Box
                sx={{
                  p: 1,
                  borderRadius: 2,
                  bgcolor: "#fee2e2",
                  color: "#b91c1c",
                }}
              >
                <People />
              </Box>
            </Stack>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card
            elevation={0}
            sx={{
              p: 2.5,
              borderRadius: 3,
              border: "1px solid #fed7aa",
              bgcolor: "#fff7ed",
              height: "100%",
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
              <Box>
                <Typography variant="caption" fontWeight={800} color="#9a3412" textTransform="uppercase">
                  Avances Décaissées ({selectedMonthLabel})
                </Typography>
                <Typography variant="h5" fontWeight={900} color="#c2410c" mt={0.5}>
                  {cashflowSummary.avancesDecaisseesMois.toLocaleString("fr-FR")}{" "}
                  <span style={{ fontSize: "0.85rem", fontWeight: 700 }}>Ar</span>
                </Typography>
                <Typography variant="caption" color="#9a3412" fontWeight={600} mt={0.5} display="block">
                  Approuvées / déduites sur le mois
                </Typography>
              </Box>
              <Box
                sx={{
                  p: 1,
                  borderRadius: 2,
                  bgcolor: "#ffedd5",
                  color: "#c2410c",
                }}
              >
                <TrendingUp />
              </Box>
            </Stack>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card
            elevation={0}
            sx={{
              p: 2.5,
              borderRadius: 3,
              border: "1px solid #c7d2fe",
              bgcolor: "#eef2ff",
              height: "100%",
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
              <Box>
                <Typography variant="caption" fontWeight={800} color="#3730a3" textTransform="uppercase">
                  Solde Net ({selectedMonthLabel})
                </Typography>
                <Typography
                  variant="h5"
                  fontWeight={900}
                  color={cashflowSummary.soldeNetExploitationPeriod >= 0 ? "#4338ca" : "#b91c1c"}
                  mt={0.5}
                >
                  {cashflowSummary.soldeNetExploitationPeriod.toLocaleString("fr-FR")}{" "}
                  <span style={{ fontSize: "0.85rem", fontWeight: 700 }}>Ar</span>
                </Typography>
                <Typography variant="caption" color="#3730a3" fontWeight={600} mt={0.5} display="block">
                  Encaissé période − décaissements RH réels
                </Typography>
              </Box>
              <Box
                sx={{
                  p: 1,
                  borderRadius: 2,
                  bgcolor: "#e0e7ff",
                  color: "#4338ca",
                }}
              >
                <Assessment />
              </Box>
            </Stack>
          </Card>
        </Grid>
      </Grid>

      {/* SECTION GRAPHIQUES 1 : PERFORMANCE COMMERCIALE & REVENUS PAR ACTIVITÉ */}
      <Grid container spacing={3} sx={{ mb: 3 }}>
        <Grid item xs={12} md={7}>
          <Paper sx={{ p: 3, borderRadius: 3, border: "1px solid #e2e8f0" }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
              <Box>
                <Typography variant="h6" fontWeight={800} color="#0f172a">
                  Chiffre d'Affaires Encaissé par Activité ({selectedMonthLabel})
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Montants perçus sur factures officielles soldées de la période (Ariary)
                </Typography>
              </Box>
              <Stack direction="row" spacing={1}>
                <Chip icon={<Hotel fontSize="small" />} label="Hébergement" size="small" sx={{ bgcolor: "#e0e7ff", color: "#4338ca", fontWeight: 700 }} />
                <Chip icon={<Restaurant fontSize="small" />} label="Restaurant" size="small" sx={{ bgcolor: "#fef3c7", color: "#b45309", fontWeight: 700 }} />
                <Chip icon={<EventIcon fontSize="small" />} label="Événements" size="small" sx={{ bgcolor: "#dcfce7", color: "#15803d", fontWeight: 700 }} />
              </Stack>
            </Stack>
            <ResponsiveContainer width="100%" height={270}>
              <BarChart data={ca}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" stroke="#64748b" />
                <YAxis stroke="#64748b" tickFormatter={(v) => `${(v / 1000000).toFixed(1)}M`} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="revenus" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Paper>
        </Grid>

        <Grid item xs={12} md={5}>
          <Paper sx={{ p: 3, borderRadius: 3, border: "1px solid #e2e8f0" }}>
            <Box mb={2}>
              <Typography variant="h6" fontWeight={800} color="#0f172a">
                Réservations Restaurant (7j)
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Fréquentation quotidienne des couverts
              </Typography>
            </Box>
            <ResponsiveContainer width="100%" height={270}>
              <LineChart data={restoResa}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" stroke="#64748b" />
                <YAxis stroke="#64748b" allowDecimals={false} />
                <Tooltip content={<CustomTooltip />} />
                <Line
                  type="monotone"
                  dataKey="reservations"
                  stroke="#4f46e5"
                  strokeWidth={3}
                  dot={{ r: 4, fill: "#4f46e5" }}
                />
              </LineChart>
            </ResponsiveContainer>
          </Paper>
        </Grid>
      </Grid>

      {/* SECTION GRAPHIQUES 2 : TAUX D'OCCUPATION PAR CHAMBRE */}
      <Paper sx={{ p: 3, borderRadius: 3, border: "1px solid #e2e8f0", mb: 3 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
          <Box>
            <Typography variant="h6" fontWeight={800} color="#0f172a">
              Taux d'Occupation par Chambre (%) — {selectedMonthLabel}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Nuitées occupées réelles / {daysInPeriod} jours · Taux global : {occupancySummary.globalOccupancyRate}% ({occupancySummary.occupiedRoomNights}/{occupancySummary.capacityRoomNights} nuitées)
            </Typography>
          </Box>
          <Chip label={`${occupancySummary.globalOccupancyRate}% global`} size="small" variant="outlined" sx={{ fontWeight: 700 }} />
        </Stack>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={occData}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
            <XAxis dataKey="name" stroke="#64748b" />
            <YAxis stroke="#64748b" unit="%" domain={[0, 100]} />
            <Tooltip content={<CustomTooltip />} />
            <Bar dataKey="taux" fill="#10b981" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Paper>

      {/* SECTION GRAPHIQUES 3 : FLUX DE TRÉSORERIE RECETTES VS CHARGES */}
      <Paper sx={{ p: 3, borderRadius: 3, border: "1px solid #e2e8f0" }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
          <Box>
            <Typography variant="h6" fontWeight={800} color="#0f172a">
              Ventilation Comparative : Recettes vs Décaissements (Ariary)
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Comparaison directe des postes d'entrées et de sorties d'exploitation
            </Typography>
          </Box>
          {isRHActive && (
            <Chip label="Données RH intégrées" size="small" sx={{ bgcolor: "#e0e7ff", color: "#3730a3", fontWeight: 700 }} />
          )}
        </Stack>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={cashflowChartData}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
            <XAxis dataKey="name" stroke="#64748b" />
            <YAxis stroke="#64748b" tickFormatter={(v) => `${(v / 1000000).toFixed(1)}M`} />
            <Tooltip content={<CustomTooltip />} />
            <Bar dataKey="montant" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Paper>
    </Box>
  );
}
