"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { apiErrorMessage, apiFetch } from "@/lib/api";

export function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await apiFetch(
        "/auth/recovery/complete",
        {
          method: "POST",
          body: JSON.stringify({ token, password }),
        },
        { identity: false },
      );
      setMessage("Your password was reset. Sign in with the new password.");
      setPassword("");
    } catch (reason: unknown) {
      setError(apiErrorMessage(reason, "This recovery link is invalid or expired."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="login-shell">
      <div className="login-card">
        <span className="eyebrow">Account recovery</span>
        <h1>Choose a new password.</h1>
        {token ? (
          <form className="auth-form" onSubmit={(event) => void submit(event)}>
            <label className="form-field">
              <span>New password</span>
              <input
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <small>Use at least 12 characters.</small>
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {message && (
              <p className="success-note" role="status">
                {message}
              </p>
            )}
            <button className="button button-primary" type="submit" disabled={busy}>
              {busy ? "Updating…" : "Reset password"}
            </button>
          </form>
        ) : (
          <p className="form-error" role="alert">
            This recovery link is missing its token.
          </p>
        )}
        <p>
          <Link href="/login">Return to sign in</Link>
        </p>
      </div>
    </section>
  );
}
