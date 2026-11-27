import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfile, getSiteSettings } from "@/lib/queries";
import { getLocalTodayISO } from "@/lib/availability";
import { AdminDashboard } from "@/components/AdminDashboard";
import type { Appointment, BlockedDate, Service } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const [{ user, profile }, settings] = await Promise.all([
    getCurrentUserAndProfile(),
    getSiteSettings(),
  ]);

  if (!user || !profile) {
    redirect("/login");
  }

  if (profile.role !== "admin") {
    redirect("/reservar");
  }

  const today = getLocalTodayISO();
  const supabase = await createClient();

  const [appointmentsRes, servicesRes, blockedRes] = await Promise.all([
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
  ]);

  return (
    <AdminDashboard
      profile={profile}
      initialSettings={settings}
      initialDate={today}
      initialAppointments={(appointmentsRes.data ?? []) as Appointment[]}
      initialServices={(servicesRes.data ?? []) as Service[]}
      initialBlockedDates={(blockedRes.data ?? []) as BlockedDate[]}
    />
  );
}
