import Link from "next/link";
import { redirect } from "next/navigation";
import { Calendar, Clock, Sparkles, ArrowRight, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfile, getSiteSettings } from "@/lib/queries";
import { formatCurrency, formatDuration } from "@/lib/themes";
import { formatTime12h } from "@/lib/availability";
import { BrandMark } from "@/components/BrandMark";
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
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <BrandMark settings={settings} size="sm" />
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-fg transition hover:bg-surface-muted"
            >
              Iniciar sesión
            </Link>
            <Link
              href="/login?mode=signup"
              className="rounded-full bg-primary px-5 py-2 text-sm font-medium text-primary-fg shadow-sm transition hover:opacity-90"
            >
              Reservar cita
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-1.5 text-xs font-medium text-muted-fg">
                <Sparkles className="h-3.5 w-3.5 text-accent" />
                <span>Reservas en línea · Confirmación al instante</span>
              </div>

              <h1 className="font-display text-4xl font-semibold tracking-tight text-fg sm:text-6xl leading-[1.06]">
                Elegancia en cada detalle, tu cita en segundos.
              </h1>

              <p className="max-w-xl text-base text-muted-fg leading-relaxed sm:text-lg">
                Explora nuestro catálogo de manicuría y diseños personalizados,
                elige el horario libre perfecto para ti y gestiona tus reservas
                desde cualquier dispositivo.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-full bg-primary px-7 py-3.5 text-sm font-medium text-primary-fg shadow-md transition hover:opacity-90"
                >
                  Agendar mi cita ahora
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#catalogo"
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-6 py-3.5 text-sm font-medium text-fg transition hover:bg-surface-muted"
                >
                  Ver servicios y precios
                </a>
              </div>

              <div className="flex flex-wrap gap-6 pt-4 text-sm text-muted-fg">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-accent" />
                  <span>Horario: {scheduleLabel}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-accent" />
                  <span>Bloques cada {settings.slot_interval_minutes} min</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-accent" />
                  <span>Acceso con correo, Magic Link o Google</span>
                </div>
              </div>
            </div>

            {/* Brand Showcase Card */}
            <div className="lg:col-span-5">
              <div className="relative mx-auto max-w-sm rounded-3xl border border-border bg-surface p-6 shadow-xl">
                <div className="overflow-hidden rounded-2xl border border-border bg-surface-muted aspect-square">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={settings.logo_url || "/amelia-logo.jpg"}
                    alt={settings.brand_name}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="mt-5 text-center">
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
        </section>

        {/* Live Services Catalog Preview */}
        <section
          id="catalogo"
          className="border-t border-border/70 bg-surface/60 py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">
                  Catálogo en tiempo real
                </p>
                <h2 className="mt-1 font-display text-3xl font-semibold text-fg sm:text-4xl">
                  Nuestros Servicios
                </h2>
              </div>
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-fg underline underline-offset-4 hover:text-accent"
              >
                Iniciar sesión para reservar
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {mainServices.map((service) => (
                <div
                  key={service.id}
                  className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-5 shadow-xs transition hover:shadow-md"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold text-fg">{service.name}</h3>
                      <span className="shrink-0 rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium text-fg">
                        {formatDuration(service.duration_minutes)}
                      </span>
                    </div>
                    {service.description && (
                      <p className="mt-2 text-sm text-muted-fg leading-relaxed">
                        {service.description}
                      </p>
                    )}
                  </div>
                  <div className="mt-5 flex items-center justify-between border-t border-border/60 pt-4">
                    <span className="text-lg font-semibold text-fg">
                      {formatCurrency(
                        Number(service.price),
                        settings.currency_code,
                        settings.currency_locale
                      )}
                    </span>
                    <Link
                      href="/login"
                      className="text-xs font-medium uppercase tracking-wider text-accent hover:underline"
                    >
                      Reservar →
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            {addonServices.length > 0 && (
              <div className="mt-10">
                <h3 className="font-display text-2xl font-semibold text-fg">
                  Diseños y Adicionales
                </h3>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {addonServices.map((addon) => (
                    <div
                      key={addon.id}
                      className="rounded-xl border border-border bg-surface p-4"
                    >
                      <p className="font-medium text-sm text-fg">{addon.name}</p>
                      <div className="mt-2 flex items-center justify-between text-xs text-muted-fg">
                        <span>+{formatDuration(addon.duration_minutes)}</span>
                        <span className="font-semibold text-fg">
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

      <footer className="border-t border-border/70 py-6 text-center text-xs text-muted-fg">
        © {new Date().getFullYear()} {settings.brand_name} · {settings.brand_tagline}
      </footer>
    </div>
  );
}
