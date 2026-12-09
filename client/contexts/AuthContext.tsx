import {
  createContext,
  useContext,
  PropsWithChildren,
  useEffect,
  useState,
  useMemo,
  useCallback,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useFirebaseAuth,
  signInWithEmailAndPassword,
  signOut,
  AuthUser,
  auth,
} from "@/services/firebase-auth";
import { normalizeRole } from "@/hooks/useRBAC";
import { db } from "@/services/firebase";
import {
  collection,
  query,
  where,
  onSnapshot,
  terminate,
  clearIndexedDbPersistence,
} from "firebase/firestore";

interface AuthContextType {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function resolveLoginRedirectUrl(pathname?: string): string {
  const path =
    pathname ??
    (typeof window !== "undefined" ? window.location.pathname : "");
  if (!path) return "/";
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "superadmin") {
    return "/superadmin";
  }
  if (parts.length > 0 && parts[0] !== "login") {
    return `/${parts[0]}/login`;
  }
  return "/";
}

export function AuthProvider({ children }: PropsWithChildren) {
  const { user: rawUser, loading: authLoading } = useFirebaseAuth();
  const [syncedUser, setSyncedUser] = useState<AuthUser | null>(null);
  const queryClient = useQueryClient();

  const logout = useCallback(async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Logout signOut failed", error);
    } finally {
      setSyncedUser(null);
      queryClient.clear();
      try {
        await terminate(db);
        await clearIndexedDbPersistence(db);
      } catch (persistErr) {
        console.warn("Nettoyage IndexedDB Firestore:", persistErr);
      }
      if (typeof window !== "undefined") {
        window.location.assign(resolveLoginRedirectUrl());
      }
    }
  }, [queryClient]);

  // Initialiser ou réinitialiser syncedUser proprement à chaque changement d'UID (E04)
  useEffect(() => {
    if (rawUser) {
      setSyncedUser((prev) => {
        if (!prev || prev.uid !== rawUser.uid) {
          return rawUser;
        }
        return {
          ...rawUser,
          tenantId: rawUser.tenantId || prev.tenantId,
          superAdmin: rawUser.superAdmin || prev.superAdmin,
          role: prev.role || rawUser.role,
          displayName: prev.displayName || rawUser.displayName,
        };
      });
    } else {
      setSyncedUser(null);
    }
  }, [rawUser]);

  // Synchronisation en temps réel avec tenants/{tenantId}/utilisateurs + auto-logout si désactivé
  useEffect(() => {
    if (!rawUser || !rawUser.email) return;

    let tenant = rawUser.tenantId;
    if (!tenant && typeof window !== "undefined") {
      const parts = window.location.pathname.split("/").filter(Boolean);
      if (parts.length > 0 && parts[0] !== "superadmin" && parts[0] !== "login") {
        tenant = parts[0];
      }
    }

    if (!tenant) return;

    const email = rawUser.email.toLowerCase().trim();
    const collRef = collection(db, `tenants/${tenant}/utilisateurs`);
    const q = query(collRef, where("login", "==", email));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (!snapshot.empty) {
          const docData = snapshot.docs[0].data() as {
            role?: string;
            nom?: string;
            statut?: string;
          };
          const userStatut = docData.statut || "Actif";

          if (userStatut === "Inactif" || userStatut === "Suspendu") {
            console.warn("Compte désactivé/suspendu détecté — déconnexion immédiate.");
            void logout();
            return;
          }

          setSyncedUser((prev) => {
            const base = prev && prev.uid === rawUser.uid ? prev : rawUser;
            const nextRole = docData.role ? normalizeRole(docData.role) : base.role;
            return {
              ...base,
              role: nextRole,
              displayName: docData.nom || base.displayName,
              statut: userStatut,
            };
          });
        }
      },
      (err) => {
        console.warn("Écoute profil Firestore utilisateurs:", err.message);
      }
    );

    return () => unsubscribe();
  }, [rawUser?.uid, rawUser?.email, rawUser?.tenantId, logout]);

  const activeUser = syncedUser || rawUser;

  const login = useCallback(async (email: string, password: string): Promise<boolean> => {
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      if (cred.user) {
        await cred.user.getIdTokenResult(true);
      }
      return true;
    } catch (error) {
      console.error("Login failed", error);
      return false;
    }
  }, []);

  const contextValue = useMemo(
    () => ({
      user: activeUser,
      isAuthenticated: !!activeUser,
      isLoading: authLoading,
      login,
      logout,
    }),
    [activeUser, authLoading, login, logout]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth doit être utilisé dans un AuthProvider");
  }
  return context;
}
