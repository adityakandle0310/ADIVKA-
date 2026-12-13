"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { apiErrorMessage, apiFetch } from "@/lib/api";
import { useIdentity } from "@/lib/identity";

export default function AccountSecurityPage() {
  const { identity, loading, refreshIdentity } = useIdentity();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function resendEmail(): Promise<void> {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await apiFetch<{ sent: boolean }>("/auth/email/verification/request", {
        method: "POST",
      });
      setMessage(
        result.sent ? "A new verification link was sent." : "Email delivery is not configured yet.",
      );
    } catch (reason: unknown) {
      setError(apiErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function requestPhoneCode(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await apiFetch<{ challengeId: string }>("/auth/phone/verification/request", {
        method: "POST",
        body: JSON.stringify({ phone }),
      });
      setChallengeId(result.challengeId);
      setMessage("A verification code was sent to that phone number.");
    } catch (reason: unknown) {
      setError(apiErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function confirmPhone(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await apiFetch("/auth/phone/verification/confirm", {
        method: "POST",
        body: JSON.stringify({ challengeId, code }),
      });
      await refreshIdentity();
      setChallengeId("");
      setCode("");
      setMessage("Your phone number is verified.");
    } catch (reason: unknown) {
      setError(apiErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="loading-state">Loading account…</div>;
  if (!identity) {
    return (
      <section className="login-shell">
        <div className="login-card">
          <h1>Sign in to manage security.</h1>
          <p>Your verification and recovery settings are available after you sign in.</p>
          <Link className="button button-primary" href="/login">
            Sign in
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="page-wrap page-narrow">
      <div className="page-heading">
        <span className="eyebrow">Account</span>
        <h1>Security and contact details</h1>
        <p>
          Verify the email address and phone number used for account recovery and booking updates.
        </p>
      </div>

      <div className="stack">
        <section className="form-card security-card">
          <div>
            <h2>Email address</h2>
            <p>{identity.email ?? "No email address is associated with this account."}</p>
          </div>
          <span className={`status-pill ${identity.emailVerifiedAt ? "" : "pending"}`}>
            {identity.emailVerifiedAt ? "Verified" : "Not verified"}
          </span>
          {!identity.emailVerifiedAt && (
            <button
              className="button button-outline"
              type="button"
              onClick={() => void resendEmail()}
              disabled={busy}
            >
              Send verification link
            </button>
          )}
        </section>

        <section className="form-card">
          <div className="security-heading">
            <div>
              <h2>Phone number</h2>
              <p>{identity.phone ?? "Add a phone number to verify it for your account."}</p>
            </div>
            <span className={`status-pill ${identity.phoneVerifiedAt ? "" : "pending"}`}>
              {identity.phoneVerifiedAt ? "Verified" : "Not verified"}
            </span>
          </div>
          {!identity.emailVerifiedAt ? (
            <p className="inline-note">
              Verify your email before adding or verifying a phone number.
            </p>
          ) : challengeId ? (
            <form className="auth-form" onSubmit={(event) => void confirmPhone(event)}>
              <label className="form-field">
                <span>Six-digit code</span>
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  required
                />
              </label>
              <button className="button button-primary" type="submit" disabled={busy}>
                Verify phone
              </button>
            </form>
          ) : (
            <form className="auth-form" onSubmit={(event) => void requestPhoneCode(event)}>
              <label className="form-field">
                <span>Phone number in international format</span>
                <input
                  type="tel"
                  autoComplete="tel"
                  placeholder="+919876543210"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  required
                />
              </label>
              <button className="button button-outline" type="submit" disabled={busy}>
                Send verification code
              </button>
            </form>
          )}
        </section>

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
      </div>
    </section>
  );
}
