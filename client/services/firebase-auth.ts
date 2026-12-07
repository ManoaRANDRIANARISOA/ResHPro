import { 
  getAuth, 
  signInWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  User as FirebaseUser,
  IdTokenResult
} from "firebase/auth";
import { app } from "./firebase";
import { useEffect, useState } from "react";
import { Role, normalizeRole } from "@/hooks/useRBAC";

export const auth = getAuth(app);

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL?: string | null;
  tenantId: string | null;
  role: Role | null;
  superAdmin: boolean;
  statut?: string;
}

/**
 * Extracts custom claims from a Firebase user
 */
export async function getAuthUser(user: FirebaseUser | null, forceRefresh: boolean = false): Promise<AuthUser | null> {
  if (!user) return null;
  
  try {
    const tokenResult: IdTokenResult = await user.getIdTokenResult(forceRefresh);
    const claims = tokenResult.claims;
    
    return {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName || user.email?.split('@')[0] || "Utilisateur",
      photoURL: user.photoURL || null,
      tenantId: (claims.tenantId as string) || null,
      role: claims.role ? normalizeRole(claims.role as string) : null,
      superAdmin: !!claims.superAdmin
    };
  } catch (error) {
    console.error("Failed to get custom claims", error);
    // Retry once without forcing network refresh so transient connectivity drops
    // do not clear tenantId and trigger an unintended logout.
    if (forceRefresh) {
      try {
        const cachedResult: IdTokenResult = await user.getIdTokenResult(false);
        const claims = cachedResult.claims;
        return {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName || user.email?.split('@')[0] || "Utilisateur",
          photoURL: user.photoURL || null,
          tenantId: (claims.tenantId as string) || null,
          role: claims.role ? normalizeRole(claims.role as string) : null,
          superAdmin: !!claims.superAdmin
        };
      } catch {
        // Ignore fallback failure
      }
    }
    return {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName || user.email?.split('@')[0] || "Utilisateur",
      photoURL: user.photoURL || null,
      tenantId: null,
      role: null,
      superAdmin: false
    };
  }
}

/**
 * Hook to manage Firebase Auth state
 */
export function useFirebaseAuth() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setUser(null);
        setLoading(false);
        return;
      }
      const authUser = await getAuthUser(firebaseUser);
      setUser((prev) => {
        // Preserve existing claims for the same uid if a transient token read failed
        if (prev && prev.uid === firebaseUser.uid && authUser && !authUser.tenantId && prev.tenantId) {
          return {
            ...authUser,
            tenantId: prev.tenantId,
            role: authUser.role || prev.role,
            superAdmin: authUser.superAdmin || prev.superAdmin,
          };
        }
        return authUser;
      });
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  return { user, loading, auth };
}

export { signInWithEmailAndPassword, signOut };
