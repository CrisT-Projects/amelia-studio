import Link from "next/link";
import { redirect } from "next/navigation";
import { Calendar, Clock, Sparkles, ArrowRight, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfile, getSiteSettings } from "@/lib/queries";
import { formatCurrency, formatDuration } from "@/lib/themes";
import { formatTime12h, formatWorkingDaysSummary } from "@/lib/availability";
import { BrandMark } from "@/components/BrandMark";
import { MobileLandingNav } from "@/components/MobileLandingNav";
import type { Service } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [{ profile }, settings] = await Promise.all([
    getCurrentUserAndProfile(),
    getSiteSettings(),
  ]);

  // Redirección inteligente si ya tiene sesión activa
  if (profile) {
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

  const scheduleLabel = `${formatTime12h(settings.work_start_time)} – ${formatTime12h(
    settings.work_end_time
  )}`;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Subtle Caramel Top Ribbon */}
      <div className="h-1.5 w-full bg-gradient-to-r from-primary via-accent to-accent/70" />

      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-accent/20 bg-bg/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6 sm:py-4">
          <BrandMark settings={settings} size="sm" />
          <div className="hidden sm:flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-full border border-accent/35 bg-surface px-4 py-2 text-sm font-medium text-fg transition hover:border-accent hover:bg-accent/10"
            >
              Iniciar sesión
            </Link>
            <Link
              href="/login?mode=signup"
              className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-accent-fg shadow-sm transition hover:opacity-90"
            >
              Reservar cita
            </Link>
          </div>
          <MobileLandingNav />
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

          <div className="relative mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
            <div className="grid items-center gap-12 lg:grid-cols-12">
              <div className="lg:col-span-7 space-y-6">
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

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-2 rounded-full bg-accent px-7 py-3.5 text-sm font-semibold text-accent-fg shadow-md shadow-accent/25 transition hover:opacity-92"
                  >
                    Agendar mi cita ahora
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <a
                    href="#catalogo"
                    className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-surface px-6 py-3.5 text-sm font-medium text-fg transition hover:border-accent hover:bg-accent/10"
                  >
                    Ver servicios y precios
                  </a>
                </div>

                <div className="flex flex-wrap gap-2 pt-3 text-xs sm:gap-3 sm:pt-4 sm:text-sm">
                  <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/90 px-3.5 py-1.5 text-muted-fg">
                    <Clock className="h-3.5 w-3.5 text-accent sm:h-4 sm:w-4" />
                    <span>
                      {formatWorkingDaysSummary(settings.working_days)} ·{" "}
                      {scheduleLabel}
                    </span>
                  </div>
                  <div className="hidden sm:inline-flex items-center gap-2 rounded-full border border-border bg-surface/90 px-3.5 py-1.5 text-muted-fg">
                    <Calendar className="h-4 w-4 text-accent" />
                    <span>Bloques cada {settings.slot_interval_minutes} min</span>
                  </div>
                  <div className="hidden md:inline-flex items-center gap-2 rounded-full border border-border bg-surface/90 px-3.5 py-1.5 text-muted-fg">
                    <CheckCircle2 className="h-4 w-4 text-accent" />
                    <span>Correo, Magic Link o Google</span>
                  </div>
                </div>
              </div>

              {/* Brand Showcase Card with Caramel Framing */}
              <div className="lg:col-span-5">
                <div className="relative mx-auto max-w-sm">
                  <div
                    aria-hidden="true"
                    className="absolute -inset-2 rounded-[2rem] bg-gradient-to-br from-accent/35 via-accent/10 to-primary/15 blur-md"
                  />
                  <div className="relative rounded-3xl border border-accent/35 bg-surface p-6 shadow-xl">
                    <div className="overflow-hidden rounded-2xl border border-accent/25 bg-surface-muted aspect-square">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={settings.logo_url || "/amelia-logo.jpg"}
                        alt={settings.brand_name}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="mt-5 text-center">
                      <div className="mx-auto mb-3 h-0.5 w-12 rounded-full bg-accent" />
                      <p className="font-display text-2xl font-semibold tracking-[0.26em] uppercase text-fg">
                        {settings.brand_name}
                      </p>
                      <p className="mt-1 text-sm text-muted-fg">
                        {settings.brand_tagline}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Live Services Catalog Preview */}
        <section
          id="catalogo"
          className="border-t border-accent/20 bg-surface/70 py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-accent">
                  <span className="h-px w-6 bg-accent" />
                  Catálogo en tiempo real
                </p>
                <h2 className="mt-1.5 font-display text-3xl font-semibold text-fg sm:text-4xl">
                  Nuestros Servicios
                </h2>
              </div>
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-4 py-2 text-xs font-semibold text-accent transition hover:bg-accent hover:text-accent-fg self-start sm:self-auto"
              >
                Iniciar sesión para reservar
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {mainServices.map((service) => (
                <div
                  key={service.id}
                  className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-surface p-5 shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-accent/60 hover:shadow-lg"
                >
                  <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-accent/80 via-accent to-accent/30 opacity-75 transition group-hover:opacity-100" />
                  <div className="pt-1">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold text-fg group-hover:text-accent transition">
                        {service.name}
                      </h3>
                      <span className="shrink-0 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-xs font-semibold text-accent">
                        {formatDuration(service.duration_minutes)}
                      </span>
                    </div>
                    {service.description && (
                      <p className="mt-2.5 text-sm text-muted-fg leading-relaxed">
                        {service.description}
                      </p>
                    )}
                  </div>
                  <div className="mt-5 flex items-center justify-between border-t border-accent/15 pt-4">
                    <span className="font-display text-2xl font-semibold text-fg">
                      {formatCurrency(
                        Number(service.price),
                        settings.currency_code,
                        settings.currency_locale
                      )}
                    </span>
                    <Link
                      href="/login"
                      className="inline-flex items-center gap-1 rounded-full bg-accent/12 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-accent transition hover:bg-accent hover:text-accent-fg"
                    >
                      Reservar →
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            {addonServices.length > 0 && (
              <div className="mt-12 rounded-3xl border border-accent/25 bg-surface-muted/55 p-6 sm:p-8">
                <div className="flex items-center gap-3">
                  <span className="h-2.5 w-2.5 rounded-full bg-accent" />
                  <h3 className="font-display text-2xl font-semibold text-fg">
                    Diseños y Adicionales
                  </h3>
                </div>
                <div className="mt-5 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                  {addonServices.map((addon) => (
                    <div
                      key={addon.id}
                      className="rounded-xl border border-accent/25 bg-surface p-4 shadow-2xs transition hover:border-accent"
                    >
                      <p className="font-semibold text-sm text-fg">
                        {addon.name}
                      </p>
                      <div className="mt-3 flex items-center justify-between text-xs">
                        <span className="rounded-full bg-accent/10 px-2 py-0.5 font-medium text-accent">
                          +{formatDuration(addon.duration_minutes)}
                        </span>
                        <span className="text-sm font-semibold text-fg">
                          {formatCurrency(
                            Number(addon.price),
                            settings.currency_code,
                            settings.currency_locale
                          )}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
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
