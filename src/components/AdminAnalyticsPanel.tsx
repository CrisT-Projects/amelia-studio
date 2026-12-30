"use client";

import { useState } from "react";
import {
  Activity,
  BarChart3,
  Eye,
  Globe,
  Loader2,
  Monitor,
  RefreshCw,
  Smartphone,
  Tablet,
  TrendingUp,
  Users,
} from "lucide-react";
import { formatCurrency } from "@/lib/themes";
import {
  CollapsibleSection,
  ExpandCollapseAllButton,
} from "@/components/CollapsibleSection";
import type { SiteSettings, VisitAnalyticsSummary } from "@/lib/types";

interface AdminAnalyticsPanelProps {
  analytics: VisitAnalyticsSummary | null;
  loading: boolean;
  settings: SiteSettings;
  onRefresh: () => void;
}

export function AdminAnalyticsPanel({
  analytics,
  loading,
  settings,
  onRefresh,
}: AdminAnalyticsPanelProps) {
  const [openKpis, setOpenKpis] = useState(false);
  const [openDaily, setOpenDaily] = useState(false);
  const [openDevicesAndAppts, setOpenDevicesAndAppts] = useState(false);
  const [openPagesAndTraffic, setOpenPagesAndTraffic] = useState(false);

  const allExpanded =
    openKpis && openDaily && openDevicesAndAppts && openPagesAndTraffic;

  function handleToggleAll() {
    const next = !allExpanded;
    setOpenKpis(next);
    setOpenDaily(next);
    setOpenDevicesAndAppts(next);
    setOpenPagesAndTraffic(next);
  }

  if (loading && !analytics) {
    return (
      <div className="mt-6 flex items-center justify-center gap-2 rounded-3xl border border-border bg-surface py-16 text-sm text-muted-fg">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando estadísticas de visitas...
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="mt-6 rounded-3xl border border-border bg-surface p-10 text-center space-y-3">
        <BarChart3 className="mx-auto h-9 w-9 text-accent" />
        <p className="text-sm font-medium text-fg">
          No se pudieron cargar las estadísticas.
        </p>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-accent-fg cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Reintentar
        </button>
      </div>
    );
  }

  const maxDaily = Math.max(
    1,
    ...analytics.dailySeries.map((d) => d.visits)
  );

  return (
    <section className="mt-6 space-y-4 min-w-0 max-w-full">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 sm:flex-1">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-fg">
            Estadísticas de Visitas
          </h2>
          <p className="mt-0.5 text-xs text-muted-fg leading-relaxed">
            Actividad de clientas y visitantes en los últimos 30 días (sin contar
            visitas de la administradora).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <ExpandCollapseAllButton
            allExpanded={allExpanded}
            onToggle={handleToggleAll}
          />
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-full border border-accent/35 bg-surface px-3.5 py-2 text-xs font-medium text-fg hover:bg-accent/10 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-accent ${loading ? "animate-spin" : ""}`}
            />
            Actualizar
          </button>
        </div>
      </div>

      {/* Section 1: KPI Cards */}
      <CollapsibleSection
        title="Resumen general (30 días)"
        subtitle={`Hoy: ${analytics.totalToday} · 7d: ${analytics.totalLast7Days} · Únicos: ${analytics.uniqueVisitors30Days} · Conversión: ${analytics.conversionRate30Days}%`}
        icon={<Eye className="h-4 w-4" />}
        open={openKpis}
        onToggle={() => setOpenKpis((v) => !v)}
      >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="min-w-0 rounded-2xl border border-border bg-bg/40 p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-1 text-xs text-muted-fg">
              <span className="truncate">Visitas hoy</span>
              <Eye className="h-4 w-4 text-accent shrink-0" />
            </div>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-semibold text-fg">
              {analytics.totalToday}
            </p>
          </div>

          <div className="min-w-0 rounded-2xl border border-border bg-bg/40 p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-1 text-xs text-muted-fg">
              <span className="truncate">Últimos 7 días</span>
              <BarChart3 className="h-4 w-4 text-accent shrink-0" />
            </div>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-semibold text-fg">
              {analytics.totalLast7Days}
            </p>
          </div>

          <div className="min-w-0 rounded-2xl border border-border bg-bg/40 p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-1 text-xs text-muted-fg">
              <span className="truncate">Únicos (30d)</span>
              <Users className="h-4 w-4 text-accent shrink-0" />
            </div>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-semibold text-fg">
              {analytics.uniqueVisitors30Days}
            </p>
            <p className="text-[11px] text-muted-fg truncate">
              {analytics.totalLast30Days} visitas totales
            </p>
          </div>

          <div className="min-w-0 rounded-2xl border border-accent/35 bg-accent/10 p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-1 text-xs font-medium text-accent">
              <span className="truncate">Conversión</span>
              <TrendingUp className="h-4 w-4 text-accent shrink-0" />
            </div>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-semibold text-fg">
              {analytics.conversionRate30Days}%
            </p>
            <p className="text-[11px] text-muted-fg truncate">
              {analytics.appointmentsLast30Days} cita(s) en 30d
            </p>
          </div>
        </div>
      </CollapsibleSection>

      {/* Section 2: 14-day Daily Bar Chart */}
      <CollapsibleSection
        title="Visitas diarias (últimos 14 días)"
        subtitle={`Pico máximo diario: ${maxDaily} visita(s)`}
        icon={<BarChart3 className="h-4 w-4" />}
        open={openDaily}
        onToggle={() => setOpenDaily((v) => !v)}
      >
        <div className="overflow-x-auto pb-1">
          <div className="grid min-w-[460px] grid-cols-14 items-end gap-2 pt-4 h-44">
            {analytics.dailySeries.map((day) => {
              const heightPct =
                day.visits === 0
                  ? 4
                  : Math.max(12, Math.round((day.visits / maxDaily) * 100));
              return (
                <div
                  key={day.date}
                  className="flex h-full flex-col items-center justify-end gap-1.5"
                  title={`${day.label}: ${day.visits} visitas (${day.unique} únicos)`}
                >
                  <span className="text-[10px] font-semibold text-muted-fg">
                    {day.visits > 0 ? day.visits : ""}
                  </span>
                  <div className="flex w-full flex-1 items-end">
                    <div
                      className={`w-full rounded-t-lg transition-all ${
                        day.visits > 0
                          ? "bg-gradient-to-t from-accent to-accent/70"
                          : "bg-surface-muted"
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="text-[9px] text-muted-fg truncate max-w-full">
                    {day.label.split(" ")[0]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </CollapsibleSection>

      {/* Section 3: Devices & 30d Appointments */}
      <CollapsibleSection
        title="Dispositivos y Resumen de Citas (30 días)"
        subtitle={`${analytics.appointmentsByStatus30d.completed} completada(s) · ${analytics.appointmentsByStatus30d.confirmed} confirmada(s) · Ingresos ${formatCurrency(analytics.appointmentsByStatus30d.revenue, settings.currency_code, settings.currency_locale)}`}
        icon={<Activity className="h-4 w-4" />}
        open={openDevicesAndAppts}
        onToggle={() => setOpenDevicesAndAppts((v) => !v)}
      >
        <div className="grid gap-4 md:grid-cols-2 min-w-0">
          {/* Devices */}
          <div className="min-w-0 rounded-2xl border border-border bg-bg/35 p-4 space-y-3.5">
            <h4 className="font-display text-lg font-semibold text-fg">
              Dispositivos (30 días)
            </h4>
            <div className="space-y-3">
              {analytics.byDevice.map((item) => {
                const Icon =
                  item.device === "mobile"
                    ? Smartphone
                    : item.device === "tablet"
                    ? Tablet
                    : Monitor;
                return (
                  <div key={item.device} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="inline-flex items-center gap-1.5 font-medium text-fg">
                        <Icon className="h-3.5 w-3.5 text-accent shrink-0" />
                        {item.label}
                      </span>
                      <span className="text-muted-fg whitespace-nowrap">
                        {item.count} ({item.percent}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className="h-full rounded-full bg-accent transition-all"
                        style={{ width: `${item.percent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 30d Appointments Summary */}
          <div className="min-w-0 rounded-2xl border border-border bg-bg/35 p-4 space-y-3.5">
            <h4 className="font-display text-lg font-semibold text-fg">
              Resumen de Citas (30 días)
            </h4>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
                <span className="text-amber-900">Pendientes</span>
                <p className="mt-0.5 text-xl font-bold text-amber-950">
                  {analytics.appointmentsByStatus30d.pending}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                <span className="text-emerald-900">Confirmadas</span>
                <p className="mt-0.5 text-xl font-bold text-emerald-950">
                  {analytics.appointmentsByStatus30d.confirmed}
                </p>
              </div>
              <div className="rounded-xl bg-sky-50 border border-sky-200 p-3">
                <span className="text-sky-900">Completadas</span>
                <p className="mt-0.5 text-xl font-bold text-sky-950">
                  {analytics.appointmentsByStatus30d.completed}
                </p>
              </div>
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
                <span className="text-rose-900">Canceladas</span>
                <p className="mt-0.5 text-xl font-bold text-rose-950">
                  {analytics.appointmentsByStatus30d.cancelled}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs">
              <span className="text-muted-fg">Ingresos estimados activos:</span>
              <span className="font-display text-xl font-semibold text-accent whitespace-nowrap">
                {formatCurrency(
                  analytics.appointmentsByStatus30d.revenue,
                  settings.currency_code,
                  settings.currency_locale
                )}
              </span>
            </div>
          </div>
        </div>
      </CollapsibleSection>

      {/* Section 4: Top Pages & Traffic Sources */}
      <CollapsibleSection
        title="Páginas más visitadas y Origen del tráfico"
        subtitle={`${analytics.topPages.length} página(s) · ${analytics.topReferrers.length} fuente(s) registradas`}
        icon={<Globe className="h-4 w-4" />}
        open={openPagesAndTraffic}
        onToggle={() => setOpenPagesAndTraffic((v) => !v)}
      >
        <div className="grid gap-4 md:grid-cols-2 min-w-0">
          {/* Top Pages */}
          <div className="min-w-0 rounded-2xl border border-border bg-bg/35 p-4 space-y-3">
            <h4 className="font-display text-lg font-semibold text-fg">
              Páginas más visitadas
            </h4>
            {analytics.topPages.length === 0 ? (
              <p className="text-xs text-muted-fg">
                Aún no hay visitas registradas.
              </p>
            ) : (
              <div className="divide-y divide-border/60 text-xs">
                {analytics.topPages.map((p) => (
                  <div
                    key={p.path}
                    className="flex items-center justify-between gap-2 py-2 min-w-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-fg truncate">{p.label}</p>
                      <p className="text-[11px] text-muted-fg truncate">
                        {p.path}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-accent/10 px-2.5 py-0.5 font-semibold text-accent">
                      {p.count}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top Referrers */}
          <div className="min-w-0 rounded-2xl border border-border bg-bg/35 p-4 space-y-3">
            <h4 className="font-display text-lg font-semibold text-fg flex items-center gap-2">
              <Globe className="h-4 w-4 text-accent shrink-0" />
              Origen del tráfico
            </h4>
            {analytics.topReferrers.length === 0 ? (
              <p className="text-xs text-muted-fg">
                Aún no hay datos de origen.
              </p>
            ) : (
              <div className="divide-y divide-border/60 text-xs">
                {analytics.topReferrers.map((r) => (
                  <div
                    key={r.source}
                    className="flex items-center justify-between gap-2 py-2 min-w-0"
                  >
                    <span className="min-w-0 flex-1 font-medium text-fg truncate">
                      {r.source}
                    </span>
                    <span className="shrink-0 rounded-full bg-surface-muted px-2.5 py-0.5 font-semibold text-fg">
                      {r.count}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </CollapsibleSection>
    </section>
  );
}
