import {
  createClient as createSupabaseClient,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_SITE_SETTINGS } from "@/lib/themes";
import type { Profile, SiteSettings } from "@/lib/types";

/**
 * Returns public studio settings (brand, theme, schedule, seasonal config)
 * from the sanitized `public_site_settings` table. Never exposes `notification_email`
 * to client bundles or unauthenticated visitors.
 */
export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("public_site_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (!error && data) {
      return {
        ...DEFAULT_SITE_SETTINGS,
        ...(data as Partial<SiteSettings>),
        notification_email: "",
      };
    }

    // Graceful fallback during zero-downtime migration rollout
    const fallback = await supabase
      .from("site_settings")
      .select(
        "id, brand_name, brand_tagline, logo_url, theme_preset, custom_primary, custom_accent, custom_background, custom_surface, custom_foreground, font_pairing, border_radius, currency_code, currency_locale, work_start_time, work_end_time, slot_interval_minutes, working_days, reminder_enabled, reminder_hours_before, studio_timezone, min_booking_notice_hours, max_booking_advance_days, service_sort_mode, saved_custom_themes, seasonal_theme, seasonal_banner_text, seasonal_intensity, seasonal_start_date, seasonal_end_date, seasonal_banner_enabled, seasonal_banner_bg, seasonal_banner_text_color, theme_studio_config, updated_at"
      )
      .eq("id", 1)
      .maybeSingle();

    if (fallback.error || !fallback.data) {
      return DEFAULT_SITE_SETTINGS;
    }

    return {
      ...DEFAULT_SITE_SETTINGS,
      ...(fallback.data as Partial<SiteSettings>),
      notification_email: "",
    };
  } catch {
    return DEFAULT_SITE_SETTINGS;
  }
}

/**
 * Admin-only settings query reading directly from `public.site_settings`
 * (includes `notification_email`). Only succeeds for authenticated admins.
 */
export async function getAdminSiteSettings(): Promise<SiteSettings> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("site_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (error || !data) {
      return {
        ...DEFAULT_SITE_SETTINGS,
        notification_email: process.env.NOTIFICATION_TO_EMAIL?.trim() || "",
      };
    }

    return {
      ...DEFAULT_SITE_SETTINGS,
      ...(data as SiteSettings),
    };
  } catch {
    return {
      ...DEFAULT_SITE_SETTINGS,
      notification_email: process.env.NOTIFICATION_TO_EMAIL?.trim() || "",
    };
  }
}

/**
 * Server-only helper to resolve the studio notification email without ever
 * exposing it to client components or public PostgREST responses.
 */
export async function getServerNotificationEmail(
  supabaseOverride?: SupabaseClient
): Promise<string> {
  const envFallback = process.env.NOTIFICATION_TO_EMAIL?.trim() || "";
  try {
    const supabase =
      supabaseOverride ??
      createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
      );

    const { data, error } = await supabase.rpc("get_studio_notification_email", {
      p_secret: process.env.REMINDER_RPC_SECRET ?? null,
    });

    if (!error && typeof data === "string" && data.trim()) {
      return data.trim();
    }
    return envFallback;
  } catch {
    return envFallback;
  }
}

export async function getCurrentUserAndProfile(): Promise<{
  user: { id: string; email?: string } | null;
  profile: Profile | null;
}> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { user: null, profile: null };
  }

  const { data: existingProfile } = await supabase
    .from("profiles")
    .select(
      "id, email, full_name, phone, role, birth_date, birthday_code_last_sent_year, created_at, updated_at"
    )
    .eq("id", user.id)
    .maybeSingle();

  if (existingProfile) {
    return { user, profile: existingProfile as Profile };
  }

  // Fallback: create client profile if missing
  const fallbackName =
    (user.user_metadata?.full_name as string | undefined) ||
    (user.user_metadata?.name as string | undefined) ||
    user.email?.split("@")[0] ||
    "Clienta";

  const { data: created } = await supabase
    .from("profiles")
    .insert({
      id: user.id,
      email: user.email ?? "",
      full_name: fallbackName,
      role: "client",
    })
    .select(
      "id, email, full_name, phone, role, birth_date, birthday_code_last_sent_year, created_at, updated_at"
    )
    .maybeSingle();

  return {
    user,
    profile: (created as Profile | null) ?? null,
  };
}
