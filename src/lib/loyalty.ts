import { z } from "zod";
import { addDaysToISO } from "./availability";
import { formatCurrency } from "./themes";
import type { Appointment, DiscountType, Profile, Service } from "./types";

export interface BirthdayLoyaltyTier {
  id: string;
  name: string;
  minCompleted: number; // minimum completed appointments in lookback window
  discountType: DiscountType;
  discountValue: number; // % (0-100) or fixed amount
  description: string;
}

export type StampRewardType = "free_service" | "percentage" | "fixed";

export interface LoyaltyConfig {
  birthdayEnabled: boolean;
  birthdayWindowMonths: number; // e.g., 6 or 12 months
  birthdayTiers: BirthdayLoyaltyTier[];

  stampsEnabled: boolean;
  stampsRequired: number; // e.g., 6 completed appointments
  stampsWindowDays: number; // e.g., 180 days (6 months)
  rewardType: StampRewardType;
  rewardServiceId: string | null; // selected Service ID when rewardType === "free_service"
  rewardDiscountValue: number; // % or fixed when rewardType !== "free_service"
  rewardTitle: string; // e.g. "Pedicure tradicional gratis"
  rewardValidityDays: number; // informational/expiry window in days
}

export const DEFAULT_LOYALTY_CONFIG: LoyaltyConfig = {
  birthdayEnabled: false,
  birthdayWindowMonths: 6,
  birthdayTiers: [
    {
      id: "tier-bienvenida",
      name: "Bienvenida",
      minCompleted: 0,
      discountType: "percentage",
      discountValue: 5,
      description: "Clientas nuevas o esporádicas (0–1 cita completada).",
    },
    {
      id: "tier-frecuente",
      name: "Frecuente",
      minCompleted: 2,
      discountType: "percentage",
      discountValue: 15,
      description: "Clientas recurrentes (2–4 citas completadas).",
    },
    {
      id: "tier-vip",
      name: "VIP AMELIA",
      minCompleted: 5,
      discountType: "percentage",
      discountValue: 25,
      description: "Nuestras clientas más fieles (5+ citas completadas).",
    },
  ],

  stampsEnabled: false,
  stampsRequired: 6,
  stampsWindowDays: 180,
  rewardType: "free_service",
  rewardServiceId: null,
  rewardDiscountValue: 100,
  rewardTitle: "Pedicure o servicio de cortesía gratis",
  rewardValidityDays: 30,
};

export const loyaltyConfigSchema = z.object({
  birthdayEnabled: z.boolean(),
  birthdayWindowMonths: z.number().int().min(1).max(36),
  birthdayTiers: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(60),
        name: z.string().trim().min(1).max(60),
        minCompleted: z.number().int().min(0).max(200),
        discountType: z.enum(["percentage", "fixed"]),
        discountValue: z.number().min(0).max(10_000_000),
        description: z.string().trim().max(180).optional().default(""),
      })
    )
    .min(1)
    .max(6),
  stampsEnabled: z.boolean(),
  stampsRequired: z.number().int().min(2).max(30),
  stampsWindowDays: z.number().int().min(15).max(1095),
  rewardType: z.enum(["free_service", "percentage", "fixed"]),
  rewardServiceId: z.string().uuid().nullable().optional().default(null),
  rewardDiscountValue: z.number().min(0).max(10_000_000),
  rewardTitle: z.string().trim().min(1).max(100),
  rewardValidityDays: z.number().int().min(1).max(365),
});

export function resolveLoyaltyConfig(
  raw: Partial<LoyaltyConfig> | null | undefined
): LoyaltyConfig {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_LOYALTY_CONFIG;
  }

  const parsed = loyaltyConfigSchema.safeParse({
    ...DEFAULT_LOYALTY_CONFIG,
    ...raw,
  });

  if (!parsed.success) {
    return DEFAULT_LOYALTY_CONFIG;
  }

  const tiers = [...parsed.data.birthdayTiers].sort(
    (a, b) => a.minCompleted - b.minCompleted
  );

  return {
    ...parsed.data,
    birthdayTiers: tiers,
    rewardServiceId: parsed.data.rewardServiceId ?? null,
  };
}

export interface ClientLoyaltySummary {
  config: LoyaltyConfig;
  // Birthday tier metrics
  completedInBirthdayWindow: number;
  currentBirthdayTier: BirthdayLoyaltyTier | null;
  nextBirthdayTier: BirthdayLoyaltyTier | null;
  visitsToNextBirthdayTier: number;
  isBirthdayMonth: boolean;
  birthdayAlreadyRedeemedThisYear: boolean;
  canRedeemBirthdayTier: boolean;
  // Stamp card metrics
  completedInStampWindow: number;
  manualStampAdjustment: number;
  rewardsRedeemed: number;
  totalEarnedStamps: number;
  currentCycleStamps: number; // clamped 0..stampsRequired for visual card
  stampsRemaining: number;
  hasUnlockedStampReward: boolean;
  rewardService: Service | null;
  rewardLabel: string;
}

export function computeClientLoyaltySummary(params: {
  appointments: Pick<Appointment, "status" | "appointment_date" | "promo_code">[];
  profile: Pick<
    Profile,
    "birth_date" | "manual_stamp_adjustment" | "loyalty_rewards_redeemed"
  >;
  config: LoyaltyConfig;
  services: Service[];
  todayISO: string;
  currencyCode?: string;
  currencyLocale?: string;
}): ClientLoyaltySummary {
  const {
    appointments,
    profile,
    config,
    services,
    todayISO,
    currencyCode = "COP",
    currencyLocale = "es-CO",
  } = params;

  const currentYear = todayISO.slice(0, 4);
  const currentMonth = Number(todayISO.split("-")[1]);

  const birthdayWindowDays = Math.max(30, config.birthdayWindowMonths * 30);
  const birthdayCutoffISO = addDaysToISO(todayISO, -birthdayWindowDays);
  const stampCutoffISO = addDaysToISO(todayISO, -config.stampsWindowDays);

  let completedInBirthdayWindow = 0;
  let completedInStampWindow = 0;
  let birthdayAlreadyRedeemedThisYear = false;

  for (const a of appointments) {
    if (a.status === "completed") {
      if (a.appointment_date >= birthdayCutoffISO) {
        completedInBirthdayWindow += 1;
      }
      if (a.appointment_date >= stampCutoffISO) {
        completedInStampWindow += 1;
      }
    }
    if (
      a.status !== "cancelled" &&
      a.appointment_date.startsWith(currentYear) &&
      (a.promo_code ?? "").trim().toUpperCase() === "CLUB-CUMPLE"
    ) {
      birthdayAlreadyRedeemedThisYear = true;
    }
  }

  const sortedTiers = [...config.birthdayTiers].sort(
    (a, b) => a.minCompleted - b.minCompleted
  );

  let currentBirthdayTier: BirthdayLoyaltyTier | null = null;
  let nextBirthdayTier: BirthdayLoyaltyTier | null = null;

  for (const tier of sortedTiers) {
    if (completedInBirthdayWindow >= tier.minCompleted) {
      currentBirthdayTier = tier;
    } else if (!nextBirthdayTier) {
      nextBirthdayTier = tier;
    }
  }

  const visitsToNextBirthdayTier = nextBirthdayTier
    ? Math.max(0, nextBirthdayTier.minCompleted - completedInBirthdayWindow)
    : 0;

  const isBirthdayMonth =
    Boolean(profile.birth_date) &&
    Number(profile.birth_date!.split("-")[1]) === currentMonth;

  const canRedeemBirthdayTier =
    config.birthdayEnabled &&
    isBirthdayMonth &&
    !birthdayAlreadyRedeemedThisYear &&
    Boolean(currentBirthdayTier && currentBirthdayTier.discountValue > 0);

  const manualStampAdjustment = Number(profile.manual_stamp_adjustment) || 0;
  const rewardsRedeemed = Math.max(
    0,
    Number(profile.loyalty_rewards_redeemed) || 0
  );
  const rawBalance =
    completedInStampWindow +
    manualStampAdjustment -
    rewardsRedeemed * config.stampsRequired;
  const totalEarnedStamps = Math.max(0, rawBalance);
  const hasUnlockedStampReward =
    config.stampsEnabled && totalEarnedStamps >= config.stampsRequired;
  const currentCycleStamps = Math.min(config.stampsRequired, totalEarnedStamps);
  const stampsRemaining = Math.max(0, config.stampsRequired - totalEarnedStamps);

  const rewardService =
    config.rewardType === "free_service" && config.rewardServiceId
      ? services.find((s) => s.id === config.rewardServiceId) ?? null
      : null;

  const rewardLabel =
    config.rewardType === "free_service"
      ? rewardService
        ? `${rewardService.name} gratis (${formatCurrency(
            Number(rewardService.price),
            currencyCode,
            currencyLocale
          )})`
        : config.rewardTitle
      : config.rewardType === "percentage"
      ? `${config.rewardDiscountValue}% de descuento · ${config.rewardTitle}`
      : `${formatCurrency(
          config.rewardDiscountValue,
          currencyCode,
          currencyLocale
        )} de descuento · ${config.rewardTitle}`;

  return {
    config,
    completedInBirthdayWindow,
    currentBirthdayTier,
    nextBirthdayTier,
    visitsToNextBirthdayTier,
    isBirthdayMonth,
    birthdayAlreadyRedeemedThisYear,
    canRedeemBirthdayTier,
    completedInStampWindow,
    manualStampAdjustment,
    rewardsRedeemed,
    totalEarnedStamps,
    currentCycleStamps,
    stampsRemaining,
    hasUnlockedStampReward,
    rewardService,
    rewardLabel,
  };
}

export function computeBirthdayTierDiscount(
  tier: BirthdayLoyaltyTier | null,
  subtotal: number
): number {
  if (!tier || tier.discountValue <= 0 || subtotal <= 0) return 0;
  const raw =
    tier.discountType === "percentage"
      ? Math.round((subtotal * Math.min(100, tier.discountValue)) / 100)
      : Math.round(tier.discountValue);
  return Math.max(0, Math.min(subtotal, raw));
}

export function computeStampRewardDiscount(params: {
  config: LoyaltyConfig;
  rewardService: Service | null;
  subtotal: number;
  selectedServiceIds: string[];
}): { ok: boolean; discountAmount: number; error?: string } {
  const { config, rewardService, subtotal, selectedServiceIds } = params;
  if (subtotal <= 0) {
    return { ok: false, discountAmount: 0, error: "Selecciona primero tus servicios." };
  }

  if (config.rewardType === "free_service") {
    if (rewardService) {
      if (!selectedServiceIds.includes(rewardService.id)) {
        return {
          ok: false,
          discountAmount: 0,
          error: `Agrega "${rewardService.name}" a tu cita para descontarlo gratis con tus sellos.`,
        };
      }
      return {
        ok: true,
        discountAmount: Math.min(subtotal, Math.round(Number(rewardService.price))),
      };
    }
    // If no specific service bound, discount up to full subtotal or rewardDiscountValue
    const fallbackAmount =
      config.rewardDiscountValue > 0 && config.rewardDiscountValue <= 100
        ? Math.round((subtotal * config.rewardDiscountValue) / 100)
        : Math.min(subtotal, Math.round(config.rewardDiscountValue || subtotal));
    return { ok: true, discountAmount: Math.min(subtotal, fallbackAmount) };
  }

  if (config.rewardType === "percentage") {
    return {
      ok: true,
      discountAmount: Math.min(
        subtotal,
        Math.round((subtotal * Math.min(100, config.rewardDiscountValue)) / 100)
      ),
    };
  }

  return {
    ok: true,
    discountAmount: Math.min(subtotal, Math.round(config.rewardDiscountValue)),
  };
}
