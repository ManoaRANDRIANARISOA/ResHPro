import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  PropsWithChildren,
} from "react";
import { useParams } from "react-router-dom";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { TenantConfig, TenantPublicConfig } from "@shared/tenant";

interface TenantContextType {
  tenantId: string | null;
  publicConfig: TenantPublicConfig | null;
  config: TenantConfig | null;
  logo: string;
  isLoading: boolean;
  error: Error | null;
  refreshConfig: () => Promise<void>;
}

const TenantContext = createContext<TenantContextType | null>(null);

export function TenantProvider({ children }: PropsWithChildren) {
  const { tenantId } = useParams<{ tenantId: string }>();
  const { user } = useAuth();
  const [publicConfig, setPublicConfig] = useState<TenantPublicConfig | null>(null);
  const [config, setConfig] = useState<TenantConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const loadTenant = useCallback(async () => {
    if (!tenantId) {
      setPublicConfig(null);
      setConfig(null);
      setIsLoading(false);
      return { publicConfig: null, config: null };
    }

    setIsLoading(true);
    setError(null);

    try {
      const publicDoc = await getDoc(doc(db, `tenants/${tenantId}/publicConfig/main`));
      let nextPublic: TenantPublicConfig | null = null;
      let nextError: Error | null = null;
      if (publicDoc.exists()) {
        nextPublic = publicDoc.data() as TenantPublicConfig;
      } else {
        nextPublic = {
          nom: "Établissement inconnu",
          logoUrl: "",
          theme: { primary: "#000", secondary: "#333", gradient: "" },
        };
        nextError = new Error("Établissement introuvable");
      }

      let nextConfig: TenantConfig | null = null;
      try {
        const configDoc = await getDoc(doc(db, `tenants/${tenantId}/config/main`));
        if (configDoc.exists()) {
          nextConfig = configDoc.data() as TenantConfig;
        }
      } catch (e: unknown) {
        const code =
          typeof e === "object" && e !== null && "code" in e
            ? (e as { code?: string }).code
            : undefined;
        if (code !== "permission-denied") {
          console.error("Erreur chargement config:", e);
        }
      }

      return { nextPublic, nextConfig, nextError };
    } catch (err: unknown) {
      console.error("Erreur chargement publicConfig:", err);
      return {
        nextPublic: null,
        nextConfig: null,
        nextError: err instanceof Error ? err : new Error("Erreur chargement locataire"),
      };
    }
  }, [tenantId]);

  useEffect(() => {
    let cancelled = false;
    // Réinitialiser immédiatement lors d'un changement de locataire (E04)
    setPublicConfig(null);
    setConfig(null);
    setError(null);

    (async () => {
      const result = await loadTenant();
      if (cancelled || !result) return;
      if ("nextPublic" in result) {
        setPublicConfig(result.nextPublic ?? null);
        setConfig(result.nextConfig ?? null);
        setError(result.nextError ?? null);
      }
      setIsLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [tenantId, user?.uid, loadTenant]);

  const refreshConfig = useCallback(async () => {
    const result = await loadTenant();
    if (result && "nextPublic" in result) {
      setPublicConfig(result.nextPublic ?? null);
      setConfig(result.nextConfig ?? null);
      setError(result.nextError ?? null);
    }
    setIsLoading(false);
  }, [loadTenant]);

  const logo =
    tenantId === "okalodge"
      ? "/assets/logo-oka.jpeg?v=1"
      : publicConfig?.logoUrl || "/assets/default-logo.jpg";

  useEffect(() => {
    const title = publicConfig?.nom
      ? `${publicConfig.nom} — ResiPro`
      : "ResiPro — Logiciel Hôtellerie & Restauration";
    document.title = title;

    let link: HTMLLinkElement | null = document.querySelector("link[rel~='icon']");
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.getElementsByTagName("head")[0].appendChild(link);
    }
    link.href = logo;
  }, [publicConfig, logo]);

  return (
    <TenantContext.Provider
      value={{
        tenantId: tenantId || null,
        publicConfig,
        config,
        logo,
        isLoading,
        error,
        refreshConfig,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
}

export function useTenant() {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error("useTenant doit être utilisé à l'intérieur d'un TenantProvider");
  }
  return context;
}
