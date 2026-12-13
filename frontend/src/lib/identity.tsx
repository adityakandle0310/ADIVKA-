"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { API_BASE, apiFetch, type LocalIdentity } from "./api";

interface IdentityContextValue {
  identities: LocalIdentity[];
  identity: LocalIdentity | null;
  isDevelopmentIdentity: boolean;
  selectIdentity: (id: string) => void;
  refreshIdentity: () => Promise<void>;
  logout: () => Promise<void>;
  loading: boolean;
  error: string | null;
}

const IdentityContext = createContext<IdentityContextValue | null>(null);

export function IdentityProvider({ children }: { children: ReactNode }) {
  const [identities, setIdentities] = useState<LocalIdentity[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [accountIdentity, setAccountIdentity] = useState<LocalIdentity | null>(null);
  const [isDevelopmentIdentity, setIsDevelopmentIdentity] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshIdentity = useCallback(async () => {
    const response = await fetch(`${API_BASE}/auth/me`, {
      credentials: "include",
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Could not load your account session.");
    const result = (await response.json()) as { user: LocalIdentity | null };
    setAccountIdentity(result.user);
  }, []);

  useEffect(() => {
    let active = true;
    async function loadIdentity(): Promise<void> {
      try {
        if (window.localStorage.getItem("adivka.accountSession") === "true") {
          const accountResponse = await fetch(`${API_BASE}/auth/me`, {
            credentials: "include",
            cache: "no-store",
          });
          if (!accountResponse.ok)
            throw new Error("Could not connect to the ADIVKA account service.");
          const result = (await accountResponse.json()) as { user: LocalIdentity | null };
          if (active) setAccountIdentity(result.user);
          return;
        }

        const response = await fetch(`${API_BASE}/auth/dev-users`, {
          credentials: "include",
          cache: "no-store",
        });
        if (response.ok) {
          const rows = (await response.json()) as LocalIdentity[];
          if (!active) return;
          setIsDevelopmentIdentity(true);
          setIdentities(rows);
          const saved = window.localStorage.getItem("adivka.devIdentity");
          const valid = rows.some((row) => row.id === saved);
          const initial = valid ? saved! : (rows.find((row) => row.role === "GUEST")?.id ?? "");
          if (initial) {
            setSelectedId(initial);
            window.localStorage.setItem("adivka.devIdentity", initial);
          }
          return;
        }

        const accountResponse = await fetch(`${API_BASE}/auth/me`, {
          credentials: "include",
          cache: "no-store",
        });
        if (!accountResponse.ok)
          throw new Error("Could not connect to the ADIVKA account service.");
        const result = (await accountResponse.json()) as { user: LocalIdentity | null };
        if (active) setAccountIdentity(result.user);
      } catch (reason: unknown) {
        if (active)
          setError(reason instanceof Error ? reason.message : "Could not load your account.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadIdentity();
    return () => {
      active = false;
    };
  }, []);

  const logout = useCallback(async () => {
    await apiFetch<void>("/auth/logout", { method: "POST" }, { identity: false });
    setAccountIdentity(null);
    setIsDevelopmentIdentity(false);
  }, []);

  const value = useMemo<IdentityContextValue>(
    () => ({
      identities,
      identity: isDevelopmentIdentity
        ? (identities.find((row) => row.id === selectedId) ?? null)
        : accountIdentity,
      isDevelopmentIdentity,
      selectIdentity: (id) => {
        if (!identities.some((row) => row.id === id)) return;
        window.localStorage.removeItem("adivka.accountSession");
        setSelectedId(id);
        window.localStorage.setItem("adivka.devIdentity", id);
      },
      refreshIdentity,
      logout,
      loading,
      error,
    }),
    [
      identities,
      selectedId,
      accountIdentity,
      isDevelopmentIdentity,
      refreshIdentity,
      logout,
      loading,
      error,
    ],
  );

  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>;
}

export function useIdentity(): IdentityContextValue {
  const value = useContext(IdentityContext);
  if (!value) throw new Error("useIdentity must be used inside IdentityProvider");
  return value;
}
