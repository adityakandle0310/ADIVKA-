import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { IdentityProvider } from "@/lib/identity";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ADIVKA — Considered stays", template: "%s · ADIVKA" },
  description: "Find considered stays from independent hotels and thoughtful hosts across India.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <IdentityProvider>
          <AppShell>{children}</AppShell>
        </IdentityProvider>
      </body>
    </html>
  );
}
