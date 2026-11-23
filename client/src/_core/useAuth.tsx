import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { SessionUser } from "@shared/types";

// Local-only auth seam. Credentials and the active session stay in this browser;
// auth pages never call the API, so an HTML hosting error cannot break sign-in.
interface AuthContextValue {
  user: SessionUser | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string, name?: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("quran-local-session");
      if (raw) setUser(JSON.parse(raw) as SessionUser);
    } catch {
      localStorage.removeItem("quran-local-session");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      login: async (email, password) => {
        const accounts = readLocalAccounts();
        const account = accounts[email.toLowerCase()];
        if (!account || account.password !== password) throw new Error("ای میل یا پاس ورڈ درست نہیں۔");
        saveLocalSession(account.user);
        setUser(account.user);
      },
      signup: async (email, password, name) => {
        const normalizedEmail = email.toLowerCase();
        const accounts = readLocalAccounts();
        if (accounts[normalizedEmail]) throw new Error("اس ای میل سے پہلے ہی اکاؤنٹ موجود ہے۔");
        const account = {
          password,
          user: { id: `local-${crypto.randomUUID()}`, email: normalizedEmail, name: name ?? null, role: "user" as const },
        };
        accounts[normalizedEmail] = account;
        localStorage.setItem("quran-local-accounts", JSON.stringify(accounts));
        saveLocalSession(account.user);
        setUser(account.user);
      },
      logout: async () => {
        localStorage.removeItem("quran-local-session");
        setUser(null);
      },
    }),
    [user, isLoading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

type LocalAccount = { password: string; user: SessionUser };
function readLocalAccounts(): Record<string, LocalAccount> {
  try { return JSON.parse(localStorage.getItem("quran-local-accounts") || "{}"); }
  catch { return {}; }
}
function saveLocalSession(user: SessionUser) {
  localStorage.setItem("quran-local-session", JSON.stringify(user));
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>");
  return ctx;
}
