"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { apiFetch, apiErrorMessage } from "@/lib/api";

type AuthMode = "login" | "register" | "recovery";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (mode === "recovery") {
        const result = await apiFetch<{ message: string }>(
          "/auth/recovery/request",
          { method: "POST", body: JSON.stringify({ email }) },
          { identity: false },
        );
        setMessage(result.message);
        return;
      }

      if (mode === "register") {
        await apiFetch(
          "/auth/register",
          {
            method: "POST",
            body: JSON.stringify({ email, password, displayName, phone: phone || undefined }),
          },
          { identity: false },
        );
        router.push("/account/security");
        return;
      }

      const result = await apiFetch<{ user: { emailVerifiedAt: string | null } }>(
        "/auth/login",
        { method: "POST", body: JSON.stringify({ email, password }) },
        { identity: false },
      );
      router.push(result.user.emailVerifiedAt ? "/" : "/account/security");
    } catch (reason: unknown) {
      setError(apiErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function resendVerification(): Promise<void> {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await apiFetch<{ sent: boolean }>(
        "/auth/email/verification/request",
        { method: "POST" },
        { identity: false },
      );
      setMessage(
        result.sent ? "A new verification link was sent." : "Email delivery is not configured yet.",
      );
    } catch (reason: unknown) {
      setError(apiErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="login-shell">
      <div className="login-card">
        <span className="eyebrow">Your ADIVKA account</span>
        <h1>
          {mode === "register"
            ? "Create your account."
            : mode === "recovery"
              ? "Recover access."
              : "Welcome back."}
        </h1>
        <p>
          {mode === "register"
            ? "Create a guest account to save stays and manage bookings."
            : mode === "recovery"
              ? "We’ll send recovery instructions if an account matches that address."
              : "Sign in to manage your stays, support requests, or property workspace."}
        </p>

        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          {mode === "register" && (
            <label className="form-field">
              <span>Name</span>
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                autoComplete="name"
                required
              />
            </label>
          )}
          <label className="form-field">
            <span>Email</span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          {mode === "register" && (
            <label className="form-field">
              <span>Phone (optional, international format)</span>
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="+919876543210"
                autoComplete="tel"
              />
            </label>
          )}
          {mode !== "recovery" && (
            <label className="form-field">
              <span>Password</span>
              <input
                type="password"
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={mode === "register" ? 12 : 1}
                maxLength={128}
                required
              />
              {mode === "register" && <small>Use at least 12 characters.</small>}
            </label>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="form-success" role="status">
              {message}
            </p>
          )}
          <button className="button button-primary auth-submit" type="submit" disabled={busy}>
            {busy
              ? "Please wait…"
              : mode === "register"
                ? "Create account"
                : mode === "recovery"
                  ? "Send recovery link"
                  : "Sign in"}
          </button>
        </form>

        {mode === "register" && message && (
          <div className="auth-secondary-actions">
            <button
              className="button button-outline"
              type="button"
              disabled={busy}
              onClick={() => void resendVerification()}
            >
              Resend verification link
            </button>
            <Link href="/account/security" className="button button-outline">
              Account security
            </Link>
          </div>
        )}
        <div className="auth-mode-links">
          {mode !== "login" && (
            <button type="button" onClick={() => setMode("login")}>
              Sign in
            </button>
          )}
          {mode !== "register" && (
            <button type="button" onClick={() => setMode("register")}>
              Create an account
            </button>
          )}
          {mode !== "recovery" && (
            <button type="button" onClick={() => setMode("recovery")}>
              Forgot password?
            </button>
          )}
        </div>
        <p className="muted small">
          Local development can still use the seeded identities in the page header. Production
          requests use the signed-in account session.
        </p>
      </div>
    </section>
  );
}
