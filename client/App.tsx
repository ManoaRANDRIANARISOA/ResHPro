import "./global.css";

import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useParams } from "react-router-dom";
import NotFound from "./pages/NotFound";
import TenantAccessPortal from "./pages/TenantAccessPortal";
import { ThemeProvider, CssBaseline, createTheme } from "@mui/material";
import { theme as defaultTheme } from "@/theme/mui";
import { AppLayout } from "@/layout/AppLayout";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { TenantProvider, useTenant } from "@/contexts/TenantContext";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import RestoPlan from "@/pages/restaurant/Plan";
import RestoMenu from "@/pages/restaurant/Menu";
import FichesTechniques from "@/pages/restaurant/FichesTechniques";
import StockDashboard from "@/pages/stock/Dashboard";
import RestoEvenements from "@/pages/restaurant/Evenements";
import AnalyseEcarts from "@/pages/restaurant/AnalyseEcarts";
import Placeholder from "@/components/Placeholder";
import GestionChambres from "@/pages/hebergement/GestionChambres";
import HebergementClients from "@/pages/hebergement/Clients";
import HebergementStock from "@/pages/hebergement/Stock";
import HebergementTarifs from "@/pages/hebergement/Tarifs";
import Financier from "@/pages/Financier";
import RapportsFinanciers from "@/pages/financier/RapportsFinanciers";
import AdminPage from "@/pages/Admin";
import RestoStock from "@/pages/restaurant/Stock";
import RouteGuard from "@/components/RouteGuard";
import SuperAdminDashboard from "@/pages/superadmin/Dashboard";
import { SuperAdminGuard } from "@/components/SuperAdminGuard";
import RHPage from "@/pages/rh";
import { SubscriptionBlockedScreen } from "@/components/SubscriptionBlockedScreen";
import { getSubscriptionDetails } from "@shared/tenant";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 3 * 60 * 1000,
      gcTime: 15 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

import { Component, ErrorInfo, ReactNode, useEffect, useState } from "react";

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMessage: error?.message || "Erreur inattendue" };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Unhandled UI error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
          <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-lg p-6 text-center space-y-4">
            <h2 className="text-lg font-bold text-slate-900">Une erreur d'affichage est survenue</h2>
            <p className="text-sm text-slate-600">
              Votre session est toujours active. Cliquez ci-dessous pour rétablir l'affichage sans perdre votre connexion.
            </p>
            {this.state.errorMessage && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2 break-words">
                {this.state.errorMessage}
              </p>
            )}
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: "" })}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 transition-colors"
            >
              Rétablir l'écran
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const { tenantId, publicConfig, config } = useTenant();
  const [superAdminBypassed, setSuperAdminBypassed] = useState(false);

  useEffect(() => {
    if (!isLoading && tenantId && user && !user.superAdmin && user.tenantId && user.tenantId !== tenantId) {
      logout();
    }
  }, [isLoading, user, tenantId, logout]);

  if (isLoading) {
    return <div>Chargement...</div>;
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="login" replace />;
  }

  if (!user.superAdmin && tenantId && user.tenantId && user.tenantId !== tenantId) {
    return <Navigate to="login" replace state={{ error: "Votre compte n'est pas rattaché à cet établissement. Veuillez vérifier le lien ou contacter votre administrateur." }} />;
  }

  // Vérification du cycle de vie et auto-restriction d'abonnement
  const sub = config?.subscription || publicConfig?.subscription;
  const subDetails = getSubscriptionDetails(sub);

  if (subDetails.isBlocked && !(user.superAdmin && superAdminBypassed)) {
    return (
      <SubscriptionBlockedScreen
        onBypass={user.superAdmin ? () => setSuperAdminBypassed(true) : undefined}
      />
    );
  }

  return <>{children}</>;
}

function AuthenticatedTenantRoutes() {
  return (
    <AppLayout>
      <Routes>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />

        <Route path="hebergement" element={<Navigate to="gestion" replace />} />
        <Route path="hebergement/gestion" element={
          <RouteGuard allowed={["admin","direction","resp_hebergement","reception","economat","dircom"]}><GestionChambres /></RouteGuard>
        } />
        <Route path="hebergement/clients" element={
          <RouteGuard allowed={["admin","direction","resp_hebergement","reception","economat","dircom"]}><HebergementClients /></RouteGuard>
        } />
        <Route path="hebergement/stock" element={
          <RouteGuard allowed={["admin","direction","resp_hebergement","economat"]}><HebergementStock /></RouteGuard>
        } />
        <Route path="hebergement/tarifs" element={
          <RouteGuard allowed={["admin","direction","resp_hebergement"]}><HebergementTarifs /></RouteGuard>
        } />

        <Route path="resto" element={<Navigate to="plan" replace />} />
        <Route path="resto/plan" element={
          <RouteGuard allowed={["admin","direction","resp_resto","chef_salle","serveur","cuisine","bar","comptoir","reception"]}><RestoPlan /></RouteGuard>
        } />
        <Route path="resto/menu" element={
          <RouteGuard allowed={["admin","direction","resp_resto","chef_salle","serveur","cuisine","bar","comptoir"]}><RestoMenu /></RouteGuard>
        } />
        <Route path="resto/fiches-techniques" element={
          <RouteGuard allowed={["admin","direction","resp_resto","chef_salle","cuisine"]}><FichesTechniques /></RouteGuard>
        } />
        <Route path="resto/stock" element={
          <RouteGuard allowed={["admin","direction","resp_resto","economat","cuisine","bar","comptoir"]}><RestoStock /></RouteGuard>
        } />
        <Route path="stock" element={<Navigate to="dashboard" replace />} />
        <Route path="stock/dashboard" element={
          <RouteGuard allowed={["admin","direction","resp_resto","resp_hebergement","economat"]}><StockDashboard /></RouteGuard>
        } />
        <Route path="resto/evenements" element={
          <RouteGuard allowed={["admin","direction","resp_resto","chef_salle","serveur","cuisine","bar","comptoir"]}><RestoEvenements /></RouteGuard>
        } />
        <Route path="resto/ecarts" element={
          <RouteGuard allowed={["admin","direction","resp_resto","economat"]}><AnalyseEcarts /></RouteGuard>
        } />

        <Route path="financier" element={
          <RouteGuard allowed={["admin","direction","comptable","comptoir","reception","resp_hebergement","resp_resto","dircom"]}><Financier /></RouteGuard>
        } />
        <Route path="financier/rapports" element={
          <RouteGuard allowed={["admin","direction","comptable","resp_hebergement","resp_resto"]}><RapportsFinanciers /></RouteGuard>
        } />
        <Route path="rh" element={
          <RouteGuard allowed={["admin","direction","comptable","resp_hebergement","resp_resto"]}><RHPage /></RouteGuard>
        } />
        <Route path="admin" element={
          <RouteGuard allowed={["admin"]}><AdminPage /></RouteGuard>
        } />
        <Route path="parametres" element={<Placeholder title="Paramètres" />} />

        <Route path="*" element={<NotFound />} />
      </Routes>
    </AppLayout>
  );
}

function DynamicThemeProvider({ children }: { children: React.ReactNode }) {
  const { publicConfig } = useTenant();
  
  // Disabled dynamic theme overriding for now as requested
  const dynamicTheme = defaultTheme;

  return (
    <ThemeProvider theme={dynamicTheme}>
      {children}
    </ThemeProvider>
  );
}

function TenantGuard({ children }: { children: React.ReactNode }) {
  const { isLoading, error } = useTenant();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary mx-auto mb-4"></div>
          <h2 className="text-lg font-medium text-gray-700">Chargement de l'établissement...</h2>
        </div>
      </div>
    );
  }

  if (error) {
    return <NotFound message="L'établissement que vous essayez d'accéder n'existe pas ou l'URL est incorrecte." />;
  }

  return <>{children}</>;
}

function TenantRoutes() {
  return (
    <TenantGuard>
      <DynamicThemeProvider>
        <Routes>
          <Route path="login" element={<Login />} />
          <Route path="*" element={
            <AppErrorBoundary>
              <AuthGuard>
                <AuthenticatedTenantRoutes />
              </AuthGuard>
            </AppErrorBoundary>
          } />
        </Routes>
      </DynamicThemeProvider>
    </TenantGuard>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <CssBaseline />
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Route super-admin protégée par privilèges superAdmin */}
          <Route
            path="/superadmin/*"
            element={
              <SuperAdminGuard>
                <SuperAdminDashboard />
              </SuperAdminGuard>
            }
          />
          
          {/* Routes avec tenant */}
          <Route path="/:tenantId/*" element={
            <TenantProvider>
              <TenantRoutes />
            </TenantProvider>
          } />
          
          {/* Portail racine multi-tenant et routes inexistantes -> 404 */}
          <Route path="/" element={<TenantAccessPortal />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  </QueryClientProvider>
);

createRoot(document.getElementById("root")!).render(<App />);
