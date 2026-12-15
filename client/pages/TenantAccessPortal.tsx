import { Navigate } from "react-router-dom";
import {
  Box,
  Paper,
  Typography,
  Button,
  Stack,
  Container,
  Divider,
  CircularProgress,
  Chip,
} from "@mui/material";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import PhoneInTalkIcon from "@mui/icons-material/PhoneInTalk";
import EmailIcon from "@mui/icons-material/Email";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import HotelIcon from "@mui/icons-material/Hotel";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import { getSubscriptionDetails } from "@shared/tenant";
import { useAuth } from "@/contexts/AuthContext";

const MISSI_HOTELLERIE_URL = "https://missi-innovation.web.app/hotellerie/resipro";
const MISSI_DEMO_VISUELLE_URL = "https://missi-innovation.web.app/hotellerie/presentation-visuelle";

/**
 * Portail racine B2B multi-tenant (`/`).
 * Redirige automatiquement les utilisateurs déjà authentifiés vers leur établissement
 * et affiche une invite sobre accompagnée d'une présentation commerciale vers Missi Innovation
 * sans exposer de liste de clients ni de tenant de démonstration.
 */
export default function TenantAccessPortal() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const { contactCommercial } = getSubscriptionDetails(undefined);

  if (isLoading) {
    return (
      <Box
        sx={{
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 2,
          background: "radial-gradient(circle at 50% 30%, #f8fafc 0%, #e2e8f0 100%)",
          p: 2,
        }}
      >
        <CircularProgress size={36} />
        <Typography variant="body2" color="text.secondary" fontWeight={500}>
          Vérification de votre session...
        </Typography>
      </Box>
    );
  }

  if (isAuthenticated && user) {
    if (user.tenantId) {
      return <Navigate to={`/${user.tenantId}/dashboard`} replace />;
    }
    if (user.superAdmin) {
      return <Navigate to="/superadmin" replace />;
    }
  }

  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "radial-gradient(circle at 50% 25%, #f8fafc 0%, #e2e8f0 100%)",
        py: 4,
        px: 2,
      }}
    >
      <Container maxWidth="sm">
        <Stack spacing={2.5}>
          <Paper
            elevation={4}
            sx={{
              p: { xs: 3.5, sm: 4.5 },
              borderRadius: 4,
              textAlign: "center",
              bgcolor: "#ffffff",
              border: "1px solid #e2e8f0",
              boxShadow:
                "0 20px 25px -5px rgba(0, 0, 0, 0.08), 0 8px 10px -6px rgba(0, 0, 0, 0.04)",
            }}
          >
            <Box
              sx={{
                width: 56,
                height: 56,
                borderRadius: "50%",
                bgcolor: "#eff6ff",
                color: "#2563eb",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                mx: "auto",
                mb: 2,
              }}
            >
              <LockOutlinedIcon sx={{ fontSize: 30 }} />
            </Box>

            <Typography variant="h5" fontWeight={800} color="#0f172a" gutterBottom>
              Accès réservé par établissement
            </Typography>

            <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5, lineHeight: 1.7 }}>
              Chaque établissement dispose de sa propre adresse d&apos;accès sécurisée. Veuillez
              utiliser le lien privé communiqué par votre administrateur ou contacter votre
              responsable technique pour obtenir un lien d&apos;accès valide.
            </Typography>

            <Divider sx={{ my: 2 }} />

            <Typography variant="subtitle2" fontWeight={700} color="#334155" mb={1.5}>
              Besoin d&apos;assistance technique ?
            </Typography>

            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} justifyContent="center">
              <Button
                variant="contained"
                startIcon={<PhoneInTalkIcon />}
                href={`tel:${contactCommercial.telephone.replace(/\s+/g, "")}`}
                sx={{
                  bgcolor: "#2563eb",
                  fontWeight: 700,
                  textTransform: "none",
                  borderRadius: 2.5,
                  whiteSpace: "nowrap",
                  py: 1,
                  "&:hover": { bgcolor: "#1d4ed8" },
                }}
              >
                {contactCommercial.telephone}
              </Button>
              <Button
                variant="outlined"
                startIcon={<EmailIcon />}
                href={`mailto:${contactCommercial.email}?subject=${encodeURIComponent("Demande d'accès établissement")}`}
                sx={{
                  borderColor: "#cbd5e1",
                  color: "#334155",
                  fontWeight: 700,
                  textTransform: "none",
                  borderRadius: 2.5,
                  py: 1,
                  "&:hover": { bgcolor: "#f8fafc" },
                }}
              >
                Contacter le support
              </Button>
            </Stack>
          </Paper>

          {/* Vitrine commerciale Missi Innovation — Pôle Hôtellerie & Restauration */}
          <Paper
            elevation={3}
            sx={{
              p: { xs: 3, sm: 3.5 },
              borderRadius: 4,
              background: "linear-gradient(135deg, #1e293b 0%, #0f172a 100%)",
              color: "#f8fafc",
              border: "1px solid rgba(148, 163, 184, 0.2)",
              boxShadow: "0 16px 30px -8px rgba(15, 23, 42, 0.35)",
            }}
          >
            <Stack spacing={1.75} alignItems="flex-start">
              <Chip
                icon={<HotelIcon sx={{ color: "#93c5fd !important", fontSize: 16 }} />}
                label="Missi Innovation • Pôle Hôtellerie & Restauration"
                size="small"
                sx={{
                  bgcolor: "rgba(37, 99, 235, 0.22)",
                  color: "#bfdbfe",
                  fontWeight: 700,
                  border: "1px solid rgba(147, 197, 253, 0.3)",
                }}
              />

              <Typography variant="h6" fontWeight={800} lineHeight={1.3} color="#ffffff">
                Vous gérez un hôtel, un lodge ou un restaurant ?
              </Typography>

              <Typography variant="body2" sx={{ color: "#cbd5e1", lineHeight: 1.65 }}>
                Pilotez votre établissement sur une seule plateforme avec{" "}
                <strong style={{ color: "#ffffff" }}>ResiPro Suite</strong> : planning visuel des
                chambres sans surbooking, caisse tactile bar/restaurant avec note sur chambre,
                économat &amp; fiches techniques, RH &amp; paie, et facturation légale NIF/STAT.
              </Typography>

              <Stack direction={{ xs: "column", sm: "row" }} spacing={1} flexWrap="wrap" useFlexGap>
                {[
                  "Zéro surbooking",
                  "Note sur chambre & POS",
                  "Stocks, RH & NIF/STAT",
                ].map((label) => (
                  <Stack key={label} direction="row" spacing={0.6} alignItems="center">
                    <CheckCircleOutlineIcon sx={{ fontSize: 15, color: "#34d399" }} />
                    <Typography variant="caption" sx={{ color: "#e2e8f0", fontWeight: 600 }}>
                      {label}
                    </Typography>
                  </Stack>
                ))}
              </Stack>

              <Stack
                direction={{ xs: "column", sm: "row" }}
                spacing={1.25}
                sx={{ width: "100%", pt: 0.5 }}
              >
                <Button
                  variant="contained"
                  endIcon={<OpenInNewIcon sx={{ fontSize: 16 }} />}
                  href={MISSI_HOTELLERIE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  sx={{
                    bgcolor: "#2563eb",
                    color: "#ffffff",
                    fontWeight: 700,
                    textTransform: "none",
                    borderRadius: 2.5,
                    px: 2.2,
                    py: 1,
                    "&:hover": { bgcolor: "#1d4ed8" },
                  }}
                >
                  Découvrir l&apos;offre Hôtellerie &amp; Resto
                </Button>
                <Button
                  variant="outlined"
                  endIcon={<OpenInNewIcon sx={{ fontSize: 16 }} />}
                  href={MISSI_DEMO_VISUELLE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  sx={{
                    borderColor: "rgba(203, 213, 225, 0.35)",
                    color: "#e2e8f0",
                    fontWeight: 600,
                    textTransform: "none",
                    borderRadius: 2.5,
                    px: 2,
                    py: 1,
                    "&:hover": {
                      borderColor: "#94a3b8",
                      bgcolor: "rgba(255, 255, 255, 0.06)",
                    },
                  }}
                >
                  Voir les écrans
                </Button>
              </Stack>
            </Stack>
          </Paper>
        </Stack>
      </Container>
    </Box>
  );
}
