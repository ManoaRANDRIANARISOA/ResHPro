import { useState } from "react";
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
  Grid,
  Link,
} from "@mui/material";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import PhoneInTalkIcon from "@mui/icons-material/PhoneInTalk";
import EmailIcon from "@mui/icons-material/Email";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import { getSubscriptionDetails } from "@shared/tenant";
import { useAuth } from "@/contexts/AuthContext";

const MISSI_HOME_URL = "https://missi-innovation.web.app/";
const MISSI_HOTELLERIE_URL = "https://missi-innovation.web.app/hotellerie/resipro";
const MISSI_DEMO_VISUELLE_URL =
  "https://missi-innovation.web.app/hotellerie/presentation-visuelle";
const RESIPRO_PREVIEW_IMAGE =
  "https://missi-innovation.web.app/assets/img/resipro_01_dashboard.webp";

const HIGHLIGHTS = [
  {
    title: "Hébergement",
    detail: "Planning visuel des chambres sans surbooking",
  },
  {
    title: "Restauration & Bar",
    detail: "Caisse tactile & transfert direct sur note de chambre",
  },
  {
    title: "Gestion & Légal",
    detail: "Stocks, fiches techniques, RH & factures NIF/STAT",
  },
] as const;

/**
 * Portail racine B2B multi-tenant (`/`).
 * Redirige automatiquement les utilisateurs déjà authentifiés vers leur établissement
 * et présente l'accès privé par lien d'établissement ainsi que l'offre ResiPro par Missi Innovation,
 * sans exposer de liste de clients ni de tenant de démonstration.
 */
export default function TenantAccessPortal() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const { contactCommercial } = getSubscriptionDetails(undefined);
  const [previewFailed, setPreviewFailed] = useState(false);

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
          bgcolor: "#F8F5F0",
          p: 2,
        }}
      >
        <CircularProgress size={34} sx={{ color: "#7B533E" }} />
        <Typography variant="body2" sx={{ color: "#624D42", fontWeight: 500 }}>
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
        flexDirection: "column",
        bgcolor: "#F8F5F0",
        color: "#3B2820",
      }}
    >
      {/* Barre de marque sobre */}
      <Box
        component="header"
        sx={{
          borderBottom: "1px solid #E5DDD3",
          bgcolor: "#FFFFFF",
          py: 1.75,
        }}
      >
        <Container maxWidth="lg">
          <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
            <Stack direction="row" alignItems="baseline" spacing={1.25}>
              <Typography
                variant="h6"
                sx={{
                  fontWeight: 800,
                  letterSpacing: "-0.02em",
                  color: "#3B2820",
                }}
              >
                ResiPro
              </Typography>
              <Typography
                variant="caption"
                sx={{
                  color: "#7B533E",
                  fontWeight: 600,
                  letterSpacing: "0.02em",
                }}
              >
                par Missi Innovation
              </Typography>
            </Stack>

            <Link
              href={MISSI_HOTELLERIE_URL}
              target="_blank"
              rel="noopener noreferrer"
              underline="hover"
              sx={{
                display: "inline-flex",
                alignItems: "center",
                gap: 0.5,
                fontSize: "0.85rem",
                fontWeight: 600,
                color: "#5C3C2B",
              }}
            >
              Pôle Hôtellerie &amp; Restauration
              <OpenInNewIcon sx={{ fontSize: 15 }} />
            </Link>
          </Stack>
        </Container>
      </Box>

      {/* Contenu principal 2 colonnes */}
      <Box
        component="main"
        sx={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          py: { xs: 4, md: 6 },
        }}
      >
        <Container maxWidth="lg">
          <Grid container spacing={3.5} alignItems="stretch">
            {/* Colonne gauche : Accès client privé */}
            <Grid item xs={12} md={5}>
              <Paper
                elevation={0}
                sx={{
                  height: "100%",
                  p: { xs: 3, sm: 4 },
                  borderRadius: 3,
                  bgcolor: "#FFFFFF",
                  border: "1px solid #DFD5C9",
                  boxShadow: "0 10px 30px -12px rgba(59, 40, 32, 0.08)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                }}
              >
                <Box>
                  <Box
                    sx={{
                      width: 48,
                      height: 48,
                      borderRadius: 2.5,
                      bgcolor: "#EFE6DB",
                      color: "#7B533E",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      mb: 2.5,
                    }}
                  >
                    <LockOutlinedIcon sx={{ fontSize: 24 }} />
                  </Box>

                  <Typography
                    variant="overline"
                    sx={{
                      color: "#7B533E",
                      fontWeight: 700,
                      letterSpacing: "0.08em",
                      display: "block",
                      mb: 0.5,
                    }}
                  >
                    Espace Clients
                  </Typography>

                  <Typography
                    variant="h5"
                    sx={{
                      fontWeight: 800,
                      color: "#3B2820",
                      lineHeight: 1.25,
                      mb: 1.5,
                    }}
                  >
                    Accès réservé par établissement
                  </Typography>

                  <Typography
                    variant="body2"
                    sx={{
                      color: "#624D42",
                      lineHeight: 1.7,
                    }}
                  >
                    Chaque établissement dispose de sa propre adresse sécurisée. Veuillez ouvrir le
                    lien privé communiqué par votre administrateur pour accéder à votre espace de
                    travail.
                  </Typography>
                </Box>

                <Box sx={{ mt: 3.5 }}>
                  <Divider sx={{ borderColor: "#EDE6DD", mb: 2.5 }} />

                  <Typography
                    variant="body2"
                    sx={{ color: "#3B2820", fontWeight: 700, mb: 1.5 }}
                  >
                    Lien perdu ou besoin d&apos;assistance ?
                  </Typography>

                  <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25}>
                    <Button
                      variant="contained"
                      startIcon={<PhoneInTalkIcon />}
                      href={`tel:${contactCommercial.telephone.replace(/\s+/g, "")}`}
                      sx={{
                        bgcolor: "#7B533E",
                        color: "#FFFFFF",
                        fontWeight: 700,
                        textTransform: "none",
                        borderRadius: 2,
                        whiteSpace: "nowrap",
                        py: 1,
                        px: 2,
                        boxShadow: "none",
                        "&:hover": { bgcolor: "#5C3C2B", boxShadow: "none" },
                      }}
                    >
                      {contactCommercial.telephone}
                    </Button>
                    <Button
                      variant="outlined"
                      startIcon={<EmailIcon />}
                      href={`mailto:${contactCommercial.email}?subject=${encodeURIComponent("Demande d'accès établissement ResiPro")}`}
                      sx={{
                        borderColor: "#D8CBB8",
                        color: "#3B2820",
                        fontWeight: 600,
                        textTransform: "none",
                        borderRadius: 2,
                        py: 1,
                        px: 2,
                        "&:hover": {
                          borderColor: "#7B533E",
                          bgcolor: "#FBF8F3",
                        },
                      }}
                    >
                      Contacter le support
                    </Button>
                  </Stack>
                </Box>
              </Paper>
            </Grid>

            {/* Colonne droite : Vitrine Missi Innovation — Pôle Hôtellerie & Restauration */}
            <Grid item xs={12} md={7}>
              <Paper
                elevation={0}
                sx={{
                  height: "100%",
                  p: { xs: 3, sm: 4 },
                  borderRadius: 3,
                  bgcolor: "#EFE6DB",
                  border: "1px solid #D8CBB8",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                }}
              >
                <Box>
                  <Typography
                    variant="overline"
                    sx={{
                      color: "#5C3C2B",
                      fontWeight: 700,
                      letterSpacing: "0.08em",
                      display: "block",
                      mb: 0.75,
                    }}
                  >
                    Missi Innovation • Pôle Hôtellerie &amp; Restauration
                  </Typography>

                  <Typography
                    variant="h4"
                    sx={{
                      fontWeight: 800,
                      color: "#3B2820",
                      lineHeight: 1.2,
                      fontSize: { xs: "1.45rem", sm: "1.75rem" },
                      mb: 1.25,
                    }}
                  >
                    Équipez votre hôtel, lodge ou restaurant avec ResiPro Suite
                  </Typography>

                  <Typography
                    variant="body2"
                    sx={{
                      color: "#574339",
                      lineHeight: 1.65,
                      mb: 2.5,
                    }}
                  >
                    Centralisez réservations, salle restaurant, économat et facturation conforme
                    NIF/STAT dans un outil fiable — amorti dès la première nuitée louée par mois.
                  </Typography>

                  {!previewFailed && (
                    <Box
                      component="a"
                      href={MISSI_DEMO_VISUELLE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      sx={{
                        display: "block",
                        mb: 2.5,
                        borderRadius: 2,
                        overflow: "hidden",
                        border: "1px solid #D8CBB8",
                        bgcolor: "#FFFFFF",
                        boxShadow: "0 8px 20px -10px rgba(59, 40, 32, 0.22)",
                        transition: "transform 160ms ease",
                        "&:hover": { transform: "translateY(-2px)" },
                      }}
                    >
                      <Box
                        component="img"
                        src={RESIPRO_PREVIEW_IMAGE}
                        alt="Aperçu du tableau de bord ResiPro Suite — Missi Innovation"
                        onError={() => setPreviewFailed(true)}
                        sx={{
                          display: "block",
                          width: "100%",
                          height: { xs: 170, sm: 210 },
                          objectFit: "cover",
                          objectPosition: "top center",
                        }}
                      />
                    </Box>
                  )}

                  <Grid container spacing={1.5} sx={{ mb: 2.5 }}>
                    {HIGHLIGHTS.map((item) => (
                      <Grid item xs={12} sm={4} key={item.title}>
                        <Box
                          sx={{
                            p: 1.5,
                            height: "100%",
                            borderRadius: 2,
                            bgcolor: "#FBF9F6",
                            border: "1px solid #E2D6C8",
                            borderTop: "3px solid #4A5D4E",
                          }}
                        >
                          <Typography
                            variant="subtitle2"
                            sx={{ fontWeight: 700, color: "#3B2820", mb: 0.25 }}
                          >
                            {item.title}
                          </Typography>
                          <Typography
                            variant="caption"
                            sx={{ color: "#624D42", lineHeight: 1.45, display: "block" }}
                          >
                            {item.detail}
                          </Typography>
                        </Box>
                      </Grid>
                    ))}
                  </Grid>
                </Box>

                <Stack
                  direction={{ xs: "column", sm: "row" }}
                  spacing={1.25}
                  alignItems={{ xs: "stretch", sm: "center" }}
                >
                  <Button
                    variant="contained"
                    endIcon={<ArrowForwardIcon />}
                    href={MISSI_HOTELLERIE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    sx={{
                      bgcolor: "#3B2820",
                      color: "#FFFFFF",
                      fontWeight: 700,
                      textTransform: "none",
                      borderRadius: 2,
                      py: 1.1,
                      px: 2.5,
                      boxShadow: "none",
                      "&:hover": { bgcolor: "#261914", boxShadow: "none" },
                    }}
                  >
                    Découvrir le pôle Hôtellerie &amp; Resto
                  </Button>
                  <Button
                    variant="outlined"
                    endIcon={<OpenInNewIcon sx={{ fontSize: 16 }} />}
                    href={MISSI_DEMO_VISUELLE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    sx={{
                      borderColor: "#BFA995",
                      color: "#3B2820",
                      bgcolor: "#FBF9F6",
                      fontWeight: 600,
                      textTransform: "none",
                      borderRadius: 2,
                      py: 1.1,
                      px: 2,
                      "&:hover": {
                        borderColor: "#7B533E",
                        bgcolor: "#FFFFFF",
                      },
                    }}
                  >
                    Voir la présentation visuelle
                  </Button>
                </Stack>
              </Paper>
            </Grid>
          </Grid>
        </Container>
      </Box>

      {/* Pied de page discret */}
      <Box
        component="footer"
        sx={{
          borderTop: "1px solid #E5DDD3",
          py: 2,
          bgcolor: "#FBF9F6",
        }}
      >
        <Container maxWidth="lg">
          <Stack
            direction={{ xs: "column", sm: "row" }}
            justifyContent="space-between"
            alignItems="center"
            spacing={1}
          >
            <Typography variant="caption" sx={{ color: "#786357" }}>
              ResiPro Suite — Solution dédiée aux établissements d&apos;hébergement et de
              restauration
            </Typography>
            <Link
              href={MISSI_HOME_URL}
              target="_blank"
              rel="noopener noreferrer"
              underline="hover"
              sx={{ fontSize: "0.75rem", fontWeight: 600, color: "#7B533E" }}
            >
              Missi Innovation • missi-innovation.web.app
            </Link>
          </Stack>
        </Container>
      </Box>
    </Box>
  );
}
