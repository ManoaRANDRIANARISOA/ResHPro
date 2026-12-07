import React, { useMemo, useState } from "react";
import {
  Box,
  Paper,
  Typography,
  Grid,
  Stack,
  Button,
  Chip,
  MenuItem,
  Select,
  FormControl,
  InputLabel,
  Card,
  CardContent,
} from "@mui/material";
import {
  TrendingUp,
  AccountBalanceWallet,
  People,
  Assessment,
  Hotel,
  Restaurant,
  Event as EventIcon,
  Download,
  CalendarToday,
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
  useChambres,
  useHebergementReservations,
  useRestoReservations,
  useBulletinsPaie,
  useAvancesSalaire,
  useStockProduits,
} from "@/services/api";
import { useTenant } from "@/contexts/TenantContext";
import { Facture, isProformaDocument } from "@shared/api";
import { exportToCSV } from "@/lib/export";
import {
  eachDayOfInterval,
  startOfMonth,
  endOfMonth,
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
  const { data: factures, isLoading: loadingFactures } = useFactures();
  const { data: hebergementAll } = useHebergementReservations();
  const { data: chambresData } = useChambres();
  const { data: restoResas } = useRestoReservations();
  const { data: bulletinsRH = [] } = useBulletinsPaie();
  const { data: avancesRH = [] } = useAvancesSalaire();
  const { data: stockProduits = [] } = useStockProduits();
  const { config } = useTenant();

  const isRHActive = Boolean(config?.modules?.rhPlanningPaie);

  const [period, setPeriod] = useState<"current_month" | "last_30_days">("current_month");

  // Données Restaurant sur 7 jours
  const restoResa = useMemo(() => {
    const now = new Date();
    const days = eachDayOfInterval({ start: subDays(now, 6), end: now });
    return days.map((d) => {
      const dayStart = new Date(d);
      dayStart.setHours(0, 0, 0, 0);
      const count = (restoResas || []).filter((r: any) => {
        const dateStr = r.dateDebut || r.date || "";
        if (!dateStr) return false;
        const rd = new Date(dateStr);
        rd.setHours(0, 0, 0, 0);
        return r.statut !== "annulee" && rd.getTime() === dayStart.getTime();
      }).length;
      return {
        name: format(d, "dd MMM", { locale: fr }),
        reservations: count,
      };
    });
  }, [restoResas]);

  // Taux d'occupation des chambres
  const occData = useMemo(() => {
    const now = new Date();
    const mStart = startOfMonth(now);
    const mEnd = endOfMonth(now);
    const totalDays = eachDayOfInterval({ start: mStart, end: mEnd }).length;
    const allRooms = chambresData || [];
    const counts: Record<string, number> = Object.fromEntries(
      allRooms.map((ch) => [ch.id, 0])
    );
    (hebergementAll || [])
      .filter((r) => r.statut !== "annulee" && r.statut !== "no_show")
      .forEach((r) => {
        const roomIds =
          r.chambreIds && r.chambreIds.length > 0
            ? r.chambreIds
            : r.chambreId
            ? [r.chambreId]
            : [];
        if (roomIds.length === 0) return;
        const s = new Date(r.dateDebut);
        const e = new Date(r.dateFin ?? r.dateDebut);
        const start = s < mStart ? mStart : s;
        const end = e > mEnd ? mEnd : e;
        if (end <= start) return;
        const days = eachDayOfInterval({ start, end });
        roomIds.forEach((rid) => {
          if (rid in counts) {
            counts[rid] = (counts[rid] || 0) + days.length;
          }
        });
      });
    return allRooms.map((ch) => ({
      name: `${ch.numero}`,
      taux: totalDays ? Math.round(((counts[ch.id] || 0) / totalDays) * 100) : 0,
    }));
  }, [hebergementAll, chambresData]);

  // Chiffre d'Affaires Encaissé par Activité
  const ca = useMemo(() => {
    const sum = (src: Facture["source"]) =>
      (factures || [])
        .filter((f) => f.source === src && f.statut === "payee" && !isProformaDocument(f))
        .reduce((s, f) => s + f.totalTTC, 0);
    return [
      { name: "Hébergement", revenus: sum("Hebergement"), fill: "#4f46e5" },
      { name: "Restaurant", revenus: sum("Restaurant"), fill: "#f59e0b" },
      { name: "Événements", revenus: sum("Evenement"), fill: "#10b981" },
    ];
  }, [factures]);

  // Total Trésorerie Encaissée (Payées + Acomptes sur Émises)
  const totalEntrees = useMemo(() => {
    const officialFactures = (factures || []).filter((f) => !isProformaDocument(f));
    const payees = officialFactures.filter((f) => f.statut === "payee");
    const totalAcomptes = officialFactures
      .filter((f) => f.statut === "emise")
      .reduce((s, f) => s + Number(f.accompte || 0), 0);
    return payees.reduce((s, f) => s + f.totalTTC, 0) + totalAcomptes;
  }, [factures]);

  // Flux de Trésorerie & Sorties RH
  const cashflowSummary = useMemo(() => {
    const salairesPayes = bulletinsRH
      .filter((b) => b.statut === "paye")
      .reduce((acc, b) => acc + (b.salaireNet || 0), 0);
    const salairesTotalMois = bulletinsRH.reduce((acc, b) => acc + (b.salaireNet || 0), 0);
    const avancesPayees = avancesRH
      .filter((a) => a.statut === "approuve")
      .reduce((acc, a) => acc + (a.montant || 0), 0);
    const cotisationsTotales = bulletinsRH.reduce(
      (acc, b) => acc + (b.totalCotisationsSalariales || 0) + (b.irsa || 0),
      0
    );
    const valeurStock = (stockProduits || []).reduce(
      (acc, p) => acc + (p.stock || 0) * (p.prixUnitaire || 0),
      0
    );

    const totalSortiesRH = isRHActive ? salairesPayes + avancesPayees : 0;
    const totalSortiesGlobal = totalSortiesRH;
    const soldeNetExploitation = totalEntrees - totalSortiesGlobal;

    return {
      totalEntrees,
      salairesPayes,
      salairesTotalMois,
      avancesPayees,
      cotisationsTotales,
      valeurStock,
      totalSortiesRH,
      totalSortiesGlobal,
      soldeNetExploitation,
    };
  }, [totalEntrees, bulletinsRH, avancesRH, stockProduits, isRHActive]);

  const cashflowChartData = useMemo(() => {
    return [
      {
        name: "Hébergement",
        montant: ca.find((c) => c.name === "Hébergement")?.revenus || 0,
        type: "Entrée",
        fill: "#10b981",
      },
      {
        name: "Restaurant",
        montant: ca.find((c) => c.name === "Restaurant")?.revenus || 0,
        type: "Entrée",
        fill: "#059669",
      },
      {
        name: "Événements",
        montant: ca.find((c) => c.name === "Événements")?.revenus || 0,
        type: "Entrée",
        fill: "#34d399",
      },
      {
        name: "Masse Salariale",
        montant: cashflowSummary.salairesTotalMois,
        type: "Sortie",
        fill: "#ef4444",
      },
      {
        name: "Avances Salaires",
        montant: cashflowSummary.avancesPayees,
        type: "Sortie",
        fill: "#f87171",
      },
    ];
  }, [ca, cashflowSummary]);

  function handleExportStats() {
    const rows = [
      { Indicateur: "Recettes Hébergement", Montant: ca[0].revenus },
      { Indicateur: "Recettes Restaurant", Montant: ca[1].revenus },
      { Indicateur: "Recettes Événements", Montant: ca[2].revenus },
      { Indicateur: "Total Trésorerie Encaissée", Montant: cashflowSummary.totalEntrees },
      { Indicateur: "Masse Salariale du Mois", Montant: cashflowSummary.salairesTotalMois },
      { Indicateur: "Avances Accordées", Montant: cashflowSummary.avancesPayees },
      { Indicateur: "Solde Net d'Exploitation", Montant: cashflowSummary.soldeNetExploitation },
    ];
    exportToCSV(rows, "rapport_statistiques_financieres");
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

        <Stack direction="row" spacing={1.5}>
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
                  Total Encaissé Réel
                </Typography>
                <Typography variant="h5" fontWeight={900} color="#15803d" mt={0.5}>
                  {cashflowSummary.totalEntrees.toLocaleString("fr-FR")}{" "}
                  <span style={{ fontSize: "0.85rem", fontWeight: 700 }}>Ar</span>
                </Typography>
                <Typography variant="caption" color="#166534" fontWeight={600} mt={0.5} display="block">
                  Factures soldées + acomptes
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
                  Masse Salariale {isRHActive ? "(RH)" : ""}
                </Typography>
                <Typography variant="h5" fontWeight={900} color="#b91c1c" mt={0.5}>
                  {cashflowSummary.salairesTotalMois.toLocaleString("fr-FR")}{" "}
                  <span style={{ fontSize: "0.85rem", fontWeight: 700 }}>Ar</span>
                </Typography>
                <Typography variant="caption" color="#991b1b" fontWeight={600} mt={0.5} display="block">
                  {bulletinsRH.length} salarié(s) enregistrés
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
                  Avances Salaires Versées
                </Typography>
                <Typography variant="h5" fontWeight={900} color="#c2410c" mt={0.5}>
                  {cashflowSummary.avancesPayees.toLocaleString("fr-FR")}{" "}
                  <span style={{ fontSize: "0.85rem", fontWeight: 700 }}>Ar</span>
                </Typography>
                <Typography variant="caption" color="#9a3412" fontWeight={600} mt={0.5} display="block">
                  Acomptes accordés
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
                  Solde d'Exploitation Net
                </Typography>
                <Typography
                  variant="h5"
                  fontWeight={900}
                  color={cashflowSummary.soldeNetExploitation >= 0 ? "#4338ca" : "#b91c1c"}
                  mt={0.5}
                >
                  {cashflowSummary.soldeNetExploitation.toLocaleString("fr-FR")}{" "}
                  <span style={{ fontSize: "0.85rem", fontWeight: 700 }}>Ar</span>
                </Typography>
                <Typography variant="caption" color="#3730a3" fontWeight={600} mt={0.5} display="block">
                  Recettes nettes moins charges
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
                  Chiffre d'Affaires Encaissé par Activité
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Montants réels perçus sur factures soldées (Ariary)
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
              Taux d'Occupation par Chambre (%) — Mois en cours
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Ratio de nuitées occupées sur le nombre total de jours du mois ({format(new Date(), "MMMM yyyy", { locale: fr })})
            </Typography>
          </Box>
          <Chip label="Capacité Hébergement" size="small" variant="outlined" sx={{ fontWeight: 700 }} />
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
