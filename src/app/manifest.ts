import type { MetadataRoute } from "next";
import { getSiteSettings } from "@/lib/queries";
import { resolveThemeVariables } from "@/lib/themes";
import { getRuntimeEnvInfo } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const settings = await getSiteSettings();
  const vars = resolveThemeVariables(settings);
  const { isDevEnvironment } = getRuntimeEnvInfo();
  const shortBase = settings.brand_name || "AMELIA";

  return {
    name: isDevEnvironment
      ? `DEV - ${settings.brand_name} · ${settings.brand_tagline}`
      : `${settings.brand_name} · ${settings.brand_tagline}`,
    short_name: isDevEnvironment ? `DEV-${shortBase}` : shortBase,
    description: `Agenda tus citas en ${settings.brand_name}. ${settings.brand_tagline}`,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: vars["--bg"] || "#F6EFE7",
    theme_color: vars["--primary"] || "#1C1410",
    lang: "es",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
