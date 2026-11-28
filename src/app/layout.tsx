import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { getSiteSettings } from "@/lib/queries";
import { resolveThemeVariables } from "@/lib/themes";
import { VisitTracker } from "@/components/VisitTracker";
import { SessionPersistenceGuard } from "@/components/SessionPersistenceGuard";
import "./globals.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  return {
    title: `${settings.brand_name} · ${settings.brand_tagline}`,
    description: `Agenda tu cita en ${settings.brand_name}. ${settings.brand_tagline}`,
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const settings = await getSiteSettings();
  const themeVars = resolveThemeVariables(settings);

  return (
    <html lang="es" style={themeVars as CSSProperties}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className="min-h-screen bg-bg text-fg antialiased selection:bg-accent/25">
        <SessionPersistenceGuard />
        <VisitTracker />
        {children}
      </body>
    </html>
  );
}
