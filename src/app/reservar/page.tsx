import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfile, getSiteSettings } from "@/lib/queries";
import { ClientBookingPanel } from "@/components/ClientBookingPanel";
import type { Appointment, BlockedDate, Service } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ReservarPage() {
  const [{ user, profile }, settings] = await Promise.all([
    getCurrentUserAndProfile(),
    getSiteSettings(),
  ]);

  if (!user || !profile) {
    redirect("/login");
  }

  const supabase = await createClient();

  const [servicesRes, blockedRes, appointmentsRes] = await Promise.all([
    supabase
      .from("services")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("blocked_dates")
      .select("*")
      .order("blocked_date", { ascending: true }),
    supabase
      .from("appointments")
      .select("*")
      .eq("client_id", profile.id)
      .order("appointment_date", { ascending: false })
      .order("start_time", { ascending: false }),
  ]);

  return (
    <ClientBookingPanel
      profile={profile}
      settings={settings}
      initialServices={(servicesRes.data ?? []) as Service[]}
      initialBlockedDates={(blockedRes.data ?? []) as BlockedDate[]}
      initialAppointments={(appointmentsRes.data ?? []) as Appointment[]}
    />
  );
}
