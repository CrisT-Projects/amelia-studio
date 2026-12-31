export type UserRole = "admin" | "client";

export type ServiceCategory = "main" | "addon";

export type ServiceSortMode = "relevance" | "price_desc" | "price_asc";

export type AppointmentStatus = "pending" | "confirmed" | "cancelled" | "completed";

export type ThemePresetId =
  | "champagne"
  | "rose-velvet"
  | "sage-botanical"
  | "espresso-cream"
  | "noir-luxe";

export type SeasonalThemeId =
  | "none"
  | "christmas"
  | "valentine"
  | "spring"
  | "mothers_day"
  | "halloween"
  | "new_year";

export type FontPairingId =
  | "editorial"
  | "minimal"
  | "modern_chic"
  | "soft_luxe";

export type BorderRadiusStyle = "sharp" | "soft" | "pill";

export type SeasonalIntensity = "subtle" | "medium" | "festive";

export interface CustomThemePreset {
  id: string;
  name: string;
  background: string;
  surface?: string;
  primary: string;
  accent: string;
  foreground?: string;
  font_pairing?: FontPairingId;
  border_radius?: BorderRadiusStyle;
}

export interface ClientDirectoryEntry {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  birth_date: string | null;
  created_at: string;
  totalAppointments: number;
  completedAppointments: number;
  upcomingAppointments: number;
  totalSpentCompleted: number;
  lastAppointmentDate: string | null;
  hasPushEnabled: boolean;
  isManual?: boolean;
  notes?: string;
  manualStampAdjustment?: number;
  loyaltyRewardsRedeemed?: number;
  currentStamps?: number;
  stampsRequired?: number;
}

export interface GlobalAgendaStats {
  total: number;
  pending: number;
  confirmed: number;
  completed: number;
  completedRevenue: number;
}

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  role: UserRole;
  birth_date?: string | null;
  birthday_code_last_sent_year?: number | null;
  manual_stamp_adjustment?: number;
  loyalty_rewards_redeemed?: number;
  created_at: string;
  updated_at: string;
}

export type DiscountType = "percentage" | "fixed";

export interface Promotion {
  id: string;
  code: string;
  title: string;
  description: string;
  discount_type: DiscountType;
  discount_value: number;
  is_birthday_promo: boolean;
  is_active: boolean;
  valid_from: string | null;
  valid_until: string | null;
  max_uses: number | null;
  uses_count: number;
  created_at: string;
  updated_at: string;
}

export type AnnouncementStatus = "sent" | "scheduled" | "cancelled";
export type AnnouncementKind = "promo" | "info" | "legal";

export interface Announcement {
  id: string;
  title: string;
  message: string;
  promo_id: string | null;
  target_audience: "all_clients" | "birthday_month";
  sent_count: number;
  created_by: string | null;
  created_at: string;
  status?: AnnouncementStatus;
  scheduled_for?: string | null;
  sent_at?: string | null;
  announcement_kind?: AnnouncementKind;
}

export interface SiteSettings {
  id: number;
  brand_name: string;
  brand_tagline: string;
  logo_url: string;
  theme_preset: ThemePresetId;
  custom_primary: string | null;
  custom_accent: string | null;
  custom_background: string | null;
  custom_surface?: string | null;
  custom_foreground?: string | null;
  font_pairing?: FontPairingId;
  border_radius?: BorderRadiusStyle;
  currency_code: string;
  currency_locale: string;
  notification_email: string;
  work_start_time: string;
  work_end_time: string;
  slot_interval_minutes: number;
  working_days: number[]; // 0=Dom, 1=Lun, 2=Mar, 3=Mié, 4=Jue, 5=Vie, 6=Sáb
  reminder_enabled: boolean;
  reminder_hours_before: number;
  studio_timezone: string;
  min_booking_notice_hours: number;
  max_booking_advance_days: number;
  service_sort_mode?: ServiceSortMode;
  saved_custom_themes?: CustomThemePreset[];
  seasonal_theme?: SeasonalThemeId;
  seasonal_banner_text?: string;
  seasonal_intensity?: SeasonalIntensity;
  seasonal_start_date?: string | null;
  seasonal_end_date?: string | null;
  seasonal_banner_enabled?: boolean;
  seasonal_banner_bg?: string | null;
  seasonal_banner_text_color?: string | null;
  theme_studio_config?: import("./theme-studio").ThemeStudioConfig | null;
  payment_key?: string;
  payment_key_label?: string;
  payment_instructions?: string;
  loyalty_config?: import("./loyalty").LoyaltyConfig | null;
  updated_at: string;
}

export interface VisitAnalyticsSummary {
  totalToday: number;
  totalLast7Days: number;
  totalLast30Days: number;
  uniqueVisitors30Days: number;
  conversionRate30Days: number;
  appointmentsLast30Days: number;
  dailySeries: { date: string; label: string; visits: number; unique: number }[];
  byDevice: { device: "mobile" | "tablet" | "desktop"; label: string; count: number; percent: number }[];
  topPages: { path: string; label: string; count: number }[];
  topReferrers: { source: string; count: number }[];
  appointmentsByStatus30d: {
    pending: number;
    confirmed: number;
    completed: number;
    cancelled: number;
    revenue: number;
  };
}

export interface Service {
  id: string;
  name: string;
  description: string;
  category: ServiceCategory;
  duration_minutes: number;
  price: number;
  allow_quantity: boolean;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface BlockedDate {
  id: string;
  blocked_date: string; // YYYY-MM-DD
  start_time: string | null; // HH:MM:SS or null (full day)
  end_time: string | null; // HH:MM:SS or null (full day)
  reason: string;
  show_reason_to_client: boolean;
  created_by: string | null;
  created_at: string;
}

export interface AppointmentAddon {
  id: string;
  name: string;
  quantity: number;
  unit_price: number;
  unit_duration: number;
}

export interface Appointment {
  id: string;
  client_id: string;
  client_name: string;
  client_email: string;
  main_service_id: string | null;
  main_service_name: string;
  main_service_price: number;
  main_service_duration: number;
  selected_services?: AppointmentAddon[];
  addons: AppointmentAddon[];
  appointment_date: string; // YYYY-MM-DD
  start_time: string; // HH:MM:SS
  end_time: string; // HH:MM:SS
  total_duration_minutes: number;
  total_price: number;
  promo_code?: string | null;
  discount_amount?: number;
  status: AppointmentStatus;
  notes: string;
  reminder_sent_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BusySlot {
  start_time: string;
  end_time: string;
}

export type InventoryTrackingMode = "unit" | "volume";
export type InventoryMovementType = "entry" | "exit" | "level_update";

export interface InventoryItem {
  id: string;
  name: string;
  category: string;
  photo_url: string | null;
  tracking_mode: InventoryTrackingMode;
  unit: string;
  quantity: number;
  container_capacity: number | null;
  sealed_containers: number;
  open_container_percent: number;
  unit_cost: number;
  entry_date: string | null; // YYYY-MM-DD
  exit_date: string | null; // YYYY-MM-DD
  expiration_date: string | null; // YYYY-MM-DD
  low_stock_threshold: number;
  low_stock_percent_threshold: number;
  reminder_enabled: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface InventoryMovement {
  id: string;
  item_id: string;
  item_name?: string;
  item_unit?: string;
  movement_type: InventoryMovementType;
  quantity_delta: number;
  resulting_quantity: number;
  unit_cost: number | null;
  movement_date: string; // YYYY-MM-DD
  notes: string;
  created_by: string | null;
  created_at: string;
}
