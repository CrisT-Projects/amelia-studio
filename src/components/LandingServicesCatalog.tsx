"use client";

import { useMemo, useState } from "react";
import { formatCurrency, formatDuration } from "@/lib/themes";
import { sortServicesList } from "@/lib/service-sort";
import { ServiceSortControl } from "@/components/ServiceSortControl";
import type { Service, ServiceSortMode, SiteSettings } from "@/lib/types";

interface LandingServicesCatalogProps {
  mainServices: Service[];
  addonServices: Service[];
  settings: SiteSettings;
}

export function LandingServicesCatalog({
  mainServices,
  addonServices,
  settings,
}: LandingServicesCatalogProps) {
  const [sortMode, setSortMode] = useState<ServiceSortMode>("relevance");

  const sortedMain = useMemo(
    () => sortServicesList(mainServices, sortMode),
    [mainServices, sortMode]
  );

  const sortedAddons = useMemo(
    () => sortServicesList(addonServices, sortMode),
    [addonServices, sortMode]
  );

  return (
    <section
      id="catalogo"
      className="border-t border-accent/20 bg-surface/70 py-14 sm:py-16"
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

          <ServiceSortControl
            value={sortMode}
            onChange={setSortMode}
            className="self-start sm:self-auto"
          />
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {sortedMain.map((service) => (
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
              </div>
            </div>
          ))}
        </div>

        {sortedAddons.length > 0 && (
          <div className="mt-12 rounded-3xl border border-accent/25 bg-surface-muted/55 p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <span className="h-2.5 w-2.5 rounded-full bg-accent" />
              <h3 className="font-display text-2xl font-semibold text-fg">
                Diseños y Adicionales
              </h3>
            </div>
            <div className="mt-5 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {sortedAddons.map((addon) => (
                <div
                  key={addon.id}
                  className="rounded-xl border border-accent/25 bg-surface p-4 shadow-2xs transition hover:border-accent"
                >
                  <p className="font-semibold text-sm text-fg">{addon.name}</p>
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
  );
}
