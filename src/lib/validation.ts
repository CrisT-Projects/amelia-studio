import { z } from "zod";

export const uuidSchema = z.string().uuid();

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato de fecha inválido (YYYY-MM-DD).");

export const timeStringSchema = z
  .string()
  .regex(/^\d{2}:\d{2}(:\d{2})?$/, "Formato de hora inválido.");

export const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Color hexadecimal inválido.");

export const httpsEndpointSchema = z
  .string()
  .trim()
  .min(10)
  .max(2048)
  .url("URL de endpoint inválida.")
  .refine((u) => u.startsWith("https://"), {
    message: "El endpoint push debe usar HTTPS.",
  });

export const pushSubscribeSchema = z.object({
  endpoint: httpsEndpointSchema,
  keys: z.object({
    p256dh: z.string().trim().min(10).max(512),
    auth: z.string().trim().min(10).max(256),
  }),
});

export const pushUnsubscribeSchema = z.object({
  endpoint: httpsEndpointSchema,
});

export const trackVisitSchema = z.object({
  path: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .refine((p) => p.startsWith("/") && !p.startsWith("//"), {
      message: "Ruta inválida.",
    }),
  visitorId: z.string().trim().min(4).max(80),
  deviceType: z.enum(["mobile", "tablet", "desktop"]).optional().default("desktop"),
  referrer: z.string().trim().max(200).optional().default(""),
});

export const serviceQuantityItemSchema = z.object({
  id: uuidSchema,
  quantity: z.number().int().min(0).max(20),
});

export const clientBookingSchema = z.object({
  mainServiceId: uuidSchema.optional(),
  mainServices: z.array(serviceQuantityItemSchema).max(20).optional(),
  addons: z.array(serviceQuantityItemSchema).max(30).default([]),
  appointmentDate: isoDateSchema,
  startTime: timeStringSchema,
  notes: z.string().max(500).optional().default(""),
  promoCode: z.string().trim().max(40).optional(),
});

export const clientModifyBookingSchema = clientBookingSchema.extend({
  appointmentId: uuidSchema,
});

export function isSafeLogoUrl(rawUrl: string): boolean {
  const url = rawUrl.trim();
  if (!url || url.length > 500) return false;
  if (url.toLowerCase().endsWith(".svg")) return false;
  if (url.startsWith("/") && !url.startsWith("//")) return true;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    return (
      parsed.hostname.endsWith(".supabase.co") &&
      parsed.pathname.includes("/storage/v1/object/public/brand-assets/")
    );
  } catch {
    return false;
  }
}
