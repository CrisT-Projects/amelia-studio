import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  getAdminSiteSettings,
  getCurrentUserAndProfile,
} from "@/lib/queries";
import { getNowInTimezone } from "@/lib/availability";
import { getRuntimeEnvInfo } from "@/lib/env";
import { AdminDashboard } from "@/components/AdminDashboard";
import type {
  Appointment,
  AppointmentStatus,
  BlockedDate,
  GlobalAgendaStats,
  Service,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const [{ user, profile }, settings] = await Promise.all([
    getCurrentUserAndProfile(),
    getAdminSiteSettings(),
  ]);

  if (!user || !profile) {
    redirect("/login");
  }

  if (profile.role !== "admin") {
    redirect("/reservar");
  }

  const today = getNowInTimezone(
    settings.studio_timezone || "America/Bogota"
  ).isoDate;
  const supabase = await createClient();

  const [appointmentsRes, servicesRes, blockedRes, globalStatsRes] =
    await Promise.all([
      supabase
        .from("appointments")
        .select("*")
        .eq("appointment_date", today)
        .order("start_time", { ascending: true }),
      supabase
        .from("services")
        .select("*")
        .order("category", { ascending: true })
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
      supabase
        .from("blocked_dates")
        .select("*")
        .order("blocked_date", { ascending: true }),
      supabase.from("appointments").select("status, total_price"),
    ]);

  const statRows = (globalStatsRes.data ?? []) as {
    status: AppointmentStatus;
    total_price: number;
  }[];

  const initialGlobalStats: GlobalAgendaStats = {
    total: statRows.length,
    pending: statRows.filter((r) => r.status === "pending").length,
    confirmed: statRows.filter((r) => r.status === "confirmed").length,
    completed: statRows.filter((r) => r.status === "completed").length,
    completedRevenue: statRows
      .filter((r) => r.status === "completed")
      .reduce((sum, r) => sum + (Number(r.total_price) || 0), 0),
  };

  const { isDevEnvironment } = getRuntimeEnvInfo();

  return (
    <AdminDashboard
      profile={profile}
      initialSettings={settings}
      initialDate={today}
      initialAppointments={(appointmentsRes.data ?? []) as Appointment[]}
      initialServices={(servicesRes.data ?? []) as Service[]}
      initialBlockedDates={(blockedRes.data ?? []) as BlockedDate[]}
      initialGlobalStats={initialGlobalStats}
      isDevEnvironment={isDevEnvironment}
    />
  );
}
