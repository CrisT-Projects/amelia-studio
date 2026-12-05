import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import { getSiteSettings } from "@/lib/queries";
import { resolveThemeVariables } from "@/lib/themes";
import { getRuntimeEnvInfo } from "@/lib/env";
import { VisitTracker } from "@/components/VisitTracker";
import { SessionPersistenceGuard } from "@/components/SessionPersistenceGuard";
import { SeasonalOverlay } from "@/components/SeasonalOverlay";
import { PwaInstallPrompt } from "@/components/PwaInstallPrompt";
import { DevEnvironmentBanner } from "@/components/DevEnvironmentBanner";
import "./globals.css";

export const dynamic = "force-dynamic";

export const viewport: Viewport = {
  themeColor: "#1C1410",
  width: "device-width",
  initialScale: 1,
};

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  const { isDevEnvironment } = getRuntimeEnvInfo();
  const devPrefix = isDevEnvironment ? "[DEV] " : "";
  const appShortName = settings.brand_name || "AMELIA";

  return {
    title: `${devPrefix}${settings.brand_name} · ${settings.brand_tagline}`,
    description: `Agenda tu cita en ${settings.brand_name}. ${settings.brand_tagline}`,
    manifest: "/manifest.webmanifest",
    appleWebApp: {
      capable: true,
      title: isDevEnvironment ? `DEV-${appShortName}` : appShortName,
      statusBarStyle: "default",
    },
    icons: {
      icon: [
        { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const settings = await getSiteSettings();
  const themeVars = resolveThemeVariables(settings);
  const uiRadius = settings.border_radius ?? "soft";
  const { isDevEnvironment, branchName } = getRuntimeEnvInfo();

  return (
    <html
      lang="es"
      data-ui-radius={uiRadius}
      style={themeVars as CSSProperties}
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=DM+Sans:wght@400;500;600;700&family=Inter:wght@400;500;600;700&family=Montserrat:wght@400;500;600;700&family=Playfair+Display:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Prata&display=swap"
        />
      </head>
      <body className="min-h-screen bg-bg text-fg antialiased selection:bg-accent/25">
        {isDevEnvironment && <DevEnvironmentBanner branchName={branchName} />}
        <SessionPersistenceGuard />
        <VisitTracker />
        <SeasonalOverlay
          seasonalTheme={settings.seasonal_theme}
          bannerText={settings.seasonal_banner_text}
          bannerEnabled={settings.seasonal_banner_enabled ?? true}
          bannerBg={settings.seasonal_banner_bg}
          bannerTextColor={settings.seasonal_banner_text_color}
          intensity={settings.seasonal_intensity ?? "subtle"}
          startDate={settings.seasonal_start_date}
          endDate={settings.seasonal_end_date}
          studioTimezone={settings.studio_timezone || "America/Bogota"}
        />
        {children}
        <PwaInstallPrompt brandName={settings.brand_name} />
      </body>
    </html>
  );
}
