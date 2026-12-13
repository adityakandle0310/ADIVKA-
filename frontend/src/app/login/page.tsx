import Link from "next/link";

export default function LoginPage() {
  return (
    <section className="login-shell">
      <div className="login-card">
        <span className="eyebrow">Your ADIVKA account</span>
        <h1>Welcome back.</h1>
        <p>
          Production sign-in and registration are not enabled because the authentication provider is
          still awaiting approval. During local development, choose one of the seeded identities
          from the menu in the page header.
        </p>
        <div className="badge-row">
          <span className="status-pill">Local development only</span>
          <span className="status-pill inactive">No production auth</span>
        </div>
        <p>
          Guest, owner, and administrator access is determined by the API from the selected local
          account. This selector is disabled in production.
        </p>
        <Link href="/" className="button button-primary">
          Return home
        </Link>
      </div>
    </section>
  );
}
