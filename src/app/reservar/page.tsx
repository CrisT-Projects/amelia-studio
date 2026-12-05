import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfile, getSiteSettings } from "@/lib/queries";
import { ClientBookingPanel } from "@/components/ClientBookingPanel";
import type { Appointment, BlockedDate, Service } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ReservarPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ user, profile }, settings, params] = await Promise.all([
    getCurrentUserAndProfile(),
    getSiteSettings(),
    searchParams,
  ]);

  if (!user || !profile) {
    redirect("/login");
  }

  const initialTab = params.tab === "history" ? "history" : "book";

  const supabase = await createClient();

  const [servicesRes, blockedRes, appointmentsRes] = await Promise.all([
    supabase
      .from("services")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("public_blocked_dates")
      .select("id, blocked_date, start_time, end_time, reason, show_reason_to_client, created_at")
      .order("blocked_date", { ascending: true }),
    supabase
      .from("appointments")
      .select("*")
      .eq("client_id", profile.id)
      .order("appointment_date", { ascending: false })
      .order("start_time", { ascending: false }),
  ]);

  const sanitizedBlockedDates = ((blockedRes.data ?? []) as BlockedDate[]).map(
    (b) => ({
      ...b,
      reason: b.show_reason_to_client ? b.reason : "",
    })
  );

  return (
    <ClientBookingPanel
      profile={profile}
      settings={settings}
      initialTab={initialTab}
      initialServices={(servicesRes.data ?? []) as Service[]}
      initialBlockedDates={sanitizedBlockedDates}
      initialAppointments={(appointmentsRes.data ?? []) as Appointment[]}
    />
  );
}
