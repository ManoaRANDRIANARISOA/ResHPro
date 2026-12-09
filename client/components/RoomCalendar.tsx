import { Box, Typography } from "@mui/material";
import { addDays, addHours, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isWithinInterval, setHours, startOfDay, startOfMonth, startOfWeek } from "date-fns";
import { fr } from "date-fns/locale";
import { Fragment, useMemo } from "react";
import { getReservationStays, isRoomInMaintenanceDuring, type Reservation, type Chambre, type ChambreMaintenance } from "@shared/api";
import { toHotelYMD, addDaysToYMD } from "@shared/hotelDates";
import { sortChambres } from "@/services/firestore/chambres";
import {
  getReservationRoomInterval,
  isRoomReservedAtHour,
  isRoomReservedDuring,
  reservationHasRoom,
} from "@/services/firestore/reservations";

type View = "month" | "week" | "day";

function reservationColor(r: Reservation, cellDate: Date, roomId?: string) {
  const todayYMD = toHotelYMD(new Date());
  const { stayStartYMD, stayEndYMD, stay: matchedStay } = getReservationRoomInterval(r, roomId, cellDate);
  const nowInStay = todayYMD >= stayStartYMD && todayYMD < stayEndYMD;

  // Brouillon / En attente / Devis : Jaune / Ambre (seulement si aucun acompte n'est versé)
  const hasAcompte = Number((r as any).accompte || 0) > 0;
  if (r.statut === "en_attente" && !hasAcompte) return "#F59E0B";
  if (matchedStay?.statut === "en_attente" && !hasAcompte) return "#F59E0B";

  if (r.statut === "arrivee" && nowInStay) return "#EF5350"; // occupée - rouge (en cours)
  return "#66BB6A"; // réservée / confirmée - vert
}

function roomStatusColor(statut: string) {
  if (statut === "maintenance") return "#9E9E9E"; // hors service - gris
  return "#FFFFFF"; // libre si pas de resa - blanc
}

function getCellHighlightSx(isHighlighted: boolean) {
  if (!isHighlighted) return {};
  return {
    outline: "2.5px solid #2563eb",
    outlineOffset: "-1px",
    position: "relative" as const,
    zIndex: 3,
    animation: "pulseStayCell 1.8s ease-in-out infinite",
  };
}

function intervalFor(view: View, base: Date) {
  if (view === "month") {
    const start = startOfMonth(base);
    const end = endOfMonth(base);
    return { start, end };
  }
  if (view === "week") {
    const start = startOfWeek(base, { weekStartsOn: 1 });
    const end = endOfWeek(base, { weekStartsOn: 1 });
    return { start, end };
  }
  const start = startOfDay(base);
  const end = addHours(start, 24);
  return { start, end };
}

interface RoomCalendarProps {
  view: View;
  dateRef: Date;
  statusFilter: "all" | "libre" | "reservee" | "occupee" | "maintenance";
  reservations: Reservation[];
  compact?: boolean;
  onCellClick?: (chambreId: string, date: Date, r?: Reservation) => void;
  onSelectReservation?: (r: Reservation) => void;
  chambres?: Chambre[];
  maintenance?: ChambreMaintenance[];
  highlightedReservationId?: string | null;
  checkInHour?: string;
  checkOutHour?: string;
}

export function RoomCalendar({ 
  view, 
  dateRef, 
  statusFilter, 
  reservations,
  compact = false,
  onCellClick,
  onSelectReservation,
  chambres,
  maintenance,
  highlightedReservationId,
  checkInHour = "14:00",
  checkOutHour = "11:00",
}: RoomCalendarProps) {
  const range = intervalFor(view, dateRef);

  const roomsData = useMemo(() => sortChambres(chambres ?? []), [chambres]);
  const roomsById = useMemo(() => {
    const map = new Map<string, Chambre>();
    roomsData.forEach((c) => map.set(c.id, c));
    return map;
  }, [roomsData]);

  // Pré-indexation O(N) des réservations et maintenances par chambreId (M15)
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

  function hasMaintenance(roomId: string, rangeStart: Date, rangeEnd: Date) {
    const room = roomsById.get(roomId);
    const rangeStartYMD = toHotelYMD(rangeStart);
    const rangeEndYMD = toHotelYMD(rangeEnd);
    return isRoomInMaintenanceDuring(room, maintenancesByRoom.get(roomId) || [], rangeStartYMD, rangeEndYMD);
  }

  function roomDerivedStatus(roomId: string) {
    if (hasMaintenance(roomId, range.start, range.end)) return "maintenance" as const;
    const roomReservations = reservationsByRoom.get(roomId) || [];
    const hasOverlap = roomReservations.some(r => isRoomReservedDuring(r, roomId, range.start, range.end));
    if (hasOverlap) {
      const todayYMD = toHotelYMD(new Date());
      const inStayNow = roomReservations.some(r => {
        if (r.statut !== 'arrivee') return false;
        if (!reservationHasRoom(r, roomId)) return false;
        const { stayStartYMD, stayEndYMD } = getReservationRoomInterval(r, roomId);
        return todayYMD >= stayStartYMD && todayYMD < stayEndYMD;
      });
      return inStayNow ? 'occupee' : 'reservee';
    }
    return "libre" as const;
  }

  const rooms = roomsData.filter(c => 
    statusFilter === 'all' ? true : roomDerivedStatus(c.id) === statusFilter
  );

  function hasReservation(cId: string, dStart: Date, dEnd: Date) {
    const inMaint = hasMaintenance(cId, dStart, dEnd);
    if (inMaint) return { type: "maintenance" } as any;
    const roomReservations = reservationsByRoom.get(cId) || [];
    return roomReservations.find(rr => isRoomReservedDuring(rr, cId, dStart, dEnd));
  }

  if (view === 'month') {
    const start = startOfMonth(dateRef);
    const end = endOfMonth(dateRef);
    const days = eachDayOfInterval({ start, end });
    
    return (
      <Box 
        sx={{ 
          overflow: 'auto',
          maxHeight: compact ? undefined : { xs: '65vh', md: 'calc(100vh - 280px)' },
          minHeight: compact ? undefined : 380,
          border: compact ? 'none' : '1px solid',
          borderColor: 'divider',
          borderRadius: 1.5,
          bgcolor: 'background.paper',
          position: 'relative',
          '&::-webkit-scrollbar': { width: 8, height: 8 },
          '&::-webkit-scrollbar-track': { bgcolor: '#f8fafc' },
          '&::-webkit-scrollbar-thumb': { bgcolor: '#cbd5e1', borderRadius: 4 },
          '&::-webkit-scrollbar-thumb:hover': { bgcolor: '#94a3b8' },
        }}
      >
        <Box sx={{ 
          display: 'grid', 
          gridTemplateColumns: `${compact ? '50px' : '75px'} repeat(${days.length}, minmax(${compact ? '24px' : '34px'}, 1fr))`, 
          gap: compact ? 0.3 : 0.5, 
          alignItems: 'center', 
          minWidth: 'max-content',
          p: 0.5,
        }}>
          {/* Coin supérieur gauche fixe (Sticky Top + Left) */}
          <Box 
            sx={{ 
              position: 'sticky', 
              top: 0, 
              left: 0, 
              bgcolor: 'background.paper', 
              zIndex: 20,
              p: 0.5,
              borderBottom: '2px solid',
              borderColor: 'divider',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: compact ? 26 : 38,
              boxShadow: '2px 2px 4px -2px rgba(0,0,0,0.06)',
            }}
          >
            <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              {compact ? 'Ch.' : 'Chambres'}
            </Typography>
          </Box>

          {/* En-têtes de dates fixes (Sticky Top) */}
          {days.map((d) => {
            const isToday = toHotelYMD(d) === toHotelYMD(new Date());
            const dayOfWeek = d.getDay();
            const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
            const dayLetter = format(d, 'EEEEE', { locale: fr }).toUpperCase();
            const dayNum = format(d, 'd');

            return (
              <Box 
                key={d.toISOString()} 
                title={format(d, 'EEEE d MMMM yyyy', { locale: fr })}
                sx={{ 
                  position: 'sticky',
                  top: 0,
                  zIndex: 10,
                  bgcolor: isToday ? 'primary.50' : 'background.paper',
                  textAlign: 'center', 
                  py: compact ? 0.3 : 0.5,
                  px: 0.2,
                  borderBottom: '2px solid',
                  borderColor: isToday ? 'primary.main' : 'divider',
                  borderRadius: isToday ? '6px 6px 0 0' : undefined,
                  boxShadow: '0 2px 4px -2px rgba(0,0,0,0.06)',
                  userSelect: 'none',
                }}
              >
                {!compact && (
                  <Typography 
                    variant="caption" 
                    sx={{ 
                      display: 'block', 
                      fontSize: '0.58rem', 
                      fontWeight: isToday ? 800 : 600, 
                      color: isToday ? 'primary.main' : isWeekend ? 'text.secondary' : 'text.disabled',
                      lineHeight: 1,
                      mb: 0.2,
                    }}
                  >
                    {dayLetter}
                  </Typography>
                )}
                <Typography 
                  variant="body2" 
                  sx={{ 
                    fontSize: compact ? '0.65rem' : '0.75rem', 
                    fontWeight: isToday ? 800 : 700, 
                    color: isToday ? 'primary.main' : isWeekend ? 'text.secondary' : 'text.primary',
                    lineHeight: 1.1,
                  }}
                >
                  {dayNum}
                </Typography>
              </Box>
            );
          })}

          {/* Lignes par chambre avec colonne chambre fixe (Sticky Left) */}
          {rooms.map((c) => (
            <Fragment key={c.id}>
              <Box sx={{ 
                position: 'sticky', 
                left: 0, 
                bgcolor: 'background.paper', 
                zIndex: 8, 
                py: compact ? 0.3 : 0.6, 
                pr: 1, 
                pl: 0.5,
                borderTop: '1px solid', 
                borderColor: 'divider',
                boxShadow: '2px 0 4px -2px rgba(0,0,0,0.06)',
              }}>
                <Typography variant="body2" fontWeight={800} fontSize={compact ? '0.72rem' : '0.82rem'} noWrap>
                  {c.numero}
                </Typography>
                {!compact && (
                  <Typography variant="caption" color="text.secondary" fontSize="0.65rem" noWrap sx={{ display: 'block', maxWidth: 70 }}>
                    {c.categorie}
                  </Typography>
                )}
              </Box>
              {days.map((d, i) => {
                const r = hasReservation(c.id, d, addDays(d, 1));
                const isMaint = r && (r as any).type === 'maintenance';
                const reservationObj = (r && !isMaint) ? (r as Reservation) : undefined;
                const isHighlighted = !!reservationObj && reservationObj.id === highlightedReservationId;
                return (
                  <Box 
                    key={`${c.id}-${i}`} 
                    onClick={() => {
                      if (reservationObj && onSelectReservation) {
                        onSelectReservation(reservationObj);
                        return;
                      }
                      onCellClick?.(c.id, d, reservationObj);
                    }}
                    className={isHighlighted ? "pulse-stay-cell" : undefined}
                    sx={{ 
                      height: compact ? 20 : 32,
                      bgcolor: r ? (r as any).type === 'maintenance' ? '#9E9E9E' : reservationColor(r as Reservation, d, c.id) : '#FFFFFF',
                      border: '1px solid',
                      borderColor: isHighlighted ? '#2563eb' : 'divider',
                      borderRadius: '3px',
                      ...getCellHighlightSx(isHighlighted),
                      '&:hover': { opacity: 0.8, cursor: (onSelectReservation || onCellClick) ? 'pointer' : 'default' }
                    }} 
                  />
                );
              })}
            </Fragment>
          ))}
        </Box>
      </Box>
    );
  }

  if (view === 'week') {
    const start = startOfWeek(dateRef, { weekStartsOn: 1 });
    const days = Array.from({ length: 7 }).map((_, i) => addDays(start, i));
    
    return (
      <Box 
        sx={{ 
          overflow: 'auto',
          maxHeight: compact ? undefined : { xs: '65vh', md: 'calc(100vh - 280px)' },
          minHeight: compact ? undefined : 380,
          border: compact ? 'none' : '1px solid',
          borderColor: 'divider',
          borderRadius: 1.5,
          bgcolor: 'background.paper',
          position: 'relative',
          '&::-webkit-scrollbar': { width: 8, height: 8 },
          '&::-webkit-scrollbar-track': { bgcolor: '#f8fafc' },
          '&::-webkit-scrollbar-thumb': { bgcolor: '#cbd5e1', borderRadius: 4 },
          '&::-webkit-scrollbar-thumb:hover': { bgcolor: '#94a3b8' },
        }}
      >
        <Box sx={{ 
          display: 'grid', 
          gridTemplateColumns: `${compact ? '50px' : '75px'} repeat(7, minmax(${compact ? '60px' : '85px'}, 1fr))`, 
          gap: compact ? 0.3 : 0.5, 
          alignItems: 'center', 
          minWidth: 'max-content',
          p: 0.5,
        }}>
          {/* Coin supérieur gauche fixe */}
          <Box 
            sx={{ 
              position: 'sticky', 
              top: 0, 
              left: 0, 
              bgcolor: 'background.paper', 
              zIndex: 20,
              p: 0.5,
              borderBottom: '2px solid',
              borderColor: 'divider',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: compact ? 26 : 38,
              boxShadow: '2px 2px 4px -2px rgba(0,0,0,0.06)',
            }}
          >
            <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              {compact ? 'Ch.' : 'Chambres'}
            </Typography>
          </Box>

          {/* En-têtes de jours fixes */}
          {days.map((d) => {
            const isToday = toHotelYMD(d) === toHotelYMD(new Date());
            return (
              <Box 
                key={d.toISOString()} 
                title={format(d, 'EEEE d MMMM yyyy', { locale: fr })}
                sx={{ 
                  position: 'sticky',
                  top: 0,
                  zIndex: 10,
                  bgcolor: isToday ? 'primary.50' : 'background.paper',
                  textAlign: 'center', 
                  fontSize: compact ? '0.65rem' : '0.75rem', 
                  fontWeight: isToday ? 800 : 600, 
                  color: isToday ? 'primary.main' : 'text.primary', 
                  py: compact ? 0.3 : 0.6,
                  borderBottom: '2px solid',
                  borderColor: isToday ? 'primary.main' : 'divider',
                  borderRadius: isToday ? '6px 6px 0 0' : undefined,
                  boxShadow: '0 2px 4px -2px rgba(0,0,0,0.06)',
                }}
              >
                {format(d, 'EEE d', { locale: fr })}
              </Box>
            );
          })}

          {/* Lignes par chambre */}
          {rooms.map((c) => (
            <Fragment key={c.id}>
              <Box sx={{ 
                position: 'sticky', 
                left: 0, 
                bgcolor: 'background.paper', 
                zIndex: 8, 
                py: compact ? 0.3 : 0.6, 
                pr: 1, 
                pl: 0.5,
                borderTop: '1px solid', 
                borderColor: 'divider',
                boxShadow: '2px 0 4px -2px rgba(0,0,0,0.06)',
              }}>
                <Typography variant="body2" fontWeight={800} fontSize={compact ? '0.72rem' : '0.82rem'} noWrap>
                  {c.numero}
                </Typography>
                {!compact && (
                  <Typography variant="caption" color="text.secondary" fontSize="0.65rem" noWrap sx={{ display: 'block', maxWidth: 70 }}>
                    {c.categorie}
                  </Typography>
                )}
              </Box>
              {days.map((d, i) => {
                const r = hasReservation(c.id, d, addDays(d, 1));
                const isMaint = r && (r as any).type === 'maintenance';
                const reservationObj = (r && !isMaint) ? (r as Reservation) : undefined;
                const isHighlighted = !!reservationObj && reservationObj.id === highlightedReservationId;
                return (
                  <Box 
                    key={`${c.id}-${i}`} 
                    onClick={() => {
                      if (reservationObj && onSelectReservation) {
                        onSelectReservation(reservationObj);
                        return;
                      }
                      onCellClick?.(c.id, d, reservationObj);
                    }}
                    className={isHighlighted ? "pulse-stay-cell" : undefined}
                    sx={{ 
                      height: compact ? 26 : 32,
                      bgcolor: r ? (r as any).type === 'maintenance' ? '#9E9E9E' : reservationColor(r as Reservation, d, c.id) : '#FFFFFF',
                      border: '1px solid',
                      borderColor: isHighlighted ? '#2563eb' : 'divider',
                      borderRadius: '3px',
                      ...getCellHighlightSx(isHighlighted),
                      '&:hover': { opacity: 0.8, cursor: (onSelectReservation || onCellClick) ? 'pointer' : 'default' }
                    }} 
                  />
                );
              })}
            </Fragment>
          ))}
        </Box>
      </Box>
    );
  }

  // day view: 24 hours (E21)
  const start = startOfDay(dateRef);
  const dayYMD = toHotelYMD(dateRef);
  const nextDayYMD = addDaysToYMD(dayYMD, 1);
  const hours = Array.from({ length: 24 }).map((_, i) => setHours(start, i));
  
  return (
    <Box 
      sx={{ 
        overflow: 'auto',
        maxHeight: compact ? undefined : { xs: '65vh', md: 'calc(100vh - 280px)' },
        minHeight: compact ? undefined : 380,
        border: compact ? 'none' : '1px solid',
        borderColor: 'divider',
        borderRadius: 1.5,
        bgcolor: 'background.paper',
        position: 'relative',
        '&::-webkit-scrollbar': { width: 8, height: 8 },
        '&::-webkit-scrollbar-track': { bgcolor: '#f8fafc' },
        '&::-webkit-scrollbar-thumb': { bgcolor: '#cbd5e1', borderRadius: 4 },
        '&::-webkit-scrollbar-thumb:hover': { bgcolor: '#94a3b8' },
      }}
    >
      <Box sx={{ 
        display: 'grid', 
        gridTemplateColumns: `${compact ? '50px' : '75px'} repeat(24, minmax(${compact ? '30px' : '40px'}, 1fr))`, 
        gap: compact ? 0.3 : 0.5, 
        alignItems: 'center', 
        minWidth: 'max-content',
        p: 0.5,
      }}>
        {/* Coin supérieur gauche fixe */}
        <Box 
          sx={{ 
            position: 'sticky', 
            top: 0, 
            left: 0, 
            bgcolor: 'background.paper', 
            zIndex: 20,
            p: 0.5,
            borderBottom: '2px solid',
            borderColor: 'divider',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: compact ? 26 : 38,
            boxShadow: '2px 2px 4px -2px rgba(0,0,0,0.06)',
          }}
        >
          <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            {compact ? 'Ch.' : 'Chambres'}
          </Typography>
        </Box>

        {/* En-têtes d'heures fixes */}
        {hours.map((h, i) => (
          <Box 
            key={i} 
            sx={{ 
              position: 'sticky',
              top: 0,
              zIndex: 10,
              bgcolor: 'background.paper',
              textAlign: 'center', 
              fontSize: compact ? '0.6rem' : '0.7rem', 
              fontWeight: 600, 
              color: 'text.secondary', 
              py: compact ? 0.3 : 0.6,
              borderBottom: '2px solid',
              borderColor: 'divider',
              boxShadow: '0 2px 4px -2px rgba(0,0,0,0.06)',
            }}
          >
            {format(h, 'HH')}h
          </Box>
        ))}

        {/* Lignes par chambre */}
        {rooms.map((c) => (
          <Fragment key={c.id}>
            <Box sx={{ 
              position: 'sticky', 
              left: 0, 
              bgcolor: 'background.paper', 
              zIndex: 8, 
              py: compact ? 0.3 : 0.6, 
              pr: 1, 
              pl: 0.5,
              borderTop: '1px solid', 
              borderColor: 'divider',
              boxShadow: '2px 0 4px -2px rgba(0,0,0,0.06)',
            }}>
              <Typography variant="body2" fontWeight={800} fontSize={compact ? '0.72rem' : '0.82rem'} noWrap>
                {c.numero}
              </Typography>
              {!compact && (
                <Typography variant="caption" color="text.secondary" fontSize="0.65rem" noWrap sx={{ display: 'block', maxWidth: 70 }}>
                  {c.categorie}
                </Typography>
              )}
            </Box>
            {hours.map((h, i) => {
              const inMaint = isRoomInMaintenanceDuring(
                c,
                maintenancesByRoom.get(c.id) || [],
                dayYMD,
                nextDayYMD
              );
              const reservationObj = inMaint
                ? undefined
                : (reservationsByRoom.get(c.id) || []).find((rr) =>
                    isRoomReservedAtHour(rr, c.id, dayYMD, i, checkInHour, checkOutHour)
                  );
              const isHighlighted = !!reservationObj && reservationObj.id === highlightedReservationId;
              return (
                <Box 
                  key={`${c.id}-${i}`} 
                  onClick={() => {
                    if (reservationObj && onSelectReservation) {
                      onSelectReservation(reservationObj);
                      return;
                    }
                    onCellClick?.(c.id, h, reservationObj);
                  }}
                  sx={{ 
                    height: compact ? 24 : 32,
                    bgcolor: inMaint
                      ? '#9E9E9E'
                      : reservationObj
                        ? reservationColor(reservationObj, h, c.id)
                        : '#FFFFFF',
                    border: '1px solid',
                    borderColor: isHighlighted ? '#2563eb' : 'divider',
                    borderRadius: '3px',
                    ...getCellHighlightSx(isHighlighted),
                    '&:hover': { opacity: 0.8, cursor: (onSelectReservation || onCellClick) ? 'pointer' : 'default' }
                  }} 
                />
              );
            })}
          </Fragment>
        ))}
      </Box>
    </Box>
  );
}