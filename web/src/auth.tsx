import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "./account";
import { api, type User } from "./api";
import { clearKeys, loadKey } from "./keystore";

type AuthState = {
  user: User | null;
  /** This device's unlocked private key; null until the user unlocks it. */
  key: CryptoKey | null;
  loading: boolean;
  signedIn: (s: Session) => void;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  user: null,
  key: null,
  loading: true,
  signedIn: () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [key, setKey] = useState<CryptoKey | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const me = await api.me();
        setUser(me);
        if (me.public_key) setKey(await loadKey(me.id, me.public_key));
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const signedIn = (s: Session) => {
    setUser(s.user);
    setKey(s.key);
  };
  const signOut = async () => {
    await clearKeys();
    await api.logout().catch(() => {});
    setUser(null);
    setKey(null);
  };

  return <AuthContext.Provider value={{ user, key, loading, signedIn, signOut }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
