"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { API_BASE, type LocalIdentity } from "./api";

interface IdentityContextValue {
  identities: LocalIdentity[];
  identity: LocalIdentity | null;
  selectIdentity: (id: string) => void;
  loading: boolean;
  error: string | null;
}

const IdentityContext = createContext<IdentityContextValue | null>(null);

export function IdentityProvider({ children }: { children: ReactNode }) {
  const [identities, setIdentities] = useState<LocalIdentity[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/auth/dev-users`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok)
          throw new Error(
            "Local identity selection is unavailable. Configure an approved authentication provider before production use.",
          );
        return response.json() as Promise<LocalIdentity[]>;
      })
      .then((rows) => {
        if (!active) return;
        setIdentities(rows);
        const saved = window.localStorage.getItem("adivka.devIdentity");
        const valid = rows.some((row) => row.id === saved);
        const initial = valid ? saved! : (rows.find((row) => row.role === "GUEST")?.id ?? "");
        if (initial) {
          setSelectedId(initial);
          window.localStorage.setItem("adivka.devIdentity", initial);
        }
      })
      .catch((reason: unknown) => {
        if (active)
          setError(reason instanceof Error ? reason.message : "Could not load local identities.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo<IdentityContextValue>(
    () => ({
      identities,
      identity: identities.find((row) => row.id === selectedId) ?? null,
      selectIdentity: (id) => {
        if (!identities.some((row) => row.id === id)) return;
        setSelectedId(id);
        window.localStorage.setItem("adivka.devIdentity", id);
      },
      loading,
      error,
    }),
    [identities, selectedId, loading, error],
  );

  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>;
}

export function useIdentity(): IdentityContextValue {
  const value = useContext(IdentityContext);
  if (!value) throw new Error("useIdentity must be used inside IdentityProvider");
  return value;
}
