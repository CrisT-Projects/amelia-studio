import Link from "next/link";
import { redirect } from "next/navigation";
import { Clock, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfile, getSiteSettings } from "@/lib/queries";
import { getRuntimeEnvInfo } from "@/lib/env";
import { resolveActiveThemeStudioConfig } from "@/lib/theme-studio";
import { formatTime12h, formatWorkingDaysSummary } from "@/lib/availability";
import { BrandMark } from "@/components/BrandMark";
import { LandingServicesCatalog } from "@/components/LandingServicesCatalog";
import { ModularLandingPage } from "@/components/ModularLandingPage";
import type { Service } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams?: Promise<{ preview?: string }>;
}) {
  const [{ profile }, settings, resolvedSearchParams] = await Promise.all([
    getCurrentUserAndProfile(),
    getSiteSettings(),
    searchParams ?? Promise.resolve({} as { preview?: string }),
  ]);

  const isPreview = resolvedSearchParams?.preview === "1";

  // Redirección inteligente si ya tiene sesión activa (salvo vista previa explícita ?preview=1)
  if (profile && !isPreview) {
    redirect(profile.role === "admin" ? "/admin" : "/reservar");
  }

  const supabase = await createClient();
  const { data: servicesData } = await supabase
    .from("services")
    .select("*")
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  const services = (servicesData ?? []) as Service[];
  const mainServices = services.filter((s) => s.category === "main");
  const addonServices = services.filter((s) => s.category === "addon");

  const { isDevEnvironment } = getRuntimeEnvInfo();
  const activeModularConfig = resolveActiveThemeStudioConfig(
    settings,
    isDevEnvironment
  );

  if (activeModularConfig) {
    return (
      <ModularLandingPage
        config={activeModularConfig}
        settings={settings}
        mainServices={mainServices}
        addonServices={addonServices}
      />
    );
  }

  const scheduleLabel = `${formatTime12h(settings.work_start_time)} – ${formatTime12h(
    settings.work_end_time
  )}`;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Subtle Caramel Top Ribbon */}
      <div className="h-1.5 w-full bg-gradient-to-r from-primary via-accent to-accent/70" />

      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-accent/20 bg-bg/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4">
          <BrandMark settings={settings} size="sm" />
          <Link
            href="/login"
            className="shrink-0 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-accent-fg shadow-sm transition hover:opacity-90 sm:px-5 sm:py-2.5 sm:text-sm"
          >
            Inicia sesión para reservar
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-accent/12 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-24 bottom-0 h-72 w-72 rounded-full bg-accent/10 blur-3xl"
          />

          <div className="relative mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:py-16">
            <div className="max-w-3xl space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-accent/35 bg-accent/10 px-4 py-1.5 text-xs font-semibold text-accent">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Reservas en línea · Confirmación al instante</span>
              </div>

              <h1 className="font-display text-4xl font-semibold tracking-tight text-fg sm:text-6xl leading-[1.06]">
                Elegancia en cada detalle,{" "}
                <span className="italic text-accent">tu cita en segundos.</span>
              </h1>

              <p className="max-w-xl text-base text-muted-fg leading-relaxed sm:text-lg">
                Explora nuestro catálogo de manicuría y diseños personalizados,
                elige el horario libre perfecto para ti y gestiona tus reservas
                desde cualquier dispositivo.
              </p>

              <div className="flex flex-wrap pt-1 text-xs sm:text-sm">
                <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/90 px-3.5 py-1.5 text-muted-fg">
                  <Clock className="h-3.5 w-3.5 text-accent sm:h-4 sm:w-4" />
                  <span>
                    {formatWorkingDaysSummary(settings.working_days)} ·{" "}
                    {scheduleLabel}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Live Services Catalog Preview (with sorting) */}
        <LandingServicesCatalog
          mainServices={mainServices}
          addonServices={addonServices}
          settings={settings}
        />
      </main>

      <footer className="border-t border-accent/20 bg-primary py-7 text-center text-xs text-primary-fg/80">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-center gap-2 px-4 sm:flex-row sm:gap-4">
          <span>
            <span className="text-accent font-semibold">✦</span> ©{" "}
            {new Date().getFullYear()} {settings.brand_name} · {settings.brand_tagline}
          </span>
          <span className="hidden sm:inline opacity-40">·</span>
          <Link
            href="/privacidad"
            className="underline underline-offset-4 hover:text-accent transition"
          >
            Política de privacidad
          </Link>
        </div>
      </footer>
    </div>
  );
}
