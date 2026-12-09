import { useState, useMemo, useEffect, useCallback, Fragment } from "react";
import {
  Box,
  Typography,
  Stack,
  Button,
  IconButton,
  Tooltip,
  Paper,
  Chip,
} from "@mui/material";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import TodayIcon from "@mui/icons-material/Today";
import FullscreenIcon from "@mui/icons-material/Fullscreen";
import FullscreenExitIcon from "@mui/icons-material/FullscreenExit";
import AddCircleOutlineIcon from "@mui/icons-material/AddCircleOutline";
import PersonIcon from "@mui/icons-material/Person";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import ViewWeekIcon from "@mui/icons-material/ViewWeek";
import {
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  startOfWeek,
  endOfWeek,
  format,
  addMonths,
  addWeeks,
  isSameDay,
  addDays,
} from "date-fns";
import { fr } from "date-fns/locale";
import { getReservationStays, isRoomInMaintenanceDuring, type Chambre, type Reservation, type Client, type Facture, type ChambreMaintenance } from "@shared/api";
import {
  toHotelYMD,
  formatHotelDateShort,
  diffNightsYMD,
  addDaysToYMD,
} from "@shared/hotelDates";
import {
  getReservationRoomInterval,
  isRoomReservedDuring,
} from "@/services/firestore/reservations";
import { sortChambres } from "@/services/firestore/chambres";

export interface RoomRackOverviewProps {
  chambres: Chambre[];
  reservations: Reservation[];
  clients: Client[];
  factures?: Facture[];
  maintenance?: ChambreMaintenance[];
  onSelectReservation: (r: Reservation) => void;
  onNewReservationForRoom?: (chambreId: string, date: Date) => void;
  isDircom?: boolean;
}

// Charte graphique officielle du projet ResHPro (unifiée avec le calendrier)
const COLOR_LIBRE = "#FFFFFF";
const COLOR_RESERVEE = "#66BB6A"; // Vert officiel
const COLOR_OCCUPEE = "#EF5350"; // Rouge officiel
const COLOR_EN_ATTENTE = "#F59E0B"; // Ambre / Jaune officiel
const COLOR_MAINTENANCE = "#9E9E9E"; // Gris officiel

export function RoomRackOverview({
  chambres,
  reservations,
  clients,
  factures = [],
  maintenance = [],
  onSelectReservation,
  onNewReservationForRoom,
  isDircom,
}: RoomRackOverviewProps) {
  const [periodMode, setPeriodMode] = useState<"month" | "week">("month");
  const [dateRef, setDateRef] = useState<Date>(startOfMonth(new Date()));
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);

  const today = useMemo(() => new Date(), []);
  const todayYMD = useMemo(() => toHotelYMD(today), [today]);

  const sortedRooms = useMemo(() => sortChambres(chambres || []), [chambres]);

  // Intervalle de dates selon le mode Mois ou Semaine
  const days = useMemo(() => {
    if (periodMode === "month") {
      const start = startOfMonth(dateRef);
      const end = endOfMonth(dateRef);
      return eachDayOfInterval({ start, end });
    }
    const start = startOfWeek(dateRef, { weekStartsOn: 1 });
    const end = endOfWeek(dateRef, { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [periodMode, dateRef]);

  // Pré-indexation O(N) des réservations, maintenances, clients et factures (M15)
  const reservationsByRoom = useMemo(() => {
    const sorted = [...reservations]
      .filter((r) => r.statut !== "annulee" && r.statut !== "no_show")
      .sort((a, b) => toHotelYMD(a.dateDebut).localeCompare(toHotelYMD(b.dateDebut)));
    const map = new Map<string, Reservation[]>();
    for (const r of sorted) {
      const roomIds = new Set(getReservationStays(r).map((s) => s.chambreId).filter(Boolean));
      roomIds.forEach((rid) => {
        const bucket = map.get(rid);
        if (bucket) bucket.push(r);
        else map.set(rid, [r]);
      });
    }
    return map;
  }, [reservations]);

  const maintenancesByRoom = useMemo(() => {
    const map = new Map<string, ChambreMaintenance[]>();
    for (const m of maintenance || []) {
      const bucket = map.get(m.chambreId);
      if (bucket) bucket.push(m);
      else map.set(m.chambreId, [m]);
    }
    return map;
  }, [maintenance]);

  const clientsById = useMemo(() => {
    const map = new Map<string, Client>();
    (clients || []).forEach((c) => map.set(c.id, c));
    return map;
  }, [clients]);

  const facturesIndex = useMemo(() => {
    const byReservationId = new Map<string, Facture>();
    const byId = new Map<string, Facture>();
    for (const f of factures || []) {
      byId.set(f.id, f);
      if (f.reservationId && !byReservationId.has(f.reservationId)) {
        byReservationId.set(f.reservationId, f);
      }
    }
    return { byReservationId, byId };
  }, [factures]);

  // Gestion du plein écran (Fullscreen API + mode overlay plein écran)
  const toggleFullScreen = useCallback(() => {
    if (!isFullScreen) {
      setIsFullScreen(true);
      try {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {});
        }
      } catch (e) {}
    } else {
      setIsFullScreen(false);
      try {
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
      } catch (e) {}
    }
  }, [isFullScreen]);

  // Écoute de la touche Échap et changement de mode plein écran
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isFullScreen) {
        setIsFullScreen(false);
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
      }
    };
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement && isFullScreen) {
        setIsFullScreen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, [isFullScreen]);

  // Déterminer la maintenance pour une chambre et une date (unifié via shared/api isRoomInMaintenanceDuring — E26)
  const isRoomInMaintenance = useCallback(
    (room: Chambre, cellDate: Date) => {
      const cellYMD = toHotelYMD(cellDate);
      return isRoomInMaintenanceDuring(
        room,
        maintenancesByRoom.get(room.id) || [],
        cellYMD,
        addDaysToYMD(cellYMD, 1)
      );
    },
    [maintenancesByRoom]
  );

  // Recherche de la réservation d'une chambre pour une date (lookup pré-indexé)
  const getCellReservation = useCallback(
    (roomId: string, cellDate: Date) => {
      const cellNextDay = addDays(cellDate, 1);
      const roomRes = reservationsByRoom.get(roomId) || [];
      return roomRes.find((r) => isRoomReservedDuring(r, roomId, cellDate, cellNextDay));
    },
    [reservationsByRoom]
  );

  // Calcul exact du statut et couleur de cellule selon la charte ResHPro
  const getCellStatusInfo = useCallback(
    (room: Chambre, cellDate: Date) => {
      if (isRoomInMaintenance(room, cellDate)) {
        return {
          status: "maintenance" as const,
          label: "Hors service",
          color: COLOR_MAINTENANCE,
          textColor: "#ffffff",
          reservation: undefined,
        };
      }

      const r = getCellReservation(room.id, cellDate);
      if (!r) {
        return {
          status: "libre" as const,
          label: "Disponible",
          color: COLOR_LIBRE,
          textColor: "#334155",
          reservation: undefined,
        };
      }

      const cellYMD = toHotelYMD(cellDate);
      const { stayStartYMD, stayEndYMD, stay } = getReservationRoomInterval(r, room.id, cellDate);
      const isStart = cellYMD === stayStartYMD;
      const isEnd = addDaysToYMD(cellYMD, 1) === stayEndYMD;
      const nowInStay = todayYMD >= stayStartYMD && todayYMD < stayEndYMD;
      const hasAcompte = Number((r as any).accompte || 0) > 0;

      let status: "en_attente" | "occupee" | "reservee" = "reservee";
      let label = "Réservée";
      let color = COLOR_RESERVEE;

      if ((r.statut === "en_attente" || stay?.statut === "en_attente") && !hasAcompte) {
        status = "en_attente";
        label = "Devis / En attente";
        color = COLOR_EN_ATTENTE;
      } else if (r.statut === "arrivee" && nowInStay) {
        status = "occupee";
        label = "Occupée (En séjour)";
        color = COLOR_OCCUPEE;
      }

      const client = r.clientId ? clientsById.get(r.clientId) : undefined;
      const clientNom = client?.nom || r.clientId || "Client";
      const nights = diffNightsYMD(stayStartYMD, stayEndYMD);

      let facture = facturesIndex.byReservationId.get(r.id);
      if (!facture && r.stays) {
        for (const s of r.stays) {
          if (s.invoiceId && facturesIndex.byId.has(s.invoiceId)) {
            facture = facturesIndex.byId.get(s.invoiceId);
            break;
          }
        }
      }
      const isPaid = facture?.statut === "payee";

      return {
        status,
        label,
        color,
        textColor: "#ffffff",
        reservation: r,
        stay,
        clientNom,
        stayStartYMD,
        stayEndYMD,
        nights,
        isStart,
        isEnd,
        isPaid,
        hasAcompte,
        acompte: Number((r as any).accompte || 0),
        pax: r.nbPersonnes || room.capacite,
      };
    },
    [isRoomInMaintenance, getCellReservation, todayYMD, clients, factures]
  );

  // Taux d'occupation global sur la période
  const occupancyStats = useMemo(() => {
    const totalNights = sortedRooms.length * days.length;
    let occupiedNights = 0;
    let arrivalsToday = 0;
    let departuresToday = 0;

    sortedRooms.forEach((ch) => {
      days.forEach((d) => {
        const info = getCellStatusInfo(ch, d);
        if (info.status === "reservee" || info.status === "occupee" || info.status === "en_attente") {
          occupiedNights++;
        }
        if (isSameDay(d, today) && info.reservation) {
          if (info.stayStartYMD === todayYMD) arrivalsToday++;
          if (info.stayEndYMD === todayYMD) departuresToday++;
        }
      });
    });

    const rate = totalNights > 0 ? Math.round((occupiedNights / totalNights) * 100) : 0;
    return { totalNights, occupiedNights, rate, arrivalsToday, departuresToday };
  }, [sortedRooms, days, getCellStatusInfo, today, todayYMD]);

  // Titre dynamique de la période
  const periodLabel = useMemo(() => {
    if (periodMode === "month") {
      return format(dateRef, "MMMM yyyy", { locale: fr }).toUpperCase();
    }
    const start = startOfWeek(dateRef, { weekStartsOn: 1 });
    const end = endOfWeek(dateRef, { weekStartsOn: 1 });
    return `Semaine du ${format(start, "d MMM", { locale: fr })} au ${format(end, "d MMM yyyy", { locale: fr })}`;
  }, [periodMode, dateRef]);

  return (
    <Box
      sx={{
        width: "100%",
        height: isFullScreen ? "100vh" : { xs: "auto", md: "calc(100vh - 235px)" },
        minHeight: isFullScreen ? "100vh" : 480,
        bgcolor: "#ffffff",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden", // STRICTEMENT AUCUN SCROLL
        p: isFullScreen ? 1.5 : 1,
        borderRadius: isFullScreen ? 0 : 2,
        boxShadow: isFullScreen ? "none" : "0 1px 3px rgba(0,0,0,0.05)",
        border: isFullScreen ? "none" : "1px solid",
        borderColor: "divider",
        position: isFullScreen ? "fixed" : "relative",
        inset: isFullScreen ? 0 : "auto",
        zIndex: isFullScreen ? 9999 : "auto",
      }}
    >
      {/* 1. BARRE SUPÉRIEURE : COMMANDES, LÉGENDE CHARTE & PLEIN ÉCRAN */}
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        sx={{
          pb: 1,
          mb: 0.5,
          borderBottom: "1px solid",
          borderColor: "divider",
          flexShrink: 0,
          flexWrap: "wrap",
          rowGap: 0.8,
        }}
      >
        {/* Navigation période & bascule Mois/Semaine */}
        <Stack direction="row" spacing={1} alignItems="center">
          <Stack direction="row" spacing={0.5} sx={{ bgcolor: "#f1f5f9", p: 0.3, borderRadius: 2 }}>
            <Button
              size="small"
              variant={periodMode === "month" ? "contained" : "text"}
              onClick={() => setPeriodMode("month")}
              startIcon={<CalendarMonthIcon sx={{ fontSize: "15px !important" }} />}
              sx={{
                fontSize: "0.75rem",
                fontWeight: 800,
                py: 0.3,
                px: 1.2,
                borderRadius: 1.5,
                textTransform: "none",
                bgcolor: periodMode === "month" ? "primary.main" : "transparent",
                color: periodMode === "month" ? "#ffffff" : "#475569",
              }}
            >
              Mois
            </Button>
            <Button
              size="small"
              variant={periodMode === "week" ? "contained" : "text"}
              onClick={() => setPeriodMode("week")}
              startIcon={<ViewWeekIcon sx={{ fontSize: "15px !important" }} />}
              sx={{
                fontSize: "0.75rem",
                fontWeight: 800,
                py: 0.3,
                px: 1.2,
                borderRadius: 1.5,
                textTransform: "none",
                bgcolor: periodMode === "week" ? "primary.main" : "transparent",
                color: periodMode === "week" ? "#ffffff" : "#475569",
              }}
            >
              Semaine
            </Button>
          </Stack>

          <IconButton
            size="small"
            onClick={() => setDateRef((d) => (periodMode === "month" ? addMonths(d, -1) : addWeeks(d, -1)))}
            sx={{ bgcolor: "#f8fafc", border: "1px solid #e2e8f0", width: 28, height: 28 }}
          >
            <ChevronLeftIcon fontSize="small" />
          </IconButton>

          <Button
            size="small"
            variant="outlined"
            startIcon={<TodayIcon sx={{ fontSize: "14px !important" }} />}
            onClick={() => setDateRef(new Date())}
            sx={{
              fontSize: "0.72rem",
              fontWeight: 700,
              py: 0.2,
              px: 1,
              borderRadius: 1.5,
              textTransform: "none",
              height: 28,
            }}
          >
            Aujourd'hui
          </Button>

          <IconButton
            size="small"
            onClick={() => setDateRef((d) => (periodMode === "month" ? addMonths(d, 1) : addWeeks(d, 1)))}
            sx={{ bgcolor: "#f8fafc", border: "1px solid #e2e8f0", width: 28, height: 28 }}
          >
            <ChevronRightIcon fontSize="small" />
          </IconButton>

          <Typography variant="body2" fontWeight={800} sx={{ color: "#0f172a", fontSize: "0.9rem", pl: 0.5 }}>
            {periodLabel}
          </Typography>
        </Stack>

        {/* Taux d'occupation, Légende unifiée et Bouton Plein Écran */}
        <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
          <Chip
            size="small"
            label={`Occupation ${occupancyStats.rate}% (${occupancyStats.occupiedNights}/${occupancyStats.totalNights} nuits)`}
            sx={{
              height: 24,
              fontSize: "0.72rem",
              fontWeight: 800,
              bgcolor: occupancyStats.rate > 60 ? "#dcfce7" : "#e0e7ff",
              color: occupancyStats.rate > 60 ? "#15803d" : "#3730a3",
            }}
          />

          {/* LÉGENDE RESPECTANT STRICTEMENT LA CHARTE OFFICIELLE */}
          <Stack direction="row" spacing={1} alignItems="center">
            <Stack direction="row" spacing={0.4} alignItems="center">
              <Box sx={{ width: 9, height: 9, bgcolor: COLOR_LIBRE, border: "1px solid #cbd5e1", borderRadius: "2px" }} />
              <Typography variant="caption" sx={{ fontSize: "0.68rem", fontWeight: 600, color: "#64748b" }}>
                Libre
              </Typography>
            </Stack>
            <Stack direction="row" spacing={0.4} alignItems="center">
              <Box sx={{ width: 9, height: 9, bgcolor: COLOR_EN_ATTENTE, borderRadius: "2px" }} />
              <Typography variant="caption" sx={{ fontSize: "0.68rem", fontWeight: 600, color: "#64748b" }}>
                Devis
              </Typography>
            </Stack>
            <Stack direction="row" spacing={0.4} alignItems="center">
              <Box sx={{ width: 9, height: 9, bgcolor: COLOR_RESERVEE, borderRadius: "2px" }} />
              <Typography variant="caption" sx={{ fontSize: "0.68rem", fontWeight: 600, color: "#64748b" }}>
                Réservée
              </Typography>
            </Stack>
            <Stack direction="row" spacing={0.4} alignItems="center">
              <Box sx={{ width: 9, height: 9, bgcolor: COLOR_OCCUPEE, borderRadius: "2px" }} />
              <Typography variant="caption" sx={{ fontSize: "0.68rem", fontWeight: 600, color: "#64748b" }}>
                Occupée
              </Typography>
            </Stack>
            <Stack direction="row" spacing={0.4} alignItems="center">
              <Box sx={{ width: 9, height: 9, bgcolor: COLOR_MAINTENANCE, borderRadius: "2px" }} />
              <Typography variant="caption" sx={{ fontSize: "0.68rem", fontWeight: 600, color: "#64748b" }}>
                Hors service
              </Typography>
            </Stack>
          </Stack>

          {/* BOUTON PLEIN ÉCRAN */}
          <Button
            size="small"
            variant={isFullScreen ? "contained" : "outlined"}
            color={isFullScreen ? "secondary" : "primary"}
            startIcon={isFullScreen ? <FullscreenExitIcon fontSize="small" /> : <FullscreenIcon fontSize="small" />}
            onClick={toggleFullScreen}
            sx={{
              fontWeight: 800,
              fontSize: "0.75rem",
              py: 0.3,
              px: 1.2,
              borderRadius: 1.5,
              textTransform: "none",
              height: 28,
            }}
          >
            {isFullScreen ? "Quitter plein écran (Échap)" : "Plein écran (Sans scroll)"}
          </Button>

          {onNewReservationForRoom && (
            <Button
              size="small"
              variant="contained"
              startIcon={<AddCircleOutlineIcon fontSize="small" />}
              onClick={() => onNewReservationForRoom(sortedRooms[0]?.id || "", dateRef)}
              sx={{
                fontWeight: 800,
                fontSize: "0.75rem",
                py: 0.3,
                px: 1.2,
                borderRadius: 1.5,
                textTransform: "none",
                height: 28,
              }}
            >
              + Réserver
            </Button>
          )}
        </Stack>
      </Stack>

      {/* 2. GRILLE PANORAMIQUE SYNTHÉTIQUE (SANS SCROLL - 1fr PAR LIGNE ET COLONNE) */}
      <Box
        sx={{
          flexGrow: 1,
          width: "100%",
          display: "grid",
          gridTemplateColumns: {
            xs: `70px repeat(${days.length}, minmax(0, 1fr))`,
            sm: `85px repeat(${days.length}, minmax(0, 1fr))`,
            md: `110px repeat(${days.length}, minmax(0, 1fr))`,
          },
          gridTemplateRows: `24px repeat(${sortedRooms.length}, minmax(0, 1fr))`,
          gap: "1px",
          bgcolor: "#e2e8f0",
          border: "1px solid #cbd5e1",
          borderRadius: 1.5,
          overflow: "hidden", // ZÉRO SCROLL : toutes les chambres et jours s'ajustent
        }}
      >
        {/* En-tête Coin supérieur gauche */}
        <Box
          sx={{
            bgcolor: "#f8fafc",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            px: 0.5,
            borderRight: "1px solid #cbd5e1",
          }}
        >
          <Typography
            variant="caption"
            fontWeight={800}
            color="text.secondary"
            sx={{ fontSize: "0.65rem", textTransform: "uppercase", letterSpacing: "0.5px" }}
          >
            Chambres
          </Typography>
        </Box>

        {/* En-têtes de dates (Mois ou Semaine) */}
        {days.map((d) => {
          const isCurrentDay = isSameDay(d, today);
          const dayNum = format(d, "d");
          const dayName = format(d, periodMode === "week" ? "EEE d" : "EEEEE", { locale: fr });
          const isWeekend = d.getDay() === 0 || d.getDay() === 6;

          return (
            <Box
              key={d.toISOString()}
              sx={{
                bgcolor: isCurrentDay ? "#eef2ff" : isWeekend ? "#f8fafc" : "#ffffff",
                display: "flex",
                flexDirection: periodMode === "week" ? "row" : "column",
                alignItems: "center",
                justifyContent: "center",
                gap: periodMode === "week" ? 0.5 : 0,
                borderBottom: isCurrentDay ? "2px solid #6366f1" : "none",
                userSelect: "none",
                py: 0.1,
              }}
              title={format(d, "EEEE d MMMM yyyy", { locale: fr })}
            >
              <Typography
                variant="caption"
                sx={{
                  fontSize: periodMode === "week" ? "0.72rem" : "0.55rem",
                  fontWeight: isCurrentDay ? 800 : 600,
                  color: isCurrentDay ? "#4f46e5" : isWeekend ? "#64748b" : "#94a3b8",
                  lineHeight: 1,
                  textTransform: "uppercase",
                }}
              >
                {dayName}
              </Typography>
              {periodMode === "month" && (
                <Typography
                  variant="caption"
                  sx={{
                    fontSize: "0.68rem",
                    fontWeight: isCurrentDay ? 800 : 700,
                    color: isCurrentDay ? "#4f46e5" : "#0f172a",
                    lineHeight: 1.1,
                  }}
                >
                  {dayNum}
                </Typography>
              )}
            </Box>
          );
        })}

        {/* Lignes pour chaque chambre (étirées de manière égale avec 1fr) */}
        {sortedRooms.map((c) => (
          <Fragment key={c.id}>
            {/* Colonne de gauche : Réf Chambre */}
            <Box
              sx={{
                bgcolor: "#ffffff",
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                px: { xs: 0.5, md: 1 },
                borderRight: "1px solid #cbd5e1",
                overflow: "hidden",
              }}
            >
              <Stack direction="row" spacing={0.5} alignItems="center">
                <Typography
                  variant="body2"
                  fontWeight={800}
                  noWrap
                  sx={{
                    fontSize: isFullScreen ? "0.82rem" : "0.74rem",
                    color: "#0f172a",
                    lineHeight: 1.1,
                  }}
                >
                  {c.numero}
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontSize: "0.62rem", display: { xs: "none", sm: "inline" } }}
                >
                  👤{c.capacite}
                </Typography>
              </Stack>
              <Typography
                variant="caption"
                color="text.secondary"
                noWrap
                sx={{
                  fontSize: "0.6rem",
                  lineHeight: 1,
                  display: { xs: "none", md: "block" },
                  textOverflow: "ellipsis",
                }}
              >
                {c.categorie}
              </Typography>
            </Box>

            {/* Cellules des jours pour cette chambre */}
            {days.map((d) => {
              const info = getCellStatusInfo(c, d);
              const isCurrentDay = isSameDay(d, today);
              const isCellFree = info.status === "libre";
              const hasRes = !!info.reservation;

              // Tooltip détaillé et explicatif au survol
              const tooltipContent = (
                <Box sx={{ p: 0.5, maxWidth: 220 }}>
                  <Typography variant="body2" fontWeight={800} sx={{ color: "#ffffff", mb: 0.3 }}>
                    Chambre {c.numero} — {c.categorie}
                  </Typography>
                  <Typography variant="caption" sx={{ display: "block", color: "#cbd5e1", mb: 0.5 }}>
                    {format(d, "EEEE d MMMM yyyy", { locale: fr })}
                  </Typography>

                  <Chip
                    size="small"
                    label={info.label}
                    sx={{
                      height: 18,
                      fontSize: "0.65rem",
                      fontWeight: 800,
                      bgcolor: info.color,
                      color: "#ffffff",
                      mb: 0.6,
                    }}
                  />

                  {hasRes && (
                    <>
                      <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mb: 0.3 }}>
                        <PersonIcon sx={{ fontSize: 13, color: "#93c5fd" }} />
                        <Typography variant="caption" fontWeight={700} sx={{ color: "#ffffff" }}>
                          {info.clientNom}
                        </Typography>
                      </Stack>
                      <Typography variant="caption" sx={{ display: "block", color: "#e2e8f0" }}>
                        📅 {formatHotelDateShort(info.stayStartYMD!)} → {formatHotelDateShort(info.stayEndYMD!)} (
                        {info.nights} n.)
                      </Typography>
                      <Typography variant="caption" sx={{ display: "block", color: "#e2e8f0" }}>
                        👥 {info.pax} pers.
                      </Typography>
                      {info.isPaid ? (
                        <Typography variant="caption" sx={{ color: "#86efac", fontWeight: 700 }}>
                          ✓ Facture payée
                        </Typography>
                      ) : info.hasAcompte ? (
                        <Typography variant="caption" sx={{ color: "#fde047", fontWeight: 700 }}>
                          Acompte versé ({(info.acompte || 0).toLocaleString("fr-MG")} Ar)
                        </Typography>
                      ) : (
                        <Typography variant="caption" sx={{ color: "#fca5a5" }}>
                          Solde à régler
                        </Typography>
                      )}
                      <Typography
                        variant="caption"
                        sx={{ display: "block", color: "#93c5fd", mt: 0.5, fontStyle: "italic" }}
                      >
                        Cliquez pour ouvrir le dossier
                      </Typography>
                    </>
                  )}

                  {isCellFree && (
                    <>
                      <Typography variant="caption" sx={{ display: "block", color: "#86efac" }}>
                        {(c.tarif_base || 0).toLocaleString("fr-MG")} Ar / nuit
                      </Typography>
                      <Typography
                        variant="caption"
                        sx={{ display: "block", color: "#93c5fd", mt: 0.5, fontStyle: "italic" }}
                      >
                        Cliquez pour réserver cette chambre
                      </Typography>
                    </>
                  )}
                </Box>
              );

              return (
                <Tooltip
                  key={d.toISOString()}
                  title={tooltipContent}
                  arrow
                  placement="top"
                  enterDelay={150}
                  leaveDelay={0}
                >
                  <Box
                    onClick={() => {
                      if (info.reservation) {
                        onSelectReservation(info.reservation);
                      } else if (isCellFree && onNewReservationForRoom) {
                        onNewReservationForRoom(c.id, d);
                      }
                    }}
                    sx={{
                      bgcolor: isCellFree ? (isCurrentDay ? "#f0f4ff" : "#ffffff") : info.color,
                      border: isCellFree ? "1px solid rgba(226, 232, 240, 0.6)" : "none",
                      // Continuité fluide des barres de réservation multi-nuits
                      borderTopLeftRadius: info.isStart ? "4px" : 0,
                      borderBottomLeftRadius: info.isStart ? "4px" : 0,
                      borderTopRightRadius: info.isEnd ? "4px" : 0,
                      borderBottomRightRadius: info.isEnd ? "4px" : 0,
                      m: hasRes ? "1px 0" : "1px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      overflow: "hidden",
                      cursor: hasRes || isCellFree ? "pointer" : "default",
                      transition: "opacity 0.15s ease",
                      position: "relative",
                      "&:hover": {
                        opacity: 0.85,
                        outline: "2px solid #2563eb",
                        zIndex: 2,
                      },
                    }}
                  >
                    {/* En mode semaine, on affiche directement le nom du client dans la barre */}
                    {periodMode === "week" && hasRes && info.isStart && (
                      <Typography
                        variant="caption"
                        noWrap
                        sx={{
                          color: "#ffffff",
                          fontWeight: 800,
                          fontSize: "0.68rem",
                          px: 0.4,
                          textShadow: "0 1px 2px rgba(0,0,0,0.3)",
                        }}
                      >
                        {info.clientNom}
                      </Typography>
                    )}

                    {/* Point subtil si début de séjour en mode mensuel */}
                    {periodMode === "month" && hasRes && info.isStart && (
                      <Box
                        sx={{
                          width: 4,
                          height: 4,
                          borderRadius: "50%",
                          bgcolor: "#ffffff",
                          opacity: 0.8,
                        }}
                      />
                    )}
                  </Box>
                </Tooltip>
              );
            })}
          </Fragment>
        ))}
      </Box>
    </Box>
  );
}
