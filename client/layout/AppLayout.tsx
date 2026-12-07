import { PropsWithChildren, useState, useMemo } from "react";
import {
  AppBar,
  Box,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Toolbar,
  Typography,
  Button,
  Menu,
  MenuItem,
  ListSubheader,
  ListItemIcon,
  Avatar,
  Chip,
  Stack,
  Tooltip,
  Paper,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from "@mui/material";
import LogoutIcon from "@mui/icons-material/Logout";
import DashboardIcon from "@mui/icons-material/Dashboard";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import PeopleIcon from "@mui/icons-material/People";
import LocalLaundryServiceIcon from "@mui/icons-material/LocalLaundryService";
import MonetizationOnIcon from "@mui/icons-material/MonetizationOn";
import TableRestaurantIcon from "@mui/icons-material/TableRestaurant";
import RestaurantMenuIcon from "@mui/icons-material/RestaurantMenu";
import EventIcon from "@mui/icons-material/Event";
import Inventory2Icon from "@mui/icons-material/Inventory2";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import GroupIcon from "@mui/icons-material/Group";
import SettingsIcon from "@mui/icons-material/Settings";
import BadgeIcon from "@mui/icons-material/Badge";
import AccountBalanceWalletIcon from "@mui/icons-material/AccountBalanceWallet";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import AssessmentIcon from "@mui/icons-material/Assessment";
import { Link, useLocation } from "react-router-dom";
import { useRBAC } from "@/hooks/useRBAC";
import { useAppDispatch } from "@/store";
import { useAuth } from "@/contexts/AuthContext";
import { useTenant } from "@/contexts/TenantContext";
import { useUsers } from "@/services/api";
import { SubscriptionBanner } from "@/components/SubscriptionBanner";

import MenuIcon from "@mui/icons-material/Menu";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import CloseIcon from "@mui/icons-material/Close";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import VerifiedUserIcon from "@mui/icons-material/VerifiedUser";
import FilterListIcon from "@mui/icons-material/FilterList";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import HandymanIcon from "@mui/icons-material/Handyman";
import HelpOutlineIcon from "@mui/icons-material/HelpOutline";
import HotelIcon from "@mui/icons-material/Hotel";

const drawerWidth = 224;

const ROLE_BADGES: Record<string, { label: string; bg: string; color: string }> = {
  admin: { label: "Admin", bg: "#e0e7ff", color: "#3730a3" },
  direction: { label: "Direction", bg: "#ede9fe", color: "#5b21b6" },
  dircom: { label: "Dir. Commerciale", bg: "#e0f2fe", color: "#0369a1" },
  reception: { label: "Réception", bg: "#dbeafe", color: "#1e40af" },
  resp_hebergement: { label: "Resp. Hébergement", bg: "#dbeafe", color: "#1e40af" },
  "responsable hebergement": { label: "Resp. Hébergement", bg: "#dbeafe", color: "#1e40af" },
  resp_resto: { label: "Resp. Restaurant", bg: "#fef3c7", color: "#92400e" },
  "responsable restaurant": { label: "Resp. Restaurant", bg: "#fef3c7", color: "#92400e" },
  chef_salle: { label: "Chef de Salle", bg: "#fef3c7", color: "#92400e" },
  serveur: { label: "Service", bg: "#f1f5f9", color: "#475569" },
  cuisine: { label: "Cuisine", bg: "#ffedd5", color: "#9a3412" },
  bar: { label: "Bar", bg: "#fae8ff", color: "#86198f" },
  comptoir: { label: "Comptoir", bg: "#e0f2fe", color: "#0369a1" },
  economat: { label: "Économat", bg: "#ecfdf5", color: "#065f46" },
  comptable: { label: "Comptable", bg: "#f0fdf4", color: "#166534" },
};

export function AppLayout({ children }: PropsWithChildren) {
  const { menu, role } = useRBAC();
  const location = useLocation();
  const dispatch = useAppDispatch();
  const { tenantId, publicConfig, logo } = useTenant();
  const { logout, user } = useAuth();
  const { data: usersList } = useUsers();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [releaseNotesOpen, setReleaseNotesOpen] = useState(false);

  // Nom d'affichage de l'utilisateur connecté
  const userName = useMemo(() => {
    if (!user) return "Invité";
    const matched = (usersList || []).find(
      (u) =>
        (user.email && (u.email?.toLowerCase() === user.email.toLowerCase() || u.login?.toLowerCase() === user.email.toLowerCase())) ||
        (user.uid && u.id === user.uid)
    );
    if (matched?.nom) return matched.nom;
    if (user.displayName) return user.displayName;
    if (user.email) {
      const prefix = user.email.split("@")[0];
      return prefix.charAt(0).toUpperCase() + prefix.slice(1).replace(/[._]/g, " ");
    }
    return "Utilisateur";
  }, [user, usersList]);

  const userInitial = userName.charAt(0).toUpperCase();
  const roleBadge = (role && ROLE_BADGES[role.toLowerCase()]) || {
    label: role ? (role.charAt(0).toUpperCase() + role.slice(1)) : "Staff",
    bg: "#f1f5f9",
    color: "#475569",
  };

  function iconFor(path: string) {
    if (path.startsWith("/hebergement/gestion"))
      return <CalendarMonthIcon fontSize="small" />;
    if (path.startsWith("/hebergement/clients"))
      return <PeopleIcon fontSize="small" />;
    if (path.startsWith("/hebergement/stock"))
      return <LocalLaundryServiceIcon fontSize="small" />;
    if (path.startsWith("/hebergement/tarifs"))
      return <MonetizationOnIcon fontSize="small" />;

    if (path.startsWith("/resto/plan"))
      return <TableRestaurantIcon fontSize="small" />;
    if (path.startsWith("/resto/menu"))
      return <RestaurantMenuIcon fontSize="small" />;
    if (path.startsWith("/resto/stock"))
      return <Inventory2Icon fontSize="small" />;
    if (path.startsWith("/resto/evenements"))
      return <EventIcon fontSize="small" />;

    if (path.startsWith("/financier/rapports"))
      return <AssessmentIcon fontSize="small" />;
    if (path.startsWith("/financier"))
      return <ReceiptLongIcon fontSize="small" />;
    if (path.includes("tab=paie") || path.includes("/paie"))
      return <AccountBalanceWalletIcon fontSize="small" />;
    if (path.includes("tab=planning") || path.includes("/planning"))
      return <CalendarMonthIcon fontSize="small" />;
    if (path.includes("tab=pointages") || path.includes("/pointages"))
      return <AccessTimeIcon fontSize="small" />;
    if (path.includes("tab=employes") || path.includes("tab=avances") || path.startsWith("/rh"))
      return <BadgeIcon fontSize="small" />;
    if (path.startsWith("/admin")) return <GroupIcon fontSize="small" />;
    if (path.startsWith("/parametres"))
      return <SettingsIcon fontSize="small" />;
    return <DashboardIcon fontSize="small" />;
  }

  function isRouteActive(itemPath: string) {
    if (itemPath === "/dashboard") {
      return (
        location.pathname === `/${tenantId}/dashboard` ||
        location.pathname === `/${tenantId}` ||
        location.pathname === `/${tenantId}/`
      );
    }

    if (itemPath === "/financier") {
      return (
        location.pathname === `/${tenantId}/financier` ||
        location.pathname === `/${tenantId}/financier/`
      );
    }

    if (itemPath.includes("?")) {
      const [pathPart, queryPart] = itemPath.split("?");
      const targetParams = new URLSearchParams(queryPart);
      const currentParams = new URLSearchParams(location.search);

      if (location.pathname === `/${tenantId}${pathPart}`) {
        const tabTarget = targetParams.get("tab");
        const currentTab = currentParams.get("tab") || (pathPart === "/rh" ? "employes" : null);
        return tabTarget === currentTab;
      }
      return false;
    }

    return location.pathname.startsWith(`/${tenantId}${itemPath}`);
  }

  const drawerContent = (
    <Box sx={{ overflow: "auto", p: 1 }}>
      <List sx={{ pt: 0.5, pb: 0.5 }}>
        {(() => {
          const isDashboardActive = isRouteActive("/dashboard");
          return (
            <ListItemButton
              component={Link}
              to={`/${tenantId}/dashboard`}
              selected={isDashboardActive}
              onClick={() => setMobileOpen(false)}
              sx={{
                borderRadius: "8px",
                mb: 0.5,
                px: 1.2,
                py: 0.7,
                transition: "all 0.15s ease",
                color: isDashboardActive ? "primary.main" : "#334155",
                bgcolor: isDashboardActive ? "rgba(99, 102, 241, 0.1)" : "transparent",
                borderLeft: isDashboardActive ? "3px solid #6366f1" : "3px solid transparent",
                "&:hover": {
                  bgcolor: isDashboardActive ? "rgba(99, 102, 241, 0.15)" : "#f1f5f9",
                },
                "& .MuiListItemIcon-root": {
                  color: isDashboardActive ? "primary.main" : "#64748b",
                  minWidth: 30,
                },
                "& .MuiListItemText-primary": {
                  fontSize: "0.82rem",
                  fontWeight: isDashboardActive ? 800 : 600,
                },
              }}
            >
              <ListItemIcon sx={{ minWidth: 30 }}>
                <DashboardIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText primary="Tableau de bord" />
            </ListItemButton>
          );
        })()}
      </List>
      
      {menu.sections.map((section) => (
        <List
          key={section.label}
          subheader={
            <ListSubheader
              sx={{
                bgcolor: "transparent",
                color: "#94a3b8",
                fontSize: "0.68rem",
                fontWeight: 800,
                letterSpacing: "0.8px",
                textTransform: "uppercase",
                lineHeight: "24px",
                mt: 0.8,
                px: 1.2,
              }}
            >
              {section.label}
            </ListSubheader>
          }
          sx={{ py: 0.1 }}
        >
          {section.children.map((item) => {
            const isActive = isRouteActive(item.path);
            return (
              <ListItemButton
                key={item.path}
                component={Link}
                to={`/${tenantId}${item.path}`}
                selected={isActive}
                onClick={() => setMobileOpen(false)}
                sx={{
                  borderRadius: "8px",
                  mb: 0.3,
                  px: 1.2,
                  py: 0.6,
                  transition: "all 0.15s ease",
                  color: isActive ? "primary.main" : "#334155",
                  bgcolor: isActive ? "rgba(99, 102, 241, 0.1)" : "transparent",
                  borderLeft: isActive ? "3px solid #6366f1" : "3px solid transparent",
                  "&:hover": {
                    bgcolor: isActive ? "rgba(99, 102, 241, 0.15)" : "#f1f5f9",
                    color: isActive ? "primary.main" : "#0f172a",
                  },
                  "& .MuiListItemIcon-root": {
                    color: isActive ? "primary.main" : "#64748b",
                    minWidth: 30,
                  },
                  "& .MuiListItemText-primary": {
                    fontSize: "0.82rem",
                    fontWeight: isActive ? 800 : 500,
                  },
                }}
              >
                <ListItemIcon sx={{ minWidth: 30 }}>
                  {iconFor(item.path)}
                </ListItemIcon>
                <ListItemText primary={item.label} />
              </ListItemButton>
            );
          })}
        </List>
      ))}
    </Box>
  );

  return (
    <Box sx={{ display: "flex" }}>
      <AppBar
        position="fixed"
        sx={{
          zIndex: (t) => t.zIndex.drawer + 1,
          bgcolor: "#ffffff",
          borderBottom: "1px solid #e2e8f0",
          boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
        }}
        color="inherit"
        elevation={0}
      >
        <Toolbar sx={{ justifyContent: "space-between", minHeight: 60, px: { xs: 1.5, md: 2.5 } }}>
          {/* LOGO & TENANT NAME + HAMBURGER ON MOBILE */}
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <IconButton
              color="inherit"
              aria-label="open drawer"
              edge="start"
              onClick={() => setMobileOpen(!mobileOpen)}
              sx={{ mr: 1, display: { md: "none" } }}
            >
              <MenuIcon />
            </IconButton>
            <img 
              src={logo} 
              alt="Logo" 
              style={{ width: 38, height: 38, borderRadius: 10, marginRight: 10, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }} 
            />
            <Typography variant="subtitle1" fontWeight={800} color="#0f172a" letterSpacing="-0.3px">
              {publicConfig?.nom || "Chargement..."}
            </Typography>
          </Box>

          {/* USER PROFILE & LOGOUT DECK */}
          <Stack direction="row" alignItems="center" spacing={1.5}>
            {/* Release notes button */}
            <Tooltip title="Découvrir les nouveautés et améliorations récentes de votre logiciel" arrow>
              <Button
                variant="outlined"
                size="small"
                startIcon={<AutoAwesomeIcon sx={{ color: "#4f46e5", fontSize: "0.95rem !important" }} />}
                onClick={() => setReleaseNotesOpen(true)}
                sx={{
                  borderRadius: 999,
                  px: 1.6,
                  py: 0.5,
                  fontSize: "0.75rem",
                  fontWeight: 800,
                  textTransform: "none",
                  borderColor: "#c7d2fe",
                  bgcolor: "#eef2ff",
                  color: "#3730a3",
                  display: { xs: "none", sm: "inline-flex" },
                  alignItems: "center",
                  boxShadow: "0 1px 2px rgba(79, 70, 229, 0.08)",
                  "&:hover": {
                    bgcolor: "#e0e7ff",
                    borderColor: "#a5b4fc",
                  },
                }}
              >
                Nouveautés
                <Box
                  component="span"
                  sx={{
                    ml: 0.8,
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    bgcolor: "#10b981",
                    display: "inline-block",
                    boxShadow: "0 0 0 2px #eef2ff",
                  }}
                />
              </Button>
            </Tooltip>
            <Tooltip title="Nouveautés & Mises à jour" arrow>
              <IconButton
                size="small"
                onClick={() => setReleaseNotesOpen(true)}
                sx={{
                  display: { xs: "inline-flex", sm: "none" },
                  bgcolor: "#eef2ff",
                  color: "#4338ca",
                  border: "1px solid #c7d2fe",
                }}
              >
                <AutoAwesomeIcon fontSize="small" />
              </IconButton>
            </Tooltip>

            {/* User Profile Pill */}
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.2,
                py: 0.5,
                px: 1.2,
                borderRadius: 999,
                bgcolor: "#f8fafc",
                border: "1px solid #e2e8f0",
                transition: "all 0.2s ease",
                "&:hover": {
                  bgcolor: "#f1f5f9",
                  borderColor: "#cbd5e1",
                },
              }}
            >
              <Box sx={{ position: "relative", display: "inline-flex" }}>
                <Avatar
                  sx={{
                    width: 32,
                    height: 32,
                    fontSize: "0.85rem",
                    fontWeight: 800,
                    bgcolor: "#6366f1",
                    color: "#ffffff",
                    boxShadow: "0 2px 5px rgba(79, 70, 229, 0.2)",
                  }}
                >
                  {userInitial}
                </Avatar>
                {/* Online Indicator */}
                <Box
                  sx={{
                    position: "absolute",
                    bottom: 0,
                    right: 0,
                    width: 9,
                    height: 9,
                    bgcolor: "#22c55e",
                    borderRadius: "50%",
                    border: "2px solid #ffffff",
                  }}
                />
              </Box>

              <Box sx={{ pr: 0.5, textAlign: "left" }}>
                <Typography variant="body2" fontWeight={800} color="#0f172a" lineHeight={1.2}>
                  {userName}
                </Typography>
                <Chip
                  size="small"
                  label={roleBadge.label}
                  sx={{
                    height: 18,
                    fontSize: "0.68rem",
                    fontWeight: 700,
                    bgcolor: roleBadge.bg,
                    color: roleBadge.color,
                    mt: 0.2,
                    borderRadius: 1,
                  }}
                />
              </Box>
            </Box>

            {/* Logout Icon Button */}
            <Tooltip title="Se déconnecter" arrow>
              <IconButton
                onClick={logout}
                size="small"
                sx={{
                  width: 36,
                  height: 36,
                  bgcolor: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  color: "#64748b",
                  transition: "all 0.15s ease",
                  "&:hover": {
                    bgcolor: "#fee2e2",
                    borderColor: "#fca5a5",
                    color: "#dc2626",
                  },
                }}
              >
                <LogoutIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        </Toolbar>
      </AppBar>

      {/* Drawer mobile (temporary) */}
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: "block", md: "none" },
          "& .MuiDrawer-paper": {
            boxSizing: "border-box",
            width: drawerWidth,
            bgcolor: "#fcfdfe",
          },
        }}
      >
        <Toolbar />
        {drawerContent}
      </Drawer>

      {/* Drawer desktop (permanent) */}
      <Drawer
        variant="permanent"
        sx={{
          display: { xs: "none", md: "block" },
          width: drawerWidth,
          flexShrink: 0,
          [`& .MuiDrawer-paper`]: {
            width: drawerWidth,
            boxSizing: "border-box",
            bgcolor: "#fcfdfe",
            borderRight: "1px solid #e2e8f0",
          },
        }}
      >
        <Toolbar />
        {drawerContent}
      </Drawer>

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          p: { xs: 1.5, sm: 2, md: 2.5 },
          width: { md: `calc(100% - ${drawerWidth}px)` },
          minWidth: 0,
        }}
      >
        <Toolbar />
        <SubscriptionBanner />
        {children}
      </Box>

      {/* DIALOG RELEASE NOTES / NOUVEAUTÉS */}
      <Dialog
        open={releaseNotesOpen}
        onClose={() => setReleaseNotesOpen(false)}
        maxWidth="md"
        fullWidth
        scroll="paper"
        PaperProps={{
          sx: {
            borderRadius: 3,
            p: 0.5,
            maxHeight: "90vh",
            boxShadow: "0 20px 40px -15px rgba(15, 23, 42, 0.2)",
          },
        }}
      >
        <DialogTitle sx={{ pb: 1.5, pt: 2, px: { xs: 2, sm: 3 } }}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
            <Stack direction="row" alignItems="center" spacing={1.5}>
              <Box
                sx={{
                  width: 44,
                  height: 44,
                  borderRadius: 2.5,
                  bgcolor: "#eef2ff",
                  border: "1px solid #c7d2fe",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#4f46e5",
                  boxShadow: "0 2px 6px rgba(79, 70, 229, 0.15)",
                }}
              >
                <AutoAwesomeIcon />
              </Box>
              <Box>
                <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap">
                  <Typography variant="h6" fontWeight={900} color="#0f172a" sx={{ fontSize: { xs: "1.05rem", sm: "1.2rem" } }}>
                    Guide des Nouveautés & Mises à Jour
                  </Typography>
                  <Chip
                    label="Version 2.5 • Octobre 2026"
                    size="small"
                    sx={{
                      bgcolor: "#e0e7ff",
                      color: "#3730a3",
                      fontWeight: 800,
                      fontSize: "0.72rem",
                      height: 22,
                    }}
                  />
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.2, fontSize: "0.82rem" }}>
                  Découvrez les évolutions clés déployées pour sécuriser votre facturation et faciliter votre gestion hôtelière.
                </Typography>
              </Box>
            </Stack>
            <IconButton
              size="small"
              onClick={() => setReleaseNotesOpen(false)}
              sx={{
                color: "#94a3b8",
                "&:hover": { bgcolor: "#f1f5f9", color: "#0f172a" },
              }}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </Stack>
        </DialogTitle>

        <DialogContent dividers sx={{ py: 2.5, px: { xs: 2, sm: 3 } }}>
          <Stack spacing={2.5}>
            {/* Bannière d'accueil client / reassurance */}
            <Paper
              elevation={0}
              sx={{
                p: 2,
                borderRadius: 2.5,
                background: "linear-gradient(135deg, #f0fdf4 0%, #eff6ff 100%)",
                border: "1px solid #bbf7d0",
              }}
            >
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }} justifyContent="space-between">
                <Box>
                  <Stack direction="row" alignItems="center" spacing={1}>
                    <VerifiedUserIcon sx={{ color: "#059669", fontSize: "1.2rem" }} />
                    <Typography variant="subtitle2" fontWeight={900} color="#065f46">
                      Chère équipe hôtelière & Direction
                    </Typography>
                  </Stack>
                  <Typography variant="body2" color="#1e3a5f" sx={{ mt: 0.5, lineHeight: 1.5, fontSize: "0.85rem" }}>
                    Cette mise à jour majeure a été spécialement conçue pour renforcer la sécurité de votre comptabilité, vous faire gagner du temps en réception et vous offrir une visibilité financière parfaite sans effort.
                  </Typography>
                </Box>
                <Chip
                  icon={<CheckCircleIcon sx={{ fontSize: "1rem !important", color: "#059669" }} />}
                  label="Déploiement vérifié"
                  sx={{
                    bgcolor: "#ffffff",
                    border: "1px solid #a7f3d0",
                    color: "#065f46",
                    fontWeight: 800,
                    fontSize: "0.75rem",
                    alignSelf: { xs: "flex-start", sm: "center" },
                  }}
                />
              </Stack>
            </Paper>

            {/* 4 piliers synthétiques */}
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(4, 1fr)" },
                gap: 1.5,
              }}
            >
              <Paper sx={{ p: 1.5, borderRadius: 2, bgcolor: "#f8fafc", border: "1px solid #e2e8f0" }}>
                <Typography variant="caption" fontWeight={800} color="#059669" sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                  🛡️ SÉCURITÉ COMPTABLE
                </Typography>
                <Typography variant="body2" fontWeight={800} color="#0f172a" sx={{ mt: 0.5, fontSize: "0.84rem" }}>
                  1 Réservation = 1 Facture
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.3, lineHeight: 1.4 }}>
                  Fin des doublons et alerte immédiate sur les séjours non facturés.
                </Typography>
              </Paper>

              <Paper sx={{ p: 1.5, borderRadius: 2, bgcolor: "#f8fafc", border: "1px solid #e2e8f0" }}>
                <Typography variant="caption" fontWeight={800} color="#16a34a" sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                  ✨ PLANNING CLAIR & PUR
                </Typography>
                <Typography variant="body2" fontWeight={800} color="#0f172a" sx={{ mt: 0.5, fontSize: "0.84rem" }}>
                  Fusion & Pulsation Douce
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.3, lineHeight: 1.4 }}>
                  Nuitées regroupées, zéro (1n) superflu et repérage visuel élégant.
                </Typography>
              </Paper>

              <Paper sx={{ p: 1.5, borderRadius: 2, bgcolor: "#f8fafc", border: "1px solid #e2e8f0" }}>
                <Typography variant="caption" fontWeight={800} color="#dc2626" sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                  📜 PROFORMAS ISOLÉES
                </Typography>
                <Typography variant="body2" fontWeight={800} color="#0f172a" sx={{ mt: 0.5, fontSize: "0.84rem" }}>
                  Séquence Fiscale PRO-
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.3, lineHeight: 1.4 }}>
                  Série autonome sans impacter la chronologie officielle RESI-.
                </Typography>
              </Paper>

              <Paper sx={{ p: 1.5, borderRadius: 2, bgcolor: "#f8fafc", border: "1px solid #e2e8f0" }}>
                <Typography variant="caption" fontWeight={800} color="#4f46e5" sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                  📊 NOUVEAU MODULE
                </Typography>
                <Typography variant="body2" fontWeight={800} color="#0f172a" sx={{ mt: 0.5, fontSize: "0.84rem" }}>
                  Rapports & Statistiques
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.3, lineHeight: 1.4 }}>
                  Analyse directe du CA, de l'occupation et de la trésorerie.
                </Typography>
              </Paper>
            </Box>

            {/* DÉTAILS SECTION PAR SECTION */}
            <Typography variant="subtitle2" fontWeight={900} color="#0f172a" sx={{ textTransform: "uppercase", letterSpacing: 0.5, fontSize: "0.75rem", pt: 1 }}>
              Détails des améliorations par pôle de travail
            </Typography>

            {/* 1. Facturation & Monétisation */}
            <Paper sx={{ p: 2, borderRadius: 2.5, bgcolor: "#ffffff", border: "1px solid #e2e8f0", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
                <Stack direction="row" alignItems="center" spacing={1}>
                  <Box sx={{ width: 28, height: 28, borderRadius: 1.5, bgcolor: "#ecfdf5", color: "#059669", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <ReceiptLongIcon fontSize="small" />
                  </Box>
                  <Typography variant="subtitle2" fontWeight={900} color="#0f172a">
                    1. Facturation Sécurisée & Règle d'or « 1 Réservation = 1 Facture »
                  </Typography>
                </Stack>
                <Chip size="small" label="Comptabilité & Encaissements" sx={{ bgcolor: "#ecfdf5", color: "#047857", fontWeight: 800, fontSize: "0.7rem" }} />
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65, fontSize: "0.84rem" }}>
                • <strong>Zéro doublon garanti :</strong> Le système verrouille strictement la règle métier : un séjour ne peut être rattaché qu'à une seule facture définitive active. Les modifications successives n'engendrent plus de factures fantômes.
                <br />
                • <strong>Action intelligente Devis / Facture :</strong> Si une facture proforma ou un devis a déjà été préparé pour un dossier, le bouton d'action affiche clairement <span style={{ color: "#059669", fontWeight: 700 }}>« Convertir en Facture »</span> au lieu de risquer d'en créer une autre. S'il s'agit d'un nouveau séjour sans document, il affiche <span style={{ color: "#2563eb", fontWeight: 700 }}>« Facturer »</span>.
                <br />
                • <strong>Alerte automatique « Séjours sans facture » :</strong> Un filtre visuel dédié vous indique instantanément les dossiers de clients ayant séjourné mais dont la facture n'a pas encore été émise. Zéro oubli, zéro chiffre d'affaires qui passe sous le radar !
                <br />
                • <strong>Étanchéité totale Particuliers vs Agences :</strong> Les clients individuels ne peuvent plus être associés par erreur à une agence de voyage partenaire.
                <br />
                • <strong>Nettoyage automatique des annulations :</strong> Les réservations annulées sont immédiatement écartées des listes à facturer pour ne pas fausser vos rappels.
              </Typography>
            </Paper>

            {/* 2. Nouveau module Rapports & Statistiques */}
            <Paper sx={{ p: 2, borderRadius: 2.5, bgcolor: "#ffffff", border: "1px solid #e2e8f0", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
                <Stack direction="row" alignItems="center" spacing={1}>
                  <Box sx={{ width: 28, height: 28, borderRadius: 1.5, bgcolor: "#eef2ff", color: "#4f46e5", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <AssessmentIcon fontSize="small" />
                  </Box>
                  <Typography variant="subtitle2" fontWeight={900} color="#0f172a">
                    2. Nouveau Module Autonome « Rapports & Statistiques »
                  </Typography>
                </Stack>
                <Chip size="small" label="Direction & Décision" sx={{ bgcolor: "#eef2ff", color: "#4338ca", fontWeight: 800, fontSize: "0.7rem" }} />
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65, fontSize: "0.84rem" }}>
                • <strong>Accès direct dans le menu :</strong> Retrouvez sous le menu <em>Financier</em> deux espaces distincts et bien organisés : <em>« Facturation & Dossiers »</em> pour les opérations quotidiennes et <em>« Rapports & Statistiques »</em> pour l'analyse globale.
                <br />
                • <strong>Tableau de bord de rentabilité complet :</strong> Suivez en temps réel le Chiffre d'Affaires total encaissé, le Taux d'occupation de vos chambres, la Fréquentation du restaurant, et le Flux net de trésorerie (Règlements reçus vs Dépenses & Salaires).
                <br />
                • <strong>Facturier quotidien plus rapide :</strong> En déportant les calculs de statistiques dans cette nouvelle page dédiée, votre facturier quotidien s'affiche et réagit beaucoup plus rapidement.
              </Typography>
            </Paper>

            {/* 3. Barre de filtres visuelle anti-fatigue */}
            <Paper sx={{ p: 2, borderRadius: 2.5, bgcolor: "#ffffff", border: "1px solid #e2e8f0", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
                <Stack direction="row" alignItems="center" spacing={1}>
                  <Box sx={{ width: 28, height: 28, borderRadius: 1.5, bgcolor: "#e0f2fe", color: "#0284c7", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <FilterListIcon fontSize="small" />
                  </Box>
                  <Typography variant="subtitle2" fontWeight={900} color="#0f172a">
                    3. Barre de Recherche & Filtres Visuels « Anti-Fatigue »
                  </Typography>
                </Stack>
                <Chip size="small" label="Confort Quotidien" sx={{ bgcolor: "#e0f2fe", color: "#0369a1", fontWeight: 800, fontSize: "0.7rem" }} />
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65, fontSize: "0.84rem" }}>
                • <strong>Lecture instantanée par icônes et compteurs :</strong> Fini les longs blocs textuels qui fatiguent la vue. Des boutons épurés avec pastilles chiffrées vous montrent en temps réel : <em>À facturer</em>, <em>Proformas en cours</em>, <em>Payées</em>, <em>En retard</em>, <em>Annulées</em>.
                <br />
                • <strong>Filtrage par pôle d'activité en 1 clic :</strong> Isolez instantanément les factures d'Hébergement 🏨, du Restaurant 🍽️ ou des Événements & Extras 🎉.
                <br />
                • <strong>Filtre Particuliers vs Agences :</strong> Distinguez immédiatement vos clients directs 👤 de vos partenaires Agences de voyage ✈️.
                <br />
                • <strong>Vue Dossiers vs Vue Liste :</strong> Choisissez à tout moment de regrouper les factures par séjour client ou de consulter la liste chronologique selon votre tâche en cours.
              </Typography>
            </Paper>

            {/* 4. Clarté des Nuitées, Fusion Intelligente & Pulsation Élégante */}
            <Paper sx={{ p: 2, borderRadius: 2.5, bgcolor: "#ffffff", border: "1px solid #e2e8f0", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
                <Stack direction="row" alignItems="center" spacing={1}>
                  <Box sx={{ width: 28, height: 28, borderRadius: 1.5, bgcolor: "#f0fdf4", color: "#16a34a", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <CalendarMonthIcon fontSize="small" />
                  </Box>
                  <Typography variant="subtitle2" fontWeight={900} color="#0f172a">
                    4. Clarté des Nuitées, Fusion Intelligente & Guidage Visuel Doux
                  </Typography>
                </Stack>
                <Chip size="small" label="Expérience Réception & Planning" sx={{ bgcolor: "#f0fdf4", color: "#15803d", fontWeight: 800, fontSize: "0.7rem" }} />
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65, fontSize: "0.84rem" }}>
                • <strong>Fusion automatique des tranches consécutives :</strong> Lorsque vous réservez plusieurs nuits d'affilée pour une même chambre, elles sont automatiquement regroupées en une seule période limpide (ex: <em>23/10 → 25/10 (2 nuits)</em>) au lieu de répéter chaque nuitée séparément.
                <br />
                • <strong>Suppression du bruit visuel « (1n) » :</strong> Pour les séjours d'une seule nuit, la mention redondante « (1n) » ou « (1 nuit) » s'efface pour un affichage propre, épuré et plus lisible.
                <br />
                • <strong>Badge « Groupe (X ch.) » :</strong> Lorsque plusieurs chambres partagent les mêmes dates de séjour, un badge synthétique remplace les longues listes de puces répétitives.
                <br />
                • <strong>Pulsation douce et élégante :</strong> En survolant ou en ouvrant une réservation, les nuitées concernées pulsent avec une animation feutrée et non agressive sur le planning et dans la fenêtre d'édition pour vous repérer en un clin d'œil sans fatigue visuelle.
                <br />
                • <strong>Zéro décalage de dates (Calage UTC+3 Madagascar) :</strong> Harmonisation parfaite du calendrier : les cases sélectionnées correspondent rigoureusement aux dates civiles locales sans aucun décalage de minuit.
              </Typography>
            </Paper>

            {/* 5. Isolation Fiscale des Proformas & Sécurisation des Stocks */}
            <Paper sx={{ p: 2, borderRadius: 2.5, bgcolor: "#ffffff", border: "1px solid #e2e8f0", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
                <Stack direction="row" alignItems="center" spacing={1}>
                  <Box sx={{ width: 28, height: 28, borderRadius: 1.5, bgcolor: "#fef2f2", color: "#dc2626", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <ReceiptLongIcon fontSize="small" />
                  </Box>
                  <Typography variant="subtitle2" fontWeight={900} color="#0f172a">
                    5. Séparation Stricte Proformas vs Factures & Intégrité des Stocks
                  </Typography>
                </Stack>
                <Chip size="small" label="Rigueur Comptable & Fiscale" sx={{ bgcolor: "#fef2f2", color: "#b91c1c", fontWeight: 800, fontSize: "0.7rem" }} />
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65, fontSize: "0.84rem" }}>
                • <strong>Numérotation officielle préservée :</strong> Les devis et proformas disposent désormais de leur propre série indépendante <code>PRO-2026-XXXX</code>, garantissant que les factures officielles <code>RESI-2026-XXXX</code> conservent une continuité numérique stricte sans rupture ni trou de séquence fiscale.
                <br />
                • <strong>Synchronisation automatique des stocks :</strong> La validation d'une proforma déduit automatiquement les consommables et extras, et l'annulation d'un dossier restitue immédiatement les quantités en stock.
                <br />
                • <strong>Fiches clients dédoublonnées :</strong> La saisie assistée au desk évite la création de fiches en doublon et met à jour en toute sécurité les coordonnées existantes (téléphone, agence, provenance).
              </Typography>
            </Paper>

            {/* 6. Planning Réception & Traçabilité */}
            <Paper sx={{ p: 2, borderRadius: 2.5, bgcolor: "#ffffff", border: "1px solid #e2e8f0", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
                <Stack direction="row" alignItems="center" spacing={1}>
                  <Box sx={{ width: 28, height: 28, borderRadius: 1.5, bgcolor: "#fef3c7", color: "#d97706", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <CalendarMonthIcon fontSize="small" />
                  </Box>
                  <Typography variant="subtitle2" fontWeight={900} color="#0f172a">
                    6. Traçabilité des Collaborateurs & Historique
                  </Typography>
                </Stack>
                <Chip size="small" label="Accueil & Réception" sx={{ bgcolor: "#fef3c7", color: "#b45309", fontWeight: 800, fontSize: "0.7rem" }} />
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65, fontSize: "0.84rem" }}>
                • <strong>Priorité aux arrivées et séjours en cours :</strong> Le tableau sous le calendrier met en avant les séjours actuels et futurs pour un enregistrement fluide lors du check-in au desk.
                <br />
                • <strong>Onglet « Historique passé » :</strong> Retrouvez tous les séjours antérieurs en un clic dans leur onglet dédié sans alourdir le calendrier quotidien.
                <br />
                • <strong>Audit & Suivi d'équipe :</strong> Chaque réservation mentionne le collaborateur qui l'a créée ou modifiée, facilitant le passage de consignes entre collègues du matin et du soir.
              </Typography>
            </Paper>

            {/* 7. Maintenance des Chambres */}
            <Paper sx={{ p: 2, borderRadius: 2.5, bgcolor: "#ffffff", border: "1px solid #e2e8f0", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
                <Stack direction="row" alignItems="center" spacing={1}>
                  <Box sx={{ width: 28, height: 28, borderRadius: 1.5, bgcolor: "#f1f5f9", color: "#475569", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <HandymanIcon fontSize="small" />
                  </Box>
                  <Typography variant="subtitle2" fontWeight={900} color="#0f172a">
                    7. Gestion Technique & Maintenance des Chambres
                  </Typography>
                </Stack>
                <Chip size="small" label="Entretien & Logistique" sx={{ bgcolor: "#f1f5f9", color: "#334155", fontWeight: 800, fontSize: "0.7rem" }} />
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65, fontSize: "0.84rem" }}>
                • <strong>Planning libéré :</strong> Le formulaire de mise hors service a été retiré du calendrier principal pour garder un planning 100% dédié aux clients.
                <br />
                • <strong>Centralisation dans « Tarifs & Catégories » :</strong> Les périodes de travaux, maintenance et réouverture de chambres sont désormais gérées sereinement dans l'onglet Hébergement → Tarifs.
              </Typography>
            </Paper>
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: "#f8fafc", borderTop: "1px solid #e2e8f0" }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} justifyContent="space-between" alignItems={{ sm: "center" }} sx={{ width: "100%" }}>
            <Stack direction="row" alignItems="center" spacing={1}>
              <HelpOutlineIcon sx={{ color: "#64748b", fontSize: "1.1rem" }} />
              <Typography variant="caption" color="text.secondary" fontWeight={600}>
                Toutes vos données historiques ont été auditées, réconciliées et sécurisées.
              </Typography>
            </Stack>
            <Button
              variant="contained"
              onClick={() => setReleaseNotesOpen(false)}
              sx={{
                fontWeight: 800,
                borderRadius: 2,
                px: 3,
                py: 1,
                bgcolor: "#4f46e5",
                textTransform: "none",
                fontSize: "0.85rem",
                boxShadow: "0 2px 8px rgba(79, 70, 229, 0.25)",
                "&:hover": { bgcolor: "#4338ca" },
              }}
            >
              J'ai compris • Continuer
            </Button>
          </Stack>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

function RoleSwitcher({
  value,
  onChange,
}: {
  value: any;
  onChange: (v: any) => void;
}) {
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const roles = [
    "admin",
    "direction",
    "dircom",
    "resp_hebergement",
    "reception",
    "resp_resto",
    "chef_salle",
    "serveur",
    "cuisine",
    "bar",
    "comptoir",
    "economat",
    "comptable",
  ] as const;
  return (
    <>
      <Button
        variant="text"
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{ ml: 1, display:'none' }}
      >
        Rôle: {value}
      </Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        {roles.map((r) => (
          <MenuItem
            key={r}
            onClick={() => {
              onChange(r as any);
              setAnchor(null);
            }}
          >
            {" "}
            {r}{" "}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
