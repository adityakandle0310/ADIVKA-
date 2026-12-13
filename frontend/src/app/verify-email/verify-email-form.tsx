"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiErrorMessage, apiFetch } from "@/lib/api";
import { useIdentity } from "@/lib/identity";

export function VerifyEmailForm({ token }: { token: string }) {
  const { refreshIdentity } = useIdentity();
  const [message, setMessage] = useState(token ? "Verifying your email address…" : "");
  const [error, setError] = useState(token ? "" : "This verification link is missing its token.");

  useEffect(() => {
    let active = true;
    if (!token) return;

    void apiFetch<{ verified: boolean }>("/auth/email/verification/confirm", {
      method: "POST",
      body: JSON.stringify({ token }),
    })
      .then(async () => {
        await refreshIdentity();
        if (active) setMessage("Your email address is verified. You can continue to ADIVKA.");
      })
      .catch((reason: unknown) => {
        if (active) {
          setMessage("");
          setError(apiErrorMessage(reason, "This verification link is invalid or expired."));
        }
      });
    return () => {
      active = false;
    };
  }, [token, refreshIdentity]);

  return (
    <section className="login-shell">
      <div className="login-card">
        <span className="eyebrow">Email verification</span>
        <h1>Confirm your address.</h1>
        {message && (
          <p className="success-note" role="status">
            {message}
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="auth-mode-links">
          <Link href="/account/security">Account security</Link>
          <Link href="/">Return to ADIVKA</Link>
        </div>
      </div>
    </section>
  );
}
