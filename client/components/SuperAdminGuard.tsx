import { FormEvent, ReactNode, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  IconButton,
  InputAdornment,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AdminPanelSettingsIcon from "@mui/icons-material/AdminPanelSettings";
import BlockIcon from "@mui/icons-material/Block";
import LogoutIcon from "@mui/icons-material/Logout";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { useAuth } from "@/contexts/AuthContext";
import type { AuthUser } from "@/services/firebase-auth";

export type SuperAdminGateState = "loading" | "login" | "forbidden" | "authorized";

export function resolveSuperAdminGateState(
  isLoading: boolean,
  isAuthenticated: boolean,
  user: Pick<AuthUser, "superAdmin"> | null | undefined
): SuperAdminGateState {
  if (isLoading) return "loading";
  if (!isAuthenticated || !user) return "login";
  if (user.superAdmin !== true) return "forbidden";
  return "authorized";
}

export function SuperAdminGuard({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, isLoading, login, logout } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const gateState = resolveSuperAdminGateState(isLoading, isAuthenticated, user);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setSubmitting(true);
    setLoginError(null);
    try {
      const ok = await login(email.trim(), password);
      if (!ok) {
        setLoginError("Identifiants invalides ou compte inaccessible.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (gateState === "loading") {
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
          Vérification des privilèges Super-Administrateur...
        </Typography>
      </Box>
    );
  }

  if (gateState === "login") {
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
        <Container maxWidth="xs">
          <Paper
            elevation={4}
            sx={{
              p: { xs: 3, sm: 4 },
              borderRadius: 4,
              bgcolor: "#ffffff",
              border: "1px solid #e2e8f0",
              boxShadow:
                "0 20px 25px -5px rgba(0, 0, 0, 0.08), 0 8px 10px -6px rgba(0, 0, 0, 0.04)",
            }}
          >
            <Stack alignItems="center" textAlign="center" mb={3}>
              <Box
                sx={{
                  width: 56,
                  height: 56,
                  borderRadius: "50%",
                  bgcolor: "#eef2ff",
                  color: "#4338ca",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  mb: 2,
                }}
              >
                <AdminPanelSettingsIcon sx={{ fontSize: 30 }} />
              </Box>
              <Typography variant="h5" fontWeight={800} color="#0f172a">
                Console Super-Admin
              </Typography>
              <Typography variant="body2" color="text.secondary" mt={0.5}>
                Authentification Super-Administrateur requise
              </Typography>
            </Stack>

            {loginError && (
              <Alert severity="error" sx={{ mb: 2.5, borderRadius: 2 }}>
                {loginError}
              </Alert>
            )}

            <Box component="form" onSubmit={handleSubmit}>
              <Stack spacing={2}>
                <TextField
                  label="Adresse email Super-Admin"
                  type="email"
                  fullWidth
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                />
                <TextField
                  label="Mot de passe"
                  type={showPassword ? "text" : "password"}
                  fullWidth
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          aria-label="Afficher ou masquer le mot de passe"
                          onClick={() => setShowPassword((v) => !v)}
                          edge="end"
                        >
                          {showPassword ? <VisibilityOff /> : <Visibility />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  fullWidth
                  disabled={submitting}
                  sx={{
                    bgcolor: "#3730a3",
                    fontWeight: 700,
                    textTransform: "none",
                    borderRadius: 2.5,
                    py: 1.2,
                    "&:hover": { bgcolor: "#312e81" },
                  }}
                >
                  {submitting ? "Connexion en cours..." : "Se connecter"}
                </Button>
              </Stack>
            </Box>
          </Paper>
        </Container>
      </Box>
    );
  }

  if (gateState === "forbidden") {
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
              border: "1px solid #fecaca",
              boxShadow:
                "0 20px 25px -5px rgba(0, 0, 0, 0.08), 0 8px 10px -6px rgba(0, 0, 0, 0.04)",
            }}
          >
            <Box
              sx={{
                width: 56,
                height: 56,
                borderRadius: "50%",
                bgcolor: "#fef2f2",
                color: "#dc2626",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                mx: "auto",
                mb: 2,
              }}
            >
              <BlockIcon sx={{ fontSize: 30 }} />
            </Box>
            <Typography variant="h5" fontWeight={800} color="#0f172a" gutterBottom>
              Accès refusé
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3, lineHeight: 1.7 }}>
              Cet espace d&apos;administration globale est strictement réservé aux comptes
              disposant des privilèges Super-Administrateur.
            </Typography>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} justifyContent="center">
              {user?.tenantId && (
                <Button
                  variant="contained"
                  startIcon={<ArrowBackIcon />}
                  onClick={() => navigate(`/${user.tenantId}/dashboard`, { replace: true })}
                  sx={{
                    bgcolor: "#2563eb",
                    fontWeight: 700,
                    textTransform: "none",
                    borderRadius: 2.5,
                  }}
                >
                  Retourner à mon établissement
                </Button>
              )}
              <Button
                variant="outlined"
                startIcon={<LogoutIcon />}
                onClick={() => void logout()}
                sx={{
                  borderColor: "#cbd5e1",
                  color: "#334155",
                  fontWeight: 700,
                  textTransform: "none",
                  borderRadius: 2.5,
                }}
              >
                Se déconnecter
              </Button>
            </Stack>
          </Paper>
        </Container>
      </Box>
    );
  }

  return <>{children}</>;
}
