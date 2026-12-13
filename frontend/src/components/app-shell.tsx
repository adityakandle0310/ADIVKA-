"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useIdentity } from "@/lib/identity";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { identities, identity, isDevelopmentIdentity, selectIdentity, logout, loading, error } =
    useIdentity();
  const links = [
    { href: "/search", label: "Explore" },
    ...(identity?.role === "GUEST"
      ? [
          { href: "/account/bookings", label: "My stays" },
          { href: "/account/favourites", label: "Saved" },
        ]
      : []),
    ...(identity?.role === "OWNER" ? [{ href: "/owner", label: "Owner studio" }] : []),
    ...(identity?.role === "ADMIN" || identity?.role === "SUPPORT"
      ? [{ href: "/admin", label: "Operations" }]
      : []),
    ...(identity
      ? [
          { href: "/account/notifications", label: "Notifications" },
          { href: "/support", label: "Support" },
        ]
      : []),
    ...(identity && !isDevelopmentIdentity
      ? [{ href: "/account/security", label: "Account" }]
      : []),
  ];

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" href="/" aria-label="ADIVKA home">
            <span className="brand-mark">A</span>
            <span>
              adivka<span className="brand-dot">.</span>
            </span>
          </Link>
          <nav className="main-nav" aria-label="Main navigation">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={pathname === link.href ? "nav-link active" : "nav-link"}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="identity-area">
            {loading ? (
              <span className="muted small">Connecting local API…</span>
            ) : isDevelopmentIdentity && identities.length > 0 ? (
              <label className="identity-select-label">
                <span className="sr-only">Local development identity</span>
                <select
                  value={identity?.id ?? ""}
                  onChange={(event) => selectIdentity(event.target.value)}
                  aria-label="Local development identity"
                >
                  {identities.map((row) => (
                    <option value={row.id} key={row.id}>
                      {row.name} · {row.role.toLowerCase()}
                    </option>
                  ))}
                </select>
              </label>
            ) : identity ? (
              <div className="identity-actions">
                <span className="muted small">
                  {identity.displayName ?? identity.name ?? identity.email ?? "Signed in"}
                </span>
                <button
                  className="button button-outline button-small"
                  type="button"
                  onClick={() => void logout()}
                >
                  Sign out
                </button>
              </div>
            ) : (
              <Link className="button button-outline button-small" href="/login">
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>
      {error && (
        <div className="dev-banner" role="status">
          {error}
        </div>
      )}
      <main>{children}</main>
      <footer className="site-footer">
        <div>
          <Link className="brand footer-brand" href="/">
            <span className="brand-mark">A</span>
            <span>
              adivka<span className="brand-dot">.</span>
            </span>
          </Link>
          <p>Considered stays. Thoughtful journeys.</p>
        </div>
        <div className="footer-links">
          <Link href="/support">Help & support</Link>
          <Link href="/owner">List your property</Link>
        </div>
        <span className="muted small">© {new Date().getFullYear()} ADIVKA</span>
      </footer>
    </>
  );
}
