import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck,
  Clock,
  ExternalLink,
  Instagram,
  MapPin,
  MessageCircle,
  Phone,
  Share2,
  Sparkles,
  Star,
} from "lucide-react";
import {
  WEEKDAYS_ES,
  formatTime12h,
  formatWorkingDaysSummary,
} from "@/lib/availability";
import { formatCurrency, formatDuration } from "@/lib/themes";
import { sortServicesList } from "@/lib/service-sort";
import type { Service, SiteSettings } from "@/lib/types";
import type {
  LandingSectionConfig,
  ThemeStudioConfig,
} from "@/lib/theme-studio";

interface ModularLandingPageProps {
  config: ThemeStudioConfig;
  settings: SiteSettings;
  mainServices: Service[];
  addonServices: Service[];
}

export function ModularLandingPage({
  config,
  settings,
  mainServices,
  addonServices,
}: ModularLandingPageProps) {
  const sortMode = settings.service_sort_mode ?? "price_desc";
  const sortedMain = sortServicesList(mainServices, sortMode);
  const sortedAddons = sortServicesList(addonServices, sortMode);

  const scheduleLabel = `${formatTime12h(settings.work_start_time)} – ${formatTime12h(
    settings.work_end_time
  )}`;
  const workingDaysSet = new Set(
    Array.isArray(settings.working_days) && settings.working_days.length > 0
      ? settings.working_days
      : [1, 2, 3, 4, 5, 6]
  );

  const brandName = config.brand.name || settings.brand_name || "AMELIA";
  const brandTagline = config.brand.tagline || settings.brand_tagline || "";
  const logoUrl = config.brand.logoUrl || settings.logo_url || "/amelia-logo.jpg";

  const logoRadiusClass =
    config.brand.logoShape === "circle"
      ? "rounded-full"
      : config.brand.logoShape === "square"
      ? "rounded-lg"
      : "rounded-2xl";

  const cardPadClass =
    config.components.cardPadding === "compact"
      ? "p-4"
      : config.components.cardPadding === "spacious"
      ? "p-5 sm:p-7"
      : "p-4 sm:p-6";

  const btnSizeClass =
    config.components.buttonSize === "sm"
      ? "px-3.5 py-2 text-xs"
      : config.components.buttonSize === "lg"
      ? "px-6 py-3.5 text-sm sm:text-base"
      : "px-4 py-2.5 text-xs sm:px-5 sm:py-3 sm:text-sm";

  const hoverClass =
    config.components.hoverEffect === "none"
      ? ""
      : config.components.hoverEffect === "lift"
      ? "transition duration-200 hover:-translate-y-1 hover:shadow-lg"
      : "transition duration-200 hover:-translate-y-0.5 hover:border-accent/55";

  const visibleSections = config.sections.filter((s) => s.visible);

  function renderSection(section: LandingSectionConfig) {
    switch (section.type) {
      case "announcement": {
        if (!section.title && !section.accentBadge) return null;
        const isSolid = section.variant === "solid";
        return (
          <div
            key={section.id}
            style={
              isSolid
                ? {
                    backgroundColor: "var(--primary)",
                    color: "var(--primary-fg)",
                  }
                : undefined
            }
            className={
              isSolid
                ? "px-3 py-2 text-center text-xs font-medium"
                : "border-b border-border/80 bg-surface-muted/70 px-3 py-2 text-center text-xs text-fg"
            }
          >
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-2">
              {section.accentBadge && (
                <span
                  className={
                    isSolid
                      ? "rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent-fg"
                      : "rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary-fg"
                  }
                >
                  {section.accentBadge}
                </span>
              )}
              <span className="leading-snug">{section.title}</span>
            </div>
          </div>
        );
      }

      case "header": {
        const isCentered = section.variant === "centered";
        const headerTitle = section.title || brandName;
        const headerSubtitle = section.subtitle || brandTagline;
        const ctaText = section.ctaLabel || "Reservar cita";

        return (
          <header
            key={section.id}
            style={{
              backgroundColor: "color-mix(in srgb, var(--header-bg) 92%, transparent)",
              color: "var(--header-text)",
            }}
            className="sticky top-0 z-30 border-b border-border/80 backdrop-blur-md"
          >
            <div
              className={`mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6 sm:py-4 ${
                isCentered
                  ? "flex-col justify-center text-center sm:flex-row sm:justify-between sm:text-left"
                  : "justify-between"
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className={`h-10 w-10 sm:h-11 sm:w-11 shrink-0 overflow-hidden border border-border bg-surface-muted shadow-2xs ${logoRadiusClass}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={logoUrl}
                    alt={`Logo de ${headerTitle}`}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-lg sm:text-xl font-semibold uppercase tracking-[0.2em] leading-none truncate">
                    {headerTitle}
                  </p>
                  {config.brand.showTaglineInHeader && headerSubtitle && (
                    <p className="mt-1 hidden text-xs text-muted-fg truncate sm:block">
                      {headerSubtitle}
                    </p>
                  )}
                </div>
              </div>

              <Link
                href="/login"
                style={{ borderRadius: "var(--ui-btn-radius)" }}
                className="modular-btn shrink-0 inline-flex items-center gap-1.5 bg-primary px-3.5 py-2 text-xs font-semibold text-primary-fg shadow-xs transition hover:opacity-90 sm:px-5 sm:py-2.5 sm:text-sm"
              >
                <span className="sm:hidden">Reservar</span>
                <span className="hidden sm:inline">{ctaText}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </header>
        );
      }

      case "hero": {
        const isSplit = section.variant === "split";
        const isMinimal = section.variant === "minimal";
        const isCentered = section.variant === "centered";
        const heroTitle =
          section.title || "Elegancia en cada detalle, tu cita en segundos.";
        const heroSubtitle =
          section.subtitle ||
          "Explora nuestro catálogo de manicuría y diseños personalizados y reserva en segundos.";
        const ctaText = section.ctaLabel || "Reservar ahora";

        return (
          <section
            key={section.id}
            className={`relative overflow-hidden ${
              isMinimal ? "py-10 sm:py-14" : "py-10 sm:py-16 lg:py-20"
            }`}
          >
            {/* Subtle Organic Aura */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 sm:h-96 sm:w-96 rounded-full bg-accent/12 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-24 bottom-0 h-64 w-64 sm:h-80 sm:w-80 rounded-full bg-primary/8 blur-3xl"
            />

            <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
              <div
                className={
                  isSplit
                    ? "grid items-center gap-8 lg:grid-cols-12 lg:gap-10"
                    : isCentered
                    ? "mx-auto max-w-3xl text-center"
                    : "max-w-3xl"
                }
              >
                <div
                  className={`min-w-0 space-y-5 ${
                    isSplit ? "lg:col-span-7" : ""
                  }`}
                >
                  {section.accentBadge && (
                    <div
                      className={`inline-flex max-w-full items-center gap-2 rounded-full border border-accent/30 bg-surface/90 px-3.5 py-1.5 text-xs font-medium text-accent shadow-2xs ${
                        isCentered ? "mx-auto" : ""
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{section.accentBadge}</span>
                    </div>
                  )}

                  <h1
                    style={{ fontWeight: "var(--ui-heading-weight)" }}
                    className="font-display text-3xl leading-[1.1] tracking-tight text-fg sm:text-5xl lg:text-[3.45rem] break-words"
                  >
                    {heroTitle}
                  </h1>

                  {heroSubtitle && (
                    <p
                      className={`text-sm sm:text-base lg:text-lg text-muted-fg leading-relaxed ${
                        isCentered ? "mx-auto max-w-2xl" : "max-w-xl"
                      }`}
                    >
                      {heroSubtitle}
                    </p>
                  )}

                  <div
                    className={`flex flex-col gap-3 pt-2 sm:flex-row sm:flex-wrap sm:items-center ${
                      isCentered ? "sm:justify-center" : ""
                    }`}
                  >
                    <Link
                      href="/login"
                      style={{ borderRadius: "var(--ui-btn-radius)" }}
                      className={`modular-btn inline-flex items-center justify-center gap-2 bg-primary font-semibold text-primary-fg shadow-sm transition hover:opacity-92 ${btnSizeClass}`}
                    >
                      <CalendarCheck className="h-4 w-4" />
                      <span>{ctaText}</span>
                    </Link>

                    <a
                      href="#servicios"
                      style={{ borderRadius: "var(--ui-btn-radius)" }}
                      className={`modular-btn inline-flex items-center justify-center gap-2 border border-border bg-surface font-medium text-fg transition hover:border-accent/60 hover:bg-surface-muted/60 ${btnSizeClass}`}
                    >
                      Ver servicios ({sortedMain.length})
                    </a>
                  </div>

                  {/* Quick Live Schedule Pill */}
                  <div
                    className={`flex flex-wrap pt-1 text-xs ${
                      isCentered ? "justify-center" : ""
                    }`}
                  >
                    <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-surface/85 px-3.5 py-1.5 text-muted-fg">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-accent" />
                      <span className="truncate">
                        {formatWorkingDaysSummary(settings.working_days)} ·{" "}
                        {scheduleLabel}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Split Variant Visual Card */}
                {isSplit && (
                  <div className="lg:col-span-5 min-w-0">
                    {config.brand.heroImageUrl ? (
                      <div className="modular-card overflow-hidden border border-border bg-surface">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={config.brand.heroImageUrl}
                          alt={brandName}
                          className="aspect-[4/3] w-full object-cover sm:aspect-[4/4]"
                        />
                      </div>
                    ) : (
                      <div
                        className={`modular-card relative overflow-hidden border border-border bg-surface ${cardPadClass}`}
                      >
                        <div className="flex items-center gap-3.5 border-b border-border/70 pb-4">
                          <div
                            className={`h-14 w-14 shrink-0 overflow-hidden border border-border bg-surface-muted ${logoRadiusClass}`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={logoUrl}
                              alt={brandName}
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
                              Estudio Boutique
                            </p>
                            <p className="font-display text-2xl font-medium text-fg truncate">
                              {brandName}
                            </p>
                            {brandTagline && (
                              <p className="text-xs text-muted-fg truncate">
                                {brandTagline}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Featured Services Mini Preview */}
                        <div className="mt-4 space-y-2.5">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-fg">
                            Destacados del catálogo
                          </p>
                          {sortedMain.slice(0, 3).map((svc) => (
                            <div
                              key={svc.id}
                              className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-bg/70 px-3.5 py-2.5"
                            >
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-medium text-fg leading-snug line-clamp-2">
                                  {svc.name}
                                </p>
                                <p className="text-[11px] text-muted-fg">
                                  {formatDuration(svc.duration_minutes)}
                                </p>
                              </div>
                              <span className="shrink-0 font-display text-sm sm:text-base font-semibold text-primary">
                                {formatCurrency(
                                  Number(svc.price),
                                  settings.currency_code,
                                  settings.currency_locale
                                )}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="mt-4 flex items-center justify-between gap-2 pt-3 border-t border-border/70 text-xs text-muted-fg">
                          <span>Confirmación instantánea</span>
                          <Link
                            href="/login"
                            className="inline-flex items-center gap-1 font-semibold text-primary hover:text-accent transition"
                          >
                            Agendar
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>
        );
      }

      case "services": {
        const isList = section.variant === "list";
        const ctaLabel = section.ctaLabel || "Agendar";

        return (
          <section
            key={section.id}
            id="servicios"
            className="border-t border-border/70 bg-surface/55 py-12 sm:py-16"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0">
                  {section.accentBadge && (
                    <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
                      <span className="h-px w-5 bg-accent" />
                      {section.accentBadge}
                    </p>
                  )}
                  <h2
                    style={{ fontWeight: "var(--ui-heading-weight)" }}
                    className="mt-1 font-display text-2xl sm:text-4xl text-fg"
                  >
                    {section.title || "Nuestros Servicios"}
                  </h2>
                  {section.subtitle && (
                    <p className="mt-1.5 max-w-xl text-sm text-muted-fg">
                      {section.subtitle}
                    </p>
                  )}
                </div>
              </div>

              {isList ? (
                <div className="mt-7 divide-y divide-border/80 modular-card overflow-hidden border border-border bg-surface">
                  {sortedMain.map((service) => (
                    <div
                      key={service.id}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6 sm:py-5 transition hover:bg-bg/45"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-base text-fg break-words">
                            {service.name}
                          </h3>
                          <span className="inline-flex items-center gap-1 rounded-full border border-accent/25 bg-accent/10 px-2.5 py-0.5 text-[11px] font-medium text-accent">
                            <Clock className="h-3 w-3" />
                            {formatDuration(service.duration_minutes)}
                          </span>
                        </div>
                        {service.description && (
                          <p className="text-xs sm:text-sm text-muted-fg leading-relaxed break-words">
                            {service.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-4 pt-1 sm:justify-end sm:pt-0 shrink-0">
                        <span className="font-display text-xl sm:text-2xl font-semibold text-fg">
                          {formatCurrency(
                            Number(service.price),
                            settings.currency_code,
                            settings.currency_locale
                          )}
                        </span>
                        <Link
                          href="/login"
                          style={{ borderRadius: "var(--ui-btn-radius)" }}
                          className="modular-btn inline-flex items-center gap-1.5 border border-primary/20 bg-primary/8 px-3.5 py-2 text-xs font-semibold text-primary transition hover:bg-primary hover:text-primary-fg"
                        >
                          {ctaLabel}
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {sortedMain.map((service) => (
                    <div
                      key={service.id}
                      className={`modular-card flex min-w-0 flex-col justify-between border border-border bg-surface ${cardPadClass} ${hoverClass}`}
                    >
                      <div className="min-w-0 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="min-w-0 font-semibold text-base text-fg break-words">
                            {service.name}
                          </h3>
                          <span className="shrink-0 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                            {formatDuration(service.duration_minutes)}
                          </span>
                        </div>
                        {service.description && (
                          <p className="text-xs sm:text-sm text-muted-fg leading-relaxed break-words">
                            {service.description}
                          </p>
                        )}
                      </div>
                      <div className="mt-5 flex items-center justify-between gap-3 border-t border-border/70 pt-4">
                        <span className="font-display text-2xl font-semibold text-fg">
                          {formatCurrency(
                            Number(service.price),
                            settings.currency_code,
                            settings.currency_locale
                          )}
                        </span>
                        <Link
                          href="/login"
                          style={{ borderRadius: "var(--ui-btn-radius)" }}
                          className="modular-btn inline-flex items-center gap-1 bg-primary px-3.5 py-2 text-xs font-semibold text-primary-fg transition hover:opacity-90"
                        >
                          {ctaLabel}
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        );
      }

      case "addons": {
        if (sortedAddons.length === 0) return null;
        const isPills = section.variant === "pills";

        return (
          <section key={section.id} className="py-10 sm:py-14">
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className="modular-card border border-border bg-surface-muted/55 p-5 sm:p-8">
                <div className="space-y-1">
                  {section.accentBadge && (
                    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
                      {section.accentBadge}
                    </p>
                  )}
                  <h2
                    style={{ fontWeight: "var(--ui-heading-weight)" }}
                    className="font-display text-2xl sm:text-3xl text-fg"
                  >
                    {section.title || "Diseños y Adicionales"}
                  </h2>
                  {section.subtitle && (
                    <p className="text-sm text-muted-fg">{section.subtitle}</p>
                  )}
                </div>

                {isPills ? (
                  <div className="mt-5 flex flex-wrap gap-2.5">
                    {sortedAddons.map((addon) => (
                      <div
                        key={addon.id}
                        className="inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-2 text-xs sm:text-sm shadow-2xs"
                      >
                        <span className="font-medium text-fg truncate">
                          {addon.name}
                        </span>
                        <span className="shrink-0 text-[11px] text-accent font-medium">
                          +{formatDuration(addon.duration_minutes)}
                        </span>
                        <span className="shrink-0 font-semibold text-primary">
                          {formatCurrency(
                            Number(addon.price),
                            settings.currency_code,
                            settings.currency_locale
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {sortedAddons.map((addon) => (
                      <div
                        key={addon.id}
                        className="modular-card border border-border bg-surface p-4"
                      >
                        <p className="font-semibold text-sm text-fg">
                          {addon.name}
                        </p>
                        <div className="mt-3 flex items-center justify-between text-xs">
                          <span className="rounded-full bg-accent/10 px-2 py-0.5 font-medium text-accent">
                            +{formatDuration(addon.duration_minutes)}
                          </span>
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
                )}
              </div>
            </div>
          </section>
        );
      }

      case "gallery": {
        const items = config.content.galleryItems;
        const isMasonry = section.variant === "masonry";

        return (
          <section
            key={section.id}
            className="border-t border-border/70 bg-surface/40 py-12 sm:py-16"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className="space-y-1">
                {section.accentBadge && (
                  <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
                    <span className="h-px w-5 bg-accent" />
                    {section.accentBadge}
                  </p>
                )}
                <h2
                  style={{ fontWeight: "var(--ui-heading-weight)" }}
                  className="font-display text-2xl sm:text-4xl text-fg"
                >
                  {section.title || "Galería de trabajos"}
                </h2>
                {section.subtitle && (
                  <p className="text-sm text-muted-fg">{section.subtitle}</p>
                )}
              </div>

              {items.length > 0 ? (
                <div
                  className={
                    isMasonry
                      ? "mt-7 columns-1 gap-4 space-y-4 sm:columns-2 lg:columns-3"
                      : "mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                  }
                >
                  {items.map((item) => (
                    <figure
                      key={item.id}
                      className="modular-card break-inside-avoid overflow-hidden border border-border bg-surface"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        className={`w-full object-cover ${
                          isMasonry ? "max-h-96" : "aspect-[4/3]"
                        }`}
                      />
                      <figcaption className="flex items-center justify-between gap-2 px-4 py-3">
                        <span className="text-sm font-medium text-fg truncate">
                          {item.title}
                        </span>
                        {item.category && (
                          <span className="shrink-0 rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-fg">
                            {item.category}
                          </span>
                        )}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              ) : (
                <div className="mt-7 grid gap-4 sm:grid-cols-3">
                  {[
                    {
                      tag: "Acabado Natural",
                      title: "Tonos nude, perla y brillo espejo",
                      tone: "from-primary/14 via-surface to-accent/12",
                    },
                    {
                      tag: "Nail Art Botánico",
                      title: "Líneas orgánicas y trazos delicados",
                      tone: "from-accent/16 via-surface to-primary/10",
                    },
                    {
                      tag: "Spa de Manos",
                      title: "Cuidado integral y bienestar duradero",
                      tone: "from-surface-muted via-surface to-accent/14",
                    },
                  ].map((card, i) => (
                    <div
                      key={i}
                      className={`modular-card flex min-h-40 flex-col justify-between border border-border bg-gradient-to-br ${card.tone} p-5`}
                    >
                      <span className="inline-flex w-fit rounded-full border border-border bg-surface/85 px-2.5 py-1 text-[11px] font-medium text-accent">
                        {card.tag}
                      </span>
                      <div className="pt-6">
                        <p className="font-display text-xl text-fg">
                          {card.title}
                        </p>
                        <p className="mt-1 text-xs text-muted-fg">
                          Sube tus fotos reales desde Admin → Marca y Tema
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        );
      }

      case "testimonials": {
        const items = config.content.testimonials;
        if (items.length === 0) return null;
        const isMinimal = section.variant === "minimal";

        return (
          <section key={section.id} className="py-12 sm:py-16">
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className="space-y-1">
                {section.accentBadge && (
                  <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
                    <span className="h-px w-5 bg-accent" />
                    {section.accentBadge}
                  </p>
                )}
                <h2
                  style={{ fontWeight: "var(--ui-heading-weight)" }}
                  className="font-display text-2xl sm:text-4xl text-fg"
                >
                  {section.title || "Lo que dicen nuestras clientas"}
                </h2>
                {section.subtitle && (
                  <p className="text-sm text-muted-fg">{section.subtitle}</p>
                )}
              </div>

              <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((item) => (
                  <article
                    key={item.id}
                    className={
                      isMinimal
                        ? "flex flex-col justify-between border-l-2 border-accent/50 pl-4 py-1"
                        : `modular-card flex flex-col justify-between border border-border bg-surface ${cardPadClass}`
                    }
                  >
                    <div>
                      <div className="flex items-center gap-0.5 text-accent">
                        {Array.from({ length: Math.max(1, Math.min(5, item.rating)) }).map(
                          (_, idx) => (
                            <Star
                              key={idx}
                              className="h-3.5 w-3.5 fill-current"
                            />
                          )
                        )}
                      </div>
                      <p className="mt-3 text-sm text-fg leading-relaxed">
                        &ldquo;{item.quote}&rdquo;
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-border/60">
                      <p className="text-sm font-semibold text-fg">
                        {item.author}
                      </p>
                      {item.service && (
                        <p className="text-xs text-muted-fg">{item.service}</p>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        );
      }

      case "hours": {
        const isInline = section.variant === "inline";
        const dynamicSubtitle =
          section.subtitle?.trim() ||
          `${formatWorkingDaysSummary(settings.working_days)} · ${scheduleLabel}`;

        return (
          <section
            key={section.id}
            className="border-t border-border/70 bg-surface/50 py-10 sm:py-14"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div
                className={`modular-card border border-border bg-surface ${cardPadClass} ${
                  isInline
                    ? "flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between"
                    : "grid gap-6 lg:grid-cols-12 lg:items-center"
                }`}
              >
                <div className={isInline ? "space-y-1.5" : "lg:col-span-5 space-y-2"}>
                  {section.accentBadge && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[11px] font-semibold text-primary">
                      <Clock className="h-3 w-3" />
                      {section.accentBadge}
                    </span>
                  )}
                  <h2
                    style={{ fontWeight: "var(--ui-heading-weight)" }}
                    className="font-display text-2xl sm:text-3xl text-fg"
                  >
                    {section.title || "Horarios de atención"}
                  </h2>
                  <p className="text-sm text-muted-fg">{dynamicSubtitle}</p>
                </div>

                <div className={isInline ? "flex flex-wrap gap-1.5" : "lg:col-span-7 space-y-4"}>
                  <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                    {WEEKDAYS_ES.map((day) => {
                      const isOpen = workingDaysSet.has(day.day);
                      return (
                        <div
                          key={day.day}
                          className={`flex flex-col items-center justify-center rounded-xl border px-1 py-2 text-center ${
                            isOpen
                              ? "border-primary/25 bg-primary/8 text-fg"
                              : "border-border/60 bg-bg/50 text-muted-fg/60"
                          }`}
                        >
                          <span className="text-[11px] sm:text-xs font-semibold">
                            {day.short}
                          </span>
                          <span className="mt-1 flex items-center justify-center text-[10px]">
                            {isOpen ? (
                              <>
                                <span className="hidden sm:inline">Abierto</span>
                                <span
                                  className="sm:hidden inline-block h-1.5 w-1.5 rounded-full bg-primary"
                                  aria-label="Abierto"
                                />
                              </>
                            ) : (
                              <span>—</span>
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {!isInline && (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between pt-1">
                      <span className="text-xs text-muted-fg">
                        Horario continuo: <strong className="text-fg">{scheduleLabel}</strong>
                      </span>
                      <Link
                        href="/login"
                        style={{ borderRadius: "var(--ui-btn-radius)" }}
                        className="modular-btn inline-flex items-center justify-center gap-1.5 bg-primary px-4 py-2 text-xs font-semibold text-primary-fg hover:opacity-90 transition"
                      >
                        {section.ctaLabel || "Ver disponibilidad"}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        );
      }

      case "location": {
        const loc = config.content.location;
        return (
          <section key={section.id} className="py-10 sm:py-14">
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className={`modular-card border border-border bg-surface ${cardPadClass}`}>
                <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
                  <div className="lg:col-span-7 space-y-2">
                    {section.accentBadge && (
                      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
                        {section.accentBadge}
                      </p>
                    )}
                    <h2
                      style={{ fontWeight: "var(--ui-heading-weight)" }}
                      className="font-display text-2xl sm:text-3xl text-fg"
                    >
                      {section.title || "Ubicación y contacto"}
                    </h2>
                    {section.subtitle && (
                      <p className="text-sm text-muted-fg">{section.subtitle}</p>
                    )}

                    <div className="pt-3 space-y-2 text-sm text-fg">
                      <div className="flex items-start gap-2.5">
                        <MapPin className="h-4 w-4 shrink-0 text-accent mt-0.5" />
                        <div>
                          <p className="font-medium">{loc.address}</p>
                          {(loc.neighborhood || loc.city) && (
                            <p className="text-xs text-muted-fg">
                              {[loc.neighborhood, loc.city].filter(Boolean).join(" · ")}
                            </p>
                          )}
                        </div>
                      </div>
                      {loc.phone && (
                        <div className="flex items-center gap-2.5">
                          <Phone className="h-4 w-4 shrink-0 text-accent" />
                          <span>{loc.phone}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="lg:col-span-5 flex flex-col gap-3 rounded-2xl border border-border/80 bg-bg/60 p-4 sm:p-5">
                    {loc.note && (
                      <p className="text-xs sm:text-sm text-muted-fg leading-relaxed">
                        {loc.note}
                      </p>
                    )}
                    {loc.mapsUrl ? (
                      <a
                        href={loc.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ borderRadius: "var(--ui-btn-radius)" }}
                        className="modular-btn inline-flex items-center justify-center gap-2 bg-primary px-4 py-2.5 text-xs sm:text-sm font-semibold text-primary-fg hover:opacity-90 transition"
                      >
                        <MapPin className="h-4 w-4" />
                        {section.ctaLabel || "Cómo llegar"}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <Link
                        href="/login"
                        style={{ borderRadius: "var(--ui-btn-radius)" }}
                        className="modular-btn inline-flex items-center justify-center gap-2 bg-primary px-4 py-2.5 text-xs sm:text-sm font-semibold text-primary-fg hover:opacity-90 transition"
                      >
                        Reservar con cita previa
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      }

      case "social": {
        const links = config.content.socialLinks;
        return (
          <section key={section.id} className="py-10 sm:py-12">
            <div className="mx-auto max-w-6xl px-4 sm:px-6 text-center">
              {section.accentBadge && (
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
                  {section.accentBadge}
                </p>
              )}
              <h2
                style={{ fontWeight: "var(--ui-heading-weight)" }}
                className="mt-1 font-display text-2xl sm:text-3xl text-fg"
              >
                {section.title || "Síguenos en redes"}
              </h2>
              {section.subtitle && (
                <p className="mx-auto mt-1.5 max-w-xl text-sm text-muted-fg">
                  {section.subtitle}
                </p>
              )}

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {links.map((item) => {
                  const Icon =
                    item.platform === "instagram"
                      ? Instagram
                      : item.platform === "whatsapp"
                      ? MessageCircle
                      : Share2;
                  const content = (
                    <>
                      <Icon className="h-4 w-4 text-accent" />
                      <span className="font-semibold">{item.label}</span>
                      {item.handle && (
                        <span className="text-muted-fg">{item.handle}</span>
                      )}
                    </>
                  );
                  return item.url ? (
                    <a
                      key={item.id}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ borderRadius: "var(--ui-btn-radius)" }}
                      className="modular-btn inline-flex items-center gap-2 border border-border bg-surface px-4 py-2.5 text-xs sm:text-sm text-fg transition hover:border-accent"
                    >
                      {content}
                    </a>
                  ) : (
                    <span
                      key={item.id}
                      style={{ borderRadius: "var(--ui-btn-radius)" }}
                      className="modular-btn inline-flex items-center gap-2 border border-border bg-surface px-4 py-2.5 text-xs sm:text-sm text-fg"
                    >
                      {content}
                    </span>
                  );
                })}
              </div>
            </div>
          </section>
        );
      }

      case "footer": {
        const isColumns = section.variant === "columns";
        const copyrightText =
          section.title?.trim() ||
          `© ${new Date().getFullYear()} ${brandName} · ${brandTagline}`;

        return (
          <footer
            key={section.id}
            style={{
              backgroundColor: "var(--footer-bg)",
              color: "var(--footer-text)",
            }}
            className="mt-auto border-t border-accent/20 py-8 sm:py-10 text-xs"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              {isColumns ? (
                <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1.5">
                    <p className="font-display text-lg font-semibold uppercase tracking-[0.2em]">
                      {brandName}
                    </p>
                    <p className="opacity-80">{copyrightText}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 opacity-90">
                    <Link
                      href="/login"
                      className="hover:underline underline-offset-4"
                    >
                      Reservar cita
                    </Link>
                    <span className="opacity-40">·</span>
                    <Link
                      href="/privacidad"
                      className="hover:underline underline-offset-4"
                    >
                      {section.subtitle || "Política de privacidad"}
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 text-center sm:flex-row sm:gap-4">
                  <span className="opacity-85">{copyrightText}</span>
                  <span className="hidden sm:inline opacity-40">·</span>
                  <Link
                    href="/privacidad"
                    className="underline underline-offset-4 opacity-90 hover:opacity-100"
                  >
                    {section.subtitle || "Política de privacidad"}
                  </Link>
                </div>
              )}
            </div>
          </footer>
        );
      }

      default:
        return null;
    }
  }

  return (
    <div className="min-h-screen w-full overflow-x-hidden flex flex-col">
      {visibleSections.map((section) => renderSection(section))}
    </div>
  );
}
