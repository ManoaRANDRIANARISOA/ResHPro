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
} from "@mui/material";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import PhoneInTalkIcon from "@mui/icons-material/PhoneInTalk";
import EmailIcon from "@mui/icons-material/Email";
import { getSubscriptionDetails } from "@shared/tenant";
import { useAuth } from "@/contexts/AuthContext";

/**
 * Portail racine B2B multi-tenant (`/`).
 * Redirige automatiquement les utilisateurs déjà authentifiés vers leur établissement
 * et affiche une invite sobre sans exposer de liste de clients ni de tenant de démonstration.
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
        background: "radial-gradient(circle at 50% 30%, #f8fafc 0%, #e2e8f0 100%)",
        p: 2,
      }}
    >
      <Container maxWidth="sm">
        <Paper
          elevation={4}
          sx={{
            p: { xs: 3.5, sm: 5 },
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
              mb: 2.5,
            }}
          >
            <LockOutlinedIcon sx={{ fontSize: 30 }} />
          </Box>

          <Typography variant="h5" fontWeight={800} color="#0f172a" gutterBottom>
            Accès réservé par établissement
          </Typography>

          <Typography variant="body2" color="text.secondary" sx={{ mb: 3, lineHeight: 1.7 }}>
            Chaque établissement dispose de sa propre adresse d&apos;accès sécurisée. Veuillez
            utiliser le lien privé communiqué par votre administrateur ou contacter votre
            responsable technique pour obtenir un lien d&apos;accès valide.
          </Typography>

          <Divider sx={{ my: 2.5 }} />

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
      </Container>
    </Box>
  );
}
