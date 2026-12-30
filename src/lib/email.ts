import nodemailer from "nodemailer";
import { Resend } from "resend";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { formatDateSpanish, formatTime12h } from "./availability";
import { buildGoogleCalendarUrl } from "./calendar";
import { decryptSmtpPassword } from "./smtp-crypto";
import { getDbSchema } from "./supabase/schema";
import { formatCurrency, formatDuration } from "./themes";
import type { AppointmentAddon } from "./types";

interface ResolvedSmtpConfig {
  user: string;
  pass: string;
  host: string;
  port: number;
  fromName: string;
  fromHeaderOverride?: string;
  source: "database" | "env";
}

let cachedSmtpConfig: {
  schema: string;
  value: ResolvedSmtpConfig | null;
  expiresAt: number;
} | null = null;

export function invalidateSmtpConfigCache() {
  cachedSmtpConfig = null;
}

/**
 * Resolves active SMTP credentials:
 * 1. Encrypted panel-configured credentials (`private.smtp_settings` / `private_dev.smtp_settings`)
 * 2. Fallback to Vercel environment variables (`SMTP_USER`, `SMTP_PASS`, `NOTIFICATION_FROM_EMAIL`)
 */
async function resolveSmtpRuntimeConfig(): Promise<ResolvedSmtpConfig | null> {
  const schema = getDbSchema();
  if (
    cachedSmtpConfig &&
    cachedSmtpConfig.schema === schema &&
    cachedSmtpConfig.expiresAt > Date.now()
  ) {
    return cachedSmtpConfig.value;
  }

  let resolved: ResolvedSmtpConfig | null = null;

  // 1. Try encrypted DB config (admin self-service)
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (supabaseUrl && supabaseKey) {
      const supabase = createSupabaseClient(supabaseUrl, supabaseKey, {
        db: { schema },
      });
      const { data, error } = await supabase.rpc(
        "get_smtp_config_for_dispatch",
        {
          p_secret: process.env.REMINDER_RPC_SECRET ?? null,
        }
      );

      const row = Array.isArray(data) ? data[0] : data;
      if (
        !error &&
        row &&
        typeof row.smtp_user === "string" &&
        row.smtp_user.trim() &&
        typeof row.smtp_pass_encrypted === "string" &&
        row.smtp_pass_encrypted.trim()
      ) {
        const decryptedPass = decryptSmtpPassword(row.smtp_pass_encrypted);
        if (decryptedPass) {
          resolved = {
            user: row.smtp_user.trim(),
            pass: decryptedPass,
            host: (row.smtp_host || "smtp.gmail.com").trim(),
            port: Number(row.smtp_port || 465),
            fromName: (row.from_name || "AMELIA Studio").trim(),
            source: "database",
          };
        }
      }
    }
  } catch {
    // Gracefully fall back to env vars if migration 0019 is pending or unavailable
  }

  // 2. Fallback to Vercel Environment Variables
  if (!resolved) {
    const smtpUser = process.env.SMTP_USER?.trim();
    const smtpPass = process.env.SMTP_PASS?.replace(/\s+/g, "").trim();
    if (smtpUser && smtpPass) {
      resolved = {
        user: smtpUser,
        pass: smtpPass,
        host: process.env.SMTP_HOST?.trim() || "smtp.gmail.com",
        port: Number(process.env.SMTP_PORT || 465),
        fromName: "AMELIA Studio",
        fromHeaderOverride: process.env.NOTIFICATION_FROM_EMAIL?.trim() || undefined,
        source: "env",
      };
    }
  }

  cachedSmtpConfig = {
    schema,
    value: resolved,
    expiresAt: Date.now() + 20_000,
  };

  return resolved;
}

function buildFromHeader(cfg: ResolvedSmtpConfig, brandName: string): string {
  if (cfg.source === "database") {
    const displayName = (cfg.fromName || brandName || "AMELIA Studio").replace(
      /[<>"]/g,
      ""
    );
    return `${displayName} <${cfg.user}>`;
  }
  return cfg.fromHeaderOverride || `${brandName} <${cfg.user}>`;
}

export interface AppointmentEmailDetails {
  id?: string;
  brandName: string;
  clientName: string;
  clientEmail: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  mainServiceName: string;
  mainServicePrice: number;
  mainServiceDuration: number;
  addons: AppointmentAddon[];
  totalDurationMinutes: number;
  totalPrice: number;
  currencyCode: string;
  currencyLocale: string;
  notes?: string;
  timezone?: string;
}

export interface ReminderEmailPayload extends AppointmentEmailDetails {
  id: string;
  studioReplyTo?: string;
  hoursBefore: number;
}

export interface NewAppointmentEmailPayload extends AppointmentEmailDetails {
  toEmail: string;
}

export interface ClientNotificationEmailPayload extends AppointmentEmailDetails {
  studioReplyTo?: string;
}

export interface CancellationEmailPayload extends AppointmentEmailDetails {
  toEmail?: string;
  studioReplyTo?: string;
  cancelledBy: "client" | "admin";
}

function getBaseSiteUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "https://amelia-studio-nine.vercel.app"
  ).replace(/\/+$/, "");
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function renderSummaryRows(
  payload: AppointmentEmailDetails,
  includeClientRow: boolean
): string {
  const dateLabel = formatDateSpanish(payload.appointmentDate);
  const timeRange = `${formatTime12h(payload.startTime)} – ${formatTime12h(
    payload.endTime
  )}`;
  const totalFormatted = formatCurrency(
    payload.totalPrice,
    payload.currencyCode,
    payload.currencyLocale
  );
  const durationFormatted = formatDuration(payload.totalDurationMinutes);

  const addonsHtml =
    payload.addons.length > 0
      ? payload.addons
          .map(
            (addon) =>
              `<li style="margin:4px 0;color:#4a433d;">${escapeHtml(
                addon.name
              )}${addon.quantity > 1 ? ` × ${addon.quantity}` : ""} (${formatDuration(
                addon.unit_duration * addon.quantity
              )} · ${formatCurrency(
                addon.unit_price * addon.quantity,
                payload.currencyCode,
                payload.currencyLocale
              )})</li>`
          )
          .join("")
      : `<li style="margin:4px 0;color:#857a70;">Sin adicionales</li>`;

  return `
    <table style="width:100%;border-collapse:collapse;margin-bottom:20px;font-size:14px;">
      ${
        includeClientRow
          ? `<tr>
              <td style="padding:10px 0;border-bottom:1px solid #efe3d5;color:#6f5b4c;width:36%;">Clienta</td>
              <td style="padding:10px 0;border-bottom:1px solid #efe3d5;font-weight:600;">${escapeHtml(
                payload.clientName
              )}<br/><span style="font-weight:400;color:#6f5b4c;font-size:13px;">${escapeHtml(
                payload.clientEmail
              )}</span></td>
            </tr>`
          : ""
      }
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #efe3d5;color:#6f5b4c;width:36%;">Fecha</td>
        <td style="padding:10px 0;border-bottom:1px solid #efe3d5;font-weight:600;text-transform:capitalize;">${escapeHtml(
          dateLabel
        )}</td>
      </tr>
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #efe3d5;color:#6f5b4c;">Horario</td>
        <td style="padding:10px 0;border-bottom:1px solid #efe3d5;font-weight:600;">${escapeHtml(
          timeRange
        )} (${escapeHtml(durationFormatted)})</td>
      </tr>
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #efe3d5;color:#6f5b4c;">Servicio principal</td>
        <td style="padding:10px 0;border-bottom:1px solid #efe3d5;font-weight:600;">${escapeHtml(
          payload.mainServiceName
        )} · ${formatCurrency(
          payload.mainServicePrice,
          payload.currencyCode,
          payload.currencyLocale
        )}</td>
      </tr>
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #efe3d5;color:#6f5b4c;vertical-align:top;">Adicionales</td>
        <td style="padding:10px 0;border-bottom:1px solid #efe3d5;"><ul style="margin:0;padding-left:18px;">${addonsHtml}</ul></td>
      </tr>
      <tr>
        <td style="padding:12px 0;color:#6f5b4c;font-weight:600;">Total estimado</td>
        <td style="padding:12px 0;font-size:18px;font-weight:700;color:#a86434;">${escapeHtml(
          totalFormatted
        )}</td>
      </tr>
    </table>
    ${
      payload.notes?.trim()
        ? `<div style="background:#f9f4ee;border:1px solid #decbb6;border-radius:10px;padding:12px 14px;margin-bottom:20px;">
            <p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:0.08em;color:#a86434;">Notas</p>
            <p style="margin:0;font-size:14px;color:#1b1410;">${escapeHtml(
              payload.notes.trim()
            )}</p>
          </div>`
        : ""
    }
  `;
}

function renderActionButton(href: string, label: string): string {
  return `
    <div style="margin-top:26px;text-align:center;">
      <a
        href="${escapeHtml(href)}"
        style="display:inline-block;background:#a86434;color:#fffbf7;text-decoration:none;font-weight:600;font-size:14px;padding:13px 26px;border-radius:999px;"
      >
        ${escapeHtml(label)} &rarr;
      </a>
    </div>
  `;
}

async function sendEmail(params: {
  to: string;
  replyTo?: string;
  brandName: string;
  subject: string;
  html: string;
}): Promise<{ sent: boolean; provider?: "smtp" | "resend"; reason?: string }> {
  // 1. Primary: Self-service DB SMTP or Env SMTP (works without a custom domain)
  const smtp = await resolveSmtpRuntimeConfig();

  if (smtp) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.port === 465,
        auth: {
          user: smtp.user,
          pass: smtp.pass,
        },
      });

      const fromHeader = buildFromHeader(smtp, params.brandName);

      await transporter.sendMail({
        from: fromHeader,
        to: params.to,
        replyTo: params.replyTo || smtp.user,
        subject: params.subject,
        html: params.html,
      });

      return { sent: true, provider: "smtp" };
    } catch (err) {
      console.error("[AMELIA Email] Error enviando correo vía SMTP:", err);
      return {
        sent: false,
        provider: "smtp",
        reason: err instanceof Error ? err.message : "smtp_error",
      };
    }
  }

  // 2. Fallback: Resend (ideal when using a verified custom domain)
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (apiKey) {
    const fromEmail =
      process.env.NOTIFICATION_FROM_EMAIL?.trim() ||
      `${params.brandName} <onboarding@resend.dev>`;

    try {
      const resend = new Resend(apiKey);
      const { error } = await resend.emails.send({
        from: fromEmail,
        to: [params.to],
        replyTo: params.replyTo,
        subject: params.subject,
        html: params.html,
      });

      if (error) {
        console.error("[AMELIA Email] Error enviando correo vía Resend:", error);
        return { sent: false, provider: "resend", reason: error.message };
      }

      return { sent: true, provider: "resend" };
    } catch (err) {
      console.error("[AMELIA Email] Excepción al enviar correo vía Resend:", err);
      return {
        sent: false,
        provider: "resend",
        reason: err instanceof Error ? err.message : "unknown_error",
      };
    }
  }

  console.warn(
    "[AMELIA Email] Ni SMTP_USER/SMTP_PASS ni RESEND_API_KEY están configurados. Correo omitido para:",
    params.to
  );
  return { sent: false, reason: "missing_email_provider" };
}

/** Alert sent to studio admin when a client creates a new booking. */
export async function sendNewAppointmentNotification(
  payload: NewAppointmentEmailPayload
) {
  const smtp = await resolveSmtpRuntimeConfig();
  const recipient =
    payload.toEmail?.trim() ||
    smtp?.user ||
    process.env.NOTIFICATION_TO_EMAIL?.trim() ||
    "";

  if (!recipient) {
    return { sent: false, reason: "missing_recipient_email" };
  }

  const adminUrl = `${getBaseSiteUrl()}/admin`;
  const subject = `Nueva cita: ${payload.clientName} · ${payload.appointmentDate} (${formatTime12h(
    payload.startTime
  )})`;

  const html = `
    <div style="font-family:'Helvetica Neue',Arial,sans-serif;background:#f6efe7;padding:32px 16px;color:#1b1410;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #decbb6;border-radius:16px;overflow:hidden;">
        <div style="height:6px;background:linear-gradient(90deg,#1c1410,#a86434);"></div>
        <div style="background:#1c1410;color:#fcf7f1;padding:24px 28px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#df9f6c;">Nueva Reserva Recibida</p>
          <h1 style="margin:8px 0 0;font-size:22px;font-weight:500;letter-spacing:0.12em;">${escapeHtml(
            payload.brandName
          )}</h1>
        </div>
        <div style="padding:28px;">
          <p style="margin:0 0 20px;font-size:15px;color:#4a433d;">
            <strong>${escapeHtml(payload.clientName)}</strong> ha agendado una nueva cita.
          </p>

          ${renderSummaryRows(payload, true)}

          ${renderActionButton(adminUrl, "Abrir Panel Administrativo")}
        </div>
      </div>
    </div>
  `;

  return sendEmail({
    to: recipient,
    replyTo: payload.clientEmail,
    brandName: payload.brandName,
    subject,
    html,
  });
}

/** Notification sent to the client right after booking, stating status is pending confirmation. */
export async function sendClientBookingPendingEmail(
  payload: ClientNotificationEmailPayload
) {
  if (!payload.clientEmail?.trim()) {
    return { sent: false, reason: "missing_client_email" };
  }

  const myAppointmentsUrl = `${getBaseSiteUrl()}/reservar?tab=history`;
  const firstName = payload.clientName.trim().split(" ")[0] || "Hola";
  const subject = `Recibimos tu solicitud de cita en ${payload.brandName} (Pendiente por confirmación)`;

  const html = `
    <div style="font-family:'Helvetica Neue',Arial,sans-serif;background:#f6efe7;padding:32px 16px;color:#1b1410;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #decbb6;border-radius:16px;overflow:hidden;">
        <div style="height:6px;background:linear-gradient(90deg,#1c1410,#a86434);"></div>
        <div style="background:#1c1410;color:#fcf7f1;padding:24px 28px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#df9f6c;">Solicitud de Reserva Recibida</p>
          <h1 style="margin:8px 0 0;font-size:22px;font-weight:500;letter-spacing:0.12em;">${escapeHtml(
            payload.brandName
          )}</h1>
        </div>
        <div style="padding:28px;">
          <div style="display:inline-block;background:#fef3c7;border:1px solid #fcd34d;color:#92400e;font-size:12px;font-weight:600;padding:5px 12px;border-radius:999px;margin-bottom:16px;">
            ⏳ Pendiente por confirmación
          </div>

          <p style="margin:0 0 18px;font-size:15px;color:#4a433d;line-height:1.55;">
            Hola <strong>${escapeHtml(firstName)}</strong>, recibimos tu reserva en <strong>${escapeHtml(
              payload.brandName
            )}</strong>. Actualmente se encuentra <strong>pendiente por confirmación</strong>; te enviaremos otro correo tan pronto quede confirmada.
          </p>

          ${renderSummaryRows(payload, false)}

          ${renderActionButton(myAppointmentsUrl, "Ver detalles de mi cita")}
        </div>
      </div>
    </div>
  `;

  return sendEmail({
    to: payload.clientEmail.trim(),
    replyTo: payload.studioReplyTo,
    brandName: payload.brandName,
    subject,
    html,
  });
}

/** Notification sent to the client when the admin confirms the appointment. */
export async function sendClientBookingConfirmedEmail(
  payload: ClientNotificationEmailPayload
) {
  if (!payload.clientEmail?.trim()) {
    return { sent: false, reason: "missing_client_email" };
  }

  const myAppointmentsUrl = `${getBaseSiteUrl()}/reservar?tab=history`;
  const googleCalUrl = buildGoogleCalendarUrl({
    id: payload.id || `${payload.appointmentDate}-${payload.startTime}`,
    brandName: payload.brandName,
    appointmentDate: payload.appointmentDate,
    startTime: payload.startTime,
    endTime: payload.endTime,
    mainServiceName: payload.mainServiceName,
    addons: payload.addons,
    totalDurationMinutes: payload.totalDurationMinutes,
    totalPrice: payload.totalPrice,
    currencyCode: payload.currencyCode,
    currencyLocale: payload.currencyLocale,
    notes: payload.notes,
    timezone: payload.timezone || "America/Bogota",
    perspective: "client",
  });
  const firstName = payload.clientName.trim().split(" ")[0] || "Hola";
  const subject = `¡Tu cita en ${payload.brandName} ha sido confirmada! · ${payload.appointmentDate}`;

  const html = `
    <div style="font-family:'Helvetica Neue',Arial,sans-serif;background:#f6efe7;padding:32px 16px;color:#1b1410;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #decbb6;border-radius:16px;overflow:hidden;">
        <div style="height:6px;background:linear-gradient(90deg,#1c1410,#a86434);"></div>
        <div style="background:#1c1410;color:#fcf7f1;padding:24px 28px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#df9f6c;">Cita Confirmada</p>
          <h1 style="margin:8px 0 0;font-size:22px;font-weight:500;letter-spacing:0.12em;">${escapeHtml(
            payload.brandName
          )}</h1>
        </div>
        <div style="padding:28px;">
          <div style="display:inline-block;background:#d1fae5;border:1px solid #6ee7b7;color:#065f46;font-size:12px;font-weight:600;padding:5px 12px;border-radius:999px;margin-bottom:16px;">
            ✓ Cita confirmada
          </div>

          <p style="margin:0 0 18px;font-size:15px;color:#4a433d;line-height:1.55;">
            ¡Hola <strong>${escapeHtml(firstName)}</strong>! Tu cita en <strong>${escapeHtml(
              payload.brandName
            )}</strong> ha sido <strong>confirmada</strong>. ¡Te esperamos!
          </p>

          ${renderSummaryRows(payload, false)}

          ${renderActionButton(myAppointmentsUrl, "Ver detalles de mi cita")}

          <div style="margin-top:12px;text-align:center;">
            <a
              href="${escapeHtml(googleCalUrl)}"
              style="display:inline-block;border:1px solid #decbb6;background:#fcf7f1;color:#6f5b4c;text-decoration:none;font-weight:600;font-size:12px;padding:9px 18px;border-radius:999px;"
            >
              + Añadir a Google Calendar
            </a>
          </div>
        </div>
      </div>
    </div>
  `;

  return sendEmail({
    to: payload.clientEmail.trim(),
    replyTo: payload.studioReplyTo,
    brandName: payload.brandName,
    subject,
    html,
  });
}

/** Notification sent to the client when either the client or the admin cancels the appointment. */
export async function sendClientBookingCancelledEmail(
  payload: CancellationEmailPayload
) {
  if (!payload.clientEmail?.trim()) {
    return { sent: false, reason: "missing_client_email" };
  }

  const myAppointmentsUrl = `${getBaseSiteUrl()}/reservar?tab=history`;
  const firstName = payload.clientName.trim().split(" ")[0] || "Hola";
  const subject = `Cita cancelada en ${payload.brandName} · ${payload.appointmentDate}`;

  const introMessage =
    payload.cancelledBy === "client"
      ? `Hola <strong>${escapeHtml(firstName)}</strong>, confirmamos que cancelaste tu cita en <strong>${escapeHtml(
          payload.brandName
        )}</strong>. Cuando gustes puedes volver a agendar un nuevo horario.`
      : `Hola <strong>${escapeHtml(firstName)}</strong>, te informamos que tu cita en <strong>${escapeHtml(
          payload.brandName
        )}</strong> ha sido cancelada por el estudio. Puedes ingresar para reagendar en otro horario disponible.`;

  const html = `
    <div style="font-family:'Helvetica Neue',Arial,sans-serif;background:#f6efe7;padding:32px 16px;color:#1b1410;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #decbb6;border-radius:16px;overflow:hidden;">
        <div style="height:6px;background:linear-gradient(90deg,#1c1410,#a86434);"></div>
        <div style="background:#1c1410;color:#fcf7f1;padding:24px 28px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#df9f6c;">Actualización de Reserva</p>
          <h1 style="margin:8px 0 0;font-size:22px;font-weight:500;letter-spacing:0.12em;">${escapeHtml(
            payload.brandName
          )}</h1>
        </div>
        <div style="padding:28px;">
          <div style="display:inline-block;background:#ffe4e6;border:1px solid #fda4af;color:#9f1239;font-size:12px;font-weight:600;padding:5px 12px;border-radius:999px;margin-bottom:16px;">
            ✕ Cita cancelada
          </div>

          <p style="margin:0 0 18px;font-size:15px;color:#4a433d;line-height:1.55;">
            ${introMessage}
          </p>

          ${renderSummaryRows(payload, false)}

          ${renderActionButton(myAppointmentsUrl, "Ver detalles de mi cita")}
        </div>
      </div>
    </div>
  `;

  return sendEmail({
    to: payload.clientEmail.trim(),
    replyTo: payload.studioReplyTo,
    brandName: payload.brandName,
    subject,
    html,
  });
}

/** Notification sent to the admin when either the client or the admin cancels an appointment. */
export async function sendAdminBookingCancelledEmail(
  payload: CancellationEmailPayload
) {
  const smtp = await resolveSmtpRuntimeConfig();
  const recipient =
    payload.toEmail?.trim() ||
    smtp?.user ||
    process.env.NOTIFICATION_TO_EMAIL?.trim() ||
    "";

  if (!recipient) {
    return { sent: false, reason: "missing_recipient_email" };
  }

  const adminUrl = `${getBaseSiteUrl()}/admin`;
  const subject = `Cita cancelada: ${payload.clientName} · ${payload.appointmentDate} (${formatTime12h(
    payload.startTime
  )})`;

  const introMessage =
    payload.cancelledBy === "client"
      ? `<strong>${escapeHtml(
          payload.clientName
        )}</strong> ha cancelado su cita. El horario volvió a quedar disponible en la agenda.`
      : `Se registró la cancelación de la cita de <strong>${escapeHtml(
          payload.clientName
        )}</strong> desde el Panel Administrativo. El horario volvió a quedar disponible.`;

  const html = `
    <div style="font-family:'Helvetica Neue',Arial,sans-serif;background:#f6efe7;padding:32px 16px;color:#1b1410;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #decbb6;border-radius:16px;overflow:hidden;">
        <div style="height:6px;background:linear-gradient(90deg,#1c1410,#a86434);"></div>
        <div style="background:#1c1410;color:#fcf7f1;padding:24px 28px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#df9f6c;">Cancelación de Cita</p>
          <h1 style="margin:8px 0 0;font-size:22px;font-weight:500;letter-spacing:0.12em;">${escapeHtml(
            payload.brandName
          )}</h1>
        </div>
        <div style="padding:28px;">
          <div style="display:inline-block;background:#ffe4e6;border:1px solid #fda4af;color:#9f1239;font-size:12px;font-weight:600;padding:5px 12px;border-radius:999px;margin-bottom:16px;">
            ✕ Cita cancelada (${payload.cancelledBy === "client" ? "por la clienta" : "por administración"})
          </div>

          <p style="margin:0 0 18px;font-size:15px;color:#4a433d;line-height:1.55;">
            ${introMessage}
          </p>

          ${renderSummaryRows(payload, true)}

          ${renderActionButton(adminUrl, "Abrir Panel Administrativo")}
        </div>
      </div>
    </div>
  `;

  return sendEmail({
    to: recipient,
    replyTo: payload.clientEmail,
    brandName: payload.brandName,
    subject,
    html,
  });
}

/** Reminder email sent automatically to clients ahead of their scheduled appointment. */
export async function sendAppointmentReminderEmail(
  payload: ReminderEmailPayload
) {
  if (!payload.clientEmail?.trim()) {
    return { sent: false, reason: "missing_client_email" };
  }

  const myAppointmentsUrl = `${getBaseSiteUrl()}/reservar?tab=history`;
  const googleCalUrl = buildGoogleCalendarUrl({
    id: payload.id,
    brandName: payload.brandName,
    appointmentDate: payload.appointmentDate,
    startTime: payload.startTime,
    endTime: payload.endTime,
    mainServiceName: payload.mainServiceName,
    addons: payload.addons,
    totalDurationMinutes: payload.totalDurationMinutes,
    totalPrice: payload.totalPrice,
    currencyCode: payload.currencyCode,
    currencyLocale: payload.currencyLocale,
    notes: payload.notes,
    timezone: payload.timezone || "America/Bogota",
    perspective: "client",
  });

  const firstName = payload.clientName.trim().split(" ")[0] || "Hola";
  const subject = `Recordatorio de tu cita en ${payload.brandName} · ${payload.appointmentDate} (${formatTime12h(
    payload.startTime
  )})`;

  const html = `
    <div style="font-family:'Helvetica Neue',Arial,sans-serif;background:#f6efe7;padding:32px 16px;color:#1b1410;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #decbb6;border-radius:16px;overflow:hidden;">
        <div style="height:6px;background:linear-gradient(90deg,#1c1410,#a86434);"></div>
        <div style="background:#1c1410;color:#fcf7f1;padding:24px 28px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#df9f6c;">Recordatorio de Cita</p>
          <h1 style="margin:8px 0 0;font-size:22px;font-weight:500;letter-spacing:0.12em;">${escapeHtml(
            payload.brandName
          )}</h1>
        </div>
        <div style="padding:28px;">
          <div style="display:inline-block;background:#f9efe4;border:1px solid #dfbe9a;color:#8c4f24;font-size:12px;font-weight:600;padding:5px 12px;border-radius:999px;margin-bottom:16px;">
            🔔 Tu cita es muy pronto
          </div>

          <p style="margin:0 0 18px;font-size:15px;color:#4a433d;line-height:1.55;">
            ¡Hola <strong>${escapeHtml(firstName)}</strong>! Te recordamos que tienes una cita programada en <strong>${escapeHtml(
              payload.brandName
            )}</strong>. Aquí tienes los detalles:
          </p>

          ${renderSummaryRows(payload, false)}

          ${renderActionButton(myAppointmentsUrl, "Ver detalles de mi cita")}

          <div style="margin-top:12px;text-align:center;">
            <a
              href="${escapeHtml(googleCalUrl)}"
              style="display:inline-block;border:1px solid #decbb6;background:#fcf7f1;color:#6f5b4c;text-decoration:none;font-weight:600;font-size:12px;padding:9px 18px;border-radius:999px;"
            >
              + Añadir a Google Calendar
            </a>
          </div>
        </div>
      </div>
    </div>
  `;

  return sendEmail({
    to: payload.clientEmail.trim(),
    replyTo: payload.studioReplyTo,
    brandName: payload.brandName,
    subject,
    html,
  });
}

export interface BlockedScheduleBroadcastPayload {
  brandName: string;
  studioReplyTo?: string;
  blocks: {
    blocked_date: string;
    start_time: string | null;
    end_time: string | null;
    reason: string;
    show_reason_to_client: boolean;
  }[];
  recipients: { email: string; full_name: string }[];
}

export interface BroadcastEmailResult {
  total: number;
  sent: number;
  failed: number;
}

/**
 * Broadcasts a schedule closure / blocked hours notice to all registered clients.
 * Respects show_reason_to_client so private admin reasons are never leaked.
 */
export async function sendBlockedScheduleBroadcastEmail(
  payload: BlockedScheduleBroadcastPayload
): Promise<BroadcastEmailResult> {
  const uniqueRecipients = Array.from(
    new Map(
      payload.recipients
        .filter((r) => r.email && r.email.includes("@"))
        .map((r) => [r.email.trim().toLowerCase(), r])
    ).values()
  );

  if (uniqueRecipients.length === 0 || payload.blocks.length === 0) {
    return { total: uniqueRecipients.length, sent: 0, failed: 0 };
  }

  const bookingUrl = `${getBaseSiteUrl()}/reservar`;
  const sortedBlocks = [...payload.blocks].sort((a, b) =>
    a.blocked_date.localeCompare(b.blocked_date)
  );

  const itemsHtml = sortedBlocks
    .map((b) => {
      const dateLabel = formatDateSpanish(b.blocked_date);
      const timeLabel =
        b.start_time && b.end_time
          ? `${formatTime12h(b.start_time)} – ${formatTime12h(b.end_time)}`
          : "Todo el día";
      const publicReason =
        b.show_reason_to_client && b.reason.trim()
          ? `<div style="margin-top:4px;font-size:13px;color:#6f5b4c;">Motivo: ${escapeHtml(
              b.reason.trim()
            )}</div>`
          : "";

      return `
        <li style="padding:10px 0;border-bottom:1px solid #efe3d5;list-style:none;">
          <div style="font-size:14px;font-weight:600;color:#1b1410;text-transform:capitalize;">${escapeHtml(
            dateLabel
          )}</div>
          <div style="margin-top:2px;font-size:13px;color:#8c4f24;font-weight:600;">${escapeHtml(
            timeLabel
          )}</div>
          ${publicReason}
        </li>
      `;
    })
    .join("");

  const firstBlock = sortedBlocks[0];
  const subject =
    sortedBlocks.length === 1
      ? `Aviso de horario en ${payload.brandName} · ${firstBlock.blocked_date}`
      : `Aviso de fechas sin atención en ${payload.brandName} (${sortedBlocks.length} días)`;

  const buildHtmlForRecipient = (fullName: string) => {
    const firstName = fullName.trim().split(" ")[0] || "Hola";
    return `
      <div style="font-family:'Helvetica Neue',Arial,sans-serif;background:#f6efe7;padding:32px 16px;color:#1b1410;">
        <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #decbb6;border-radius:16px;overflow:hidden;">
          <div style="height:6px;background:linear-gradient(90deg,#1c1410,#a86434);"></div>
          <div style="background:#1c1410;color:#fcf7f1;padding:24px 28px;">
            <p style="margin:0;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#df9f6c;">Aviso Importante</p>
            <h1 style="margin:8px 0 0;font-size:22px;font-weight:500;letter-spacing:0.12em;">${escapeHtml(
              payload.brandName
            )}</h1>
          </div>
          <div style="padding:28px;">
            <p style="margin:0 0 16px;font-size:15px;color:#4a433d;line-height:1.55;">
              ¡Hola <strong>${escapeHtml(firstName)}</strong>! Te informamos que no habrá atención disponible en <strong>${escapeHtml(
                payload.brandName
              )}</strong> durante el siguiente horario para que puedas programar tus citas con tranquilidad:
            </p>

            <ul style="margin:0 0 20px;padding:0;border-top:1px solid #efe3d5;">
              ${itemsHtml}
            </ul>

            <p style="margin:0 0 8px;font-size:13px;color:#6f5b4c;line-height:1.5;">
              El resto de días y horarios siguen abiertos normalmente en nuestra agenda en línea.
            </p>

            ${renderActionButton(bookingUrl, "Ver horarios disponibles")}
          </div>
        </div>
      </div>
    `;
  };

  let sent = 0;
  let failed = 0;

  const smtp = await resolveSmtpRuntimeConfig();

  if (smtp) {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465,
      auth: { user: smtp.user, pass: smtp.pass },
    });
    const fromHeader = buildFromHeader(smtp, payload.brandName);

    // Send in small batches of 5 to stay fast and respect Gmail limits
    const batchSize = 5;
    for (let i = 0; i < uniqueRecipients.length; i += batchSize) {
      const batch = uniqueRecipients.slice(i, i + batchSize);
      const results = await Promise.allSettled(
        batch.map((recipient) =>
          transporter.sendMail({
            from: fromHeader,
            to: recipient.email.trim(),
            replyTo: payload.studioReplyTo || smtp.user,
            subject,
            html: buildHtmlForRecipient(recipient.full_name || "Clienta"),
          })
        )
      );
      for (const r of results) {
        if (r.status === "fulfilled") sent += 1;
        else failed += 1;
      }
    }

    return { total: uniqueRecipients.length, sent, failed };
  }

  // Fallback to sendEmail (Resend)
  for (const recipient of uniqueRecipients) {
    const res = await sendEmail({
      to: recipient.email.trim(),
      replyTo: payload.studioReplyTo,
      brandName: payload.brandName,
      subject,
      html: buildHtmlForRecipient(recipient.full_name || "Clienta"),
    });
    if (res.sent) sent += 1;
    else failed += 1;
  }

  return { total: uniqueRecipients.length, sent, failed };
}

export interface AppointmentChangeItem {
  field: string;
  before: string;
  after: string;
}

export interface ModifiedAppointmentAdminEmailPayload
  extends AppointmentEmailDetails {
  toEmail: string;
  wasConfirmed: boolean;
  changes: AppointmentChangeItem[];
}

/**
 * Sent to the studio admin when a client modifies an existing booking.
 * Highlights clearly that it was modified, lists every Before -> After change,
 * and asks for fresh confirmation.
 */
export async function sendAppointmentModifiedAdminEmail(
  payload: ModifiedAppointmentAdminEmailPayload
) {
  const adminUrl = `${getBaseSiteUrl()}/admin`;
  const subject = `CITA MODIFICADA${
    payload.wasConfirmed ? " (estaba confirmada)" : ""
  } — ${payload.clientName} (${payload.appointmentDate})`;

  const diffRowsHtml =
    payload.changes.length > 0
      ? payload.changes
          .map(
            (c) => `
              <tr>
                <td style="padding:8px 10px;border-bottom:1px solid #efe3d5;font-weight:600;color:#6f5b4c;font-size:13px;width:28%;">${escapeHtml(
                  c.field
                )}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #efe3d5;color:#9b2c2c;text-decoration:line-through;font-size:13px;width:36%;">${escapeHtml(
                  c.before
                )}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #efe3d5;color:#14532d;font-weight:600;font-size:13px;width:36%;">${escapeHtml(
                  c.after
                )}</td>
              </tr>
            `
          )
          .join("")
      : `<tr><td colspan="3" style="padding:10px;font-size:13px;color:#6f5b4c;">La clienta actualizó su reserva y requiere nueva confirmación.</td></tr>`;

  const html = `
    <div style="font-family:'Helvetica Neue',Arial,sans-serif;background:#f6efe7;padding:32px 16px;color:#1b1410;">
      <div style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #decbb6;border-radius:16px;overflow:hidden;">
        <div style="height:6px;background:linear-gradient(90deg,#1c1410,#a86434);"></div>
        <div style="background:#1c1410;color:#fcf7f1;padding:24px 28px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#df9f6c;">Cita Modificada · Nueva Confirmación Requerida</p>
          <h1 style="margin:8px 0 0;font-size:22px;font-weight:500;letter-spacing:0.12em;">${escapeHtml(
            payload.brandName
          )}</h1>
        </div>
        <div style="padding:28px;">
          <div style="display:inline-block;background:#fef3c7;border:1px solid #f59e0b;color:#92400e;font-size:12px;font-weight:600;padding:5px 12px;border-radius:999px;margin-bottom:16px;">
            ✏️ Cita modificada por la clienta${
              payload.wasConfirmed ? " · Estaba confirmada" : ""
            }
          </div>

          <p style="margin:0 0 18px;font-size:15px;color:#4a433d;line-height:1.55;">
            <strong>${escapeHtml(
              payload.clientName
            )}</strong> modificó su reserva. La cita pasó automáticamente a estado <strong>Pendiente por confirmar</strong> hasta que la revises y apruebes nuevamente.
          </p>

          <p style="margin:0 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.14em;color:#a86434;">
            Cambios realizados
          </p>
          <table style="width:100%;border-collapse:collapse;margin-bottom:22px;background:#fcf7f1;border:1px solid #efe3d5;border-radius:10px;overflow:hidden;">
            <thead>
              <tr style="background:#f4e8da;text-align:left;">
                <th style="padding:8px 10px;font-size:11px;text-transform:uppercase;color:#6f5b4c;">Campo</th>
                <th style="padding:8px 10px;font-size:11px;text-transform:uppercase;color:#6f5b4c;">Antes</th>
                <th style="padding:8px 10px;font-size:11px;text-transform:uppercase;color:#6f5b4c;">Ahora</th>
              </tr>
            </thead>
            <tbody>
              ${diffRowsHtml}
            </tbody>
          </table>

          <p style="margin:0 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.14em;color:#6f5b4c;">
            Resumen actualizado de la cita
          </p>
          ${renderSummaryRows(payload, true)}

          ${renderActionButton(adminUrl, "Revisar y confirmar en Panel Admin")}
        </div>
      </div>
    </div>
  `;

  return sendEmail({
    to: payload.toEmail,
    replyTo: payload.clientEmail,
    brandName: payload.brandName,
    subject,
    html,
  });
}

/** Sent to the client when they modify their booking, reminding them it needs re-confirmation. */
export async function sendAppointmentModifiedClientEmail(
  payload: ClientNotificationEmailPayload
) {
  if (!payload.clientEmail?.trim()) {
    return { sent: false, reason: "missing_client_email" };
  }

  const myAppointmentsUrl = `${getBaseSiteUrl()}/reservar?tab=history`;
  const firstName = payload.clientName.trim().split(" ")[0] || "Hola";
  const subject = `Modificación recibida (pendiente por confirmar) — ${payload.brandName}`;

  const html = `
    <div style="font-family:'Helvetica Neue',Arial,sans-serif;background:#f6efe7;padding:32px 16px;color:#1b1410;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #decbb6;border-radius:16px;overflow:hidden;">
        <div style="height:6px;background:linear-gradient(90deg,#1c1410,#a86434);"></div>
        <div style="background:#1c1410;color:#fcf7f1;padding:24px 28px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#df9f6c;">Reserva Modificada</p>
          <h1 style="margin:8px 0 0;font-size:22px;font-weight:500;letter-spacing:0.12em;">${escapeHtml(
            payload.brandName
          )}</h1>
        </div>
        <div style="padding:28px;">
          <div style="display:inline-block;background:#fef3c7;border:1px solid #f59e0b;color:#92400e;font-size:12px;font-weight:600;padding:5px 12px;border-radius:999px;margin-bottom:16px;">
            ⏳ Pendiente por nueva confirmación
          </div>

          <p style="margin:0 0 18px;font-size:15px;color:#4a433d;line-height:1.55;">
            ¡Hola <strong>${escapeHtml(firstName)}</strong>! Recibimos los cambios de tu cita en <strong>${escapeHtml(
              payload.brandName
            )}</strong>. Como tu reserva fue modificada, la enviamos nuevamente al estudio para su confirmación. Te avisaremos por correo en cuanto sea confirmada.
          </p>

          ${renderSummaryRows(payload, false)}

          ${renderActionButton(myAppointmentsUrl, "Ver mis citas")}
        </div>
      </div>
    </div>
  `;

  return sendEmail({
    to: payload.clientEmail.trim(),
    replyTo: payload.studioReplyTo,
    brandName: payload.brandName,
    subject,
    html,
  });
}

/** Sent to the client when the administrator modifies an existing appointment. */
export async function sendClientBookingUpdatedByAdminEmail(
  payload: ClientNotificationEmailPayload & { statusLabel: string }
) {
  if (!payload.clientEmail?.trim()) {
    return { sent: false, reason: "missing_client_email" };
  }

  const myAppointmentsUrl = `${getBaseSiteUrl()}/reservar?tab=history`;
  const googleCalUrl = buildGoogleCalendarUrl({
    id: payload.id ?? "amelia-booking",
    brandName: payload.brandName,
    appointmentDate: payload.appointmentDate,
    startTime: payload.startTime,
    endTime: payload.endTime,
    mainServiceName: payload.mainServiceName,
    addons: payload.addons,
    totalDurationMinutes: payload.totalDurationMinutes,
    totalPrice: payload.totalPrice,
    currencyCode: payload.currencyCode,
    currencyLocale: payload.currencyLocale,
    clientName: payload.clientName,
    clientEmail: payload.clientEmail,
    notes: payload.notes,
    timezone: payload.timezone || "America/Bogota",
    perspective: "client",
  });

  const firstName = payload.clientName.trim().split(" ")[0] || "Hola";
  const subject = `Tu cita fue actualizada — ${payload.brandName}`;

  const html = `
    <div style="font-family:'Helvetica Neue',Arial,sans-serif;background:#f6efe7;padding:32px 16px;color:#1b1410;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #decbb6;border-radius:16px;overflow:hidden;">
        <div style="height:6px;background:linear-gradient(90deg,#1c1410,#a86434);"></div>
        <div style="background:#1c1410;color:#fcf7f1;padding:24px 28px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#df9f6c;">Actualización de Cita</p>
          <h1 style="margin:8px 0 0;font-size:22px;font-weight:500;letter-spacing:0.12em;">${escapeHtml(
            payload.brandName
          )}</h1>
        </div>
        <div style="padding:28px;">
          <div style="display:inline-block;background:#f6efe7;border:1px solid #decbb6;color:#1c1410;font-size:12px;font-weight:600;padding:5px 12px;border-radius:999px;margin-bottom:16px;">
            ✦ Estado: ${escapeHtml(payload.statusLabel)}
          </div>

          <p style="margin:0 0 18px;font-size:15px;color:#4a433d;line-height:1.55;">
            ¡Hola <strong>${escapeHtml(firstName)}</strong>! Hemos actualizado los detalles de tu reserva en <strong>${escapeHtml(
              payload.brandName
            )}</strong>. Aquí tienes el resumen vigente de tu cita:
          </p>

          ${renderSummaryRows(payload, false)}

          <div style="text-align:center;margin-top:24px;">
            <a href="${escapeHtml(
              googleCalUrl
            )}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#a86434;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;border-radius:999px;margin:4px;">
              Agregar a Google Calendar
            </a>
            <a href="${escapeHtml(
              myAppointmentsUrl
            )}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#1c1410;color:#fcf7f1;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;border-radius:999px;margin:4px;">
              Ver mis citas
            </a>
          </div>
        </div>
      </div>
    </div>
  `;

  return sendEmail({
    to: payload.clientEmail.trim(),
    replyTo: payload.studioReplyTo,
    brandName: payload.brandName,
    subject,
    html,
  });
}

export interface PromoAnnouncementEmailPayload {
  brandName: string;
  studioReplyTo?: string;
  title: string;
  message: string;
  badgeLabel?: string;
  ctaLabel?: string;
  ctaPath?: string;
  promo?: {
    code: string;
    title: string;
    discountLabel: string;
    validUntil?: string | null;
  } | null;
  recipients: { email: string; full_name: string }[];
}

/** Sends a branded promotional or legal notice campaign to registered clients. */
export async function sendPromotionalAnnouncementEmail(
  payload: PromoAnnouncementEmailPayload
): Promise<BroadcastEmailResult> {
  const uniqueRecipients = Array.from(
    new Map(
      payload.recipients
        .filter((r) => r.email && r.email.includes("@"))
        .map((r) => [r.email.trim().toLowerCase(), r])
    ).values()
  );

  if (uniqueRecipients.length === 0) {
    return { total: 0, sent: 0, failed: 0 };
  }

  const targetPath =
    payload.ctaPath && payload.ctaPath.startsWith("/")
      ? payload.ctaPath
      : "/reservar";
  const ctaUrl = `${getBaseSiteUrl()}${targetPath}`;
  const badgeLabel = payload.badgeLabel?.trim() || "Promoción Especial";
  const ctaLabel = payload.ctaLabel?.trim() || "Agendar mi cita ahora";
  const subject = `${payload.title} — ${payload.brandName}`;

  const promoBoxHtml = payload.promo
    ? `
      <div style="margin:20px 0;padding:18px 20px;border:2px dashed #a86434;border-radius:14px;background:#fcf7f1;text-align:center;">
        <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;color:#a86434;">
          ${escapeHtml(payload.promo.title)}
        </p>
        <p style="margin:8px 0 6px;font-size:26px;font-weight:700;letter-spacing:0.14em;color:#1c1410;">
          ${escapeHtml(payload.promo.code)}
        </p>
        <p style="margin:0;font-size:14px;font-weight:600;color:#8c4f24;">
          ${escapeHtml(payload.promo.discountLabel)}
        </p>
        ${
          payload.promo.validUntil
            ? `<p style="margin:6px 0 0;font-size:12px;color:#6f5b4c;">Válido hasta el ${escapeHtml(
                payload.promo.validUntil
              )}</p>`
            : ""
        }
      </div>
    `
    : "";

  const formattedMessage = escapeHtml(payload.message).replace(/\n/g, "<br/>");

  const buildHtml = (fullName: string) => {
    const firstName = fullName.trim().split(" ")[0] || "Hola";
    return `
      <div style="font-family:'Helvetica Neue',Arial,sans-serif;background:#f6efe7;padding:32px 16px;color:#1b1410;">
        <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #decbb6;border-radius:16px;overflow:hidden;">
          <div style="height:6px;background:linear-gradient(90deg,#1c1410,#a86434);"></div>
          <div style="background:#1c1410;color:#fcf7f1;padding:24px 28px;">
            <p style="margin:0;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#df9f6c;">${escapeHtml(
              badgeLabel
            )}</p>
            <h1 style="margin:8px 0 0;font-size:22px;font-weight:500;letter-spacing:0.12em;">${escapeHtml(
              payload.brandName
            )}</h1>
          </div>
          <div style="padding:28px;">
            <h2 style="margin:0 0 12px;font-size:20px;color:#1b1410;">${escapeHtml(
              payload.title
            )}</h2>
            <p style="margin:0 0 14px;font-size:15px;color:#4a433d;line-height:1.6;">
              ¡Hola <strong>${escapeHtml(firstName)}</strong>!
            </p>
            <p style="margin:0 0 16px;font-size:14px;color:#4a433d;line-height:1.6;">
              ${formattedMessage}
            </p>

            ${promoBoxHtml}

            ${renderActionButton(ctaUrl, ctaLabel)}
          </div>
        </div>
      </div>
    `;
  };

  let sent = 0;
  let failed = 0;

  const smtp = await resolveSmtpRuntimeConfig();

  if (smtp) {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465,
      auth: { user: smtp.user, pass: smtp.pass },
    });
    const fromHeader = buildFromHeader(smtp, payload.brandName);

    const batchSize = 5;
    for (let i = 0; i < uniqueRecipients.length; i += batchSize) {
      const batch = uniqueRecipients.slice(i, i + batchSize);
      const results = await Promise.allSettled(
        batch.map((recipient) =>
          transporter.sendMail({
            from: fromHeader,
            to: recipient.email.trim(),
            replyTo: payload.studioReplyTo || smtp.user,
            subject,
            html: buildHtml(recipient.full_name || "Clienta"),
          })
        )
      );
      for (const r of results) {
        if (r.status === "fulfilled") sent += 1;
        else failed += 1;
      }
    }

    return { total: uniqueRecipients.length, sent, failed };
  }

  for (const recipient of uniqueRecipients) {
    const res = await sendEmail({
      to: recipient.email.trim(),
      replyTo: payload.studioReplyTo,
      brandName: payload.brandName,
      subject,
      html: buildHtml(recipient.full_name || "Clienta"),
    });
    if (res.sent) sent += 1;
    else failed += 1;
  }

  return { total: uniqueRecipients.length, sent, failed };
}

/** Sends a test email from the active SMTP settings so the admin can verify delivery immediately. */
export async function sendTestNotificationEmail(payload: {
  toEmail: string;
  brandName: string;
  studioReplyTo?: string;
}) {
  invalidateSmtpConfigCache();
  const smtp = await resolveSmtpRuntimeConfig();
  const senderLabel = smtp?.user || "proveedor configurado";
  const subject = `✅ Correo de prueba · ${payload.brandName}`;

  const html = `
    <div style="font-family:'Helvetica Neue',Arial,sans-serif;background:#f6efe7;padding:32px 16px;color:#1b1410;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #decbb6;border-radius:16px;overflow:hidden;">
        <div style="height:6px;background:linear-gradient(90deg,#1c1410,#a86434);"></div>
        <div style="background:#1c1410;color:#fcf7f1;padding:24px 28px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#df9f6c;">Prueba de Configuración</p>
          <h1 style="margin:8px 0 0;font-size:22px;font-weight:500;letter-spacing:0.12em;">${escapeHtml(
            payload.brandName
          )}</h1>
        </div>
        <div style="padding:28px;">
          <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">
            ¡Tu buzón de notificaciones quedó configurado correctamente! 🎉
          </p>
          <p style="margin:0 0 12px;font-size:14px;color:#4a433d;line-height:1.6;">
            Este correo fue enviado desde <strong>${escapeHtml(
              senderLabel
            )}</strong> usando tu nueva configuración de correo del panel de administración.
          </p>
          <p style="margin:0;font-size:13px;color:#6f5b4c;line-height:1.5;">
            A partir de este momento, las confirmaciones, recordatorios, cambios de cita y avisos promocionales para tus clientas saldrán desde esta cuenta.
          </p>
        </div>
      </div>
    </div>
  `;

  return sendEmail({
    to: payload.toEmail.trim(),
    replyTo: payload.studioReplyTo,
    brandName: payload.brandName,
    subject,
    html,
  });
}

/** Sends a restock / expiration alert summary email to the studio admin. */
export async function sendInventoryLowStockEmail(payload: {
  toEmail: string;
  brandName: string;
  lowStockItems: {
    name: string;
    quantityLabel: string;
    statusLabel: string;
  }[];
  expiringItems: {
    name: string;
    expirationDate: string;
    isExpired: boolean;
  }[];
}) {
  const adminUrl = `${getBaseSiteUrl()}/admin`;
  const totalAlerts =
    payload.lowStockItems.length + payload.expiringItems.length;
  const subject = `📦 Recordatorio de Inventario (${totalAlerts} alerta${
    totalAlerts === 1 ? "" : "s"
  }) · ${payload.brandName}`;

  const lowStockHtml =
    payload.lowStockItems.length > 0
      ? `
        <h3 style="margin:0 0 10px;font-size:15px;color:#9a3412;">⚠️ Insumos por agotarse / agotados (${payload.lowStockItems.length})</h3>
        <table style="width:100%;border-collapse:collapse;margin-bottom:20px;font-size:13px;">
          ${payload.lowStockItems
            .map(
              (item) => `
            <tr>
              <td style="padding:8px 0;border-bottom:1px solid #efe3d5;font-weight:600;color:#1b1410;">${escapeHtml(
                item.name
              )}</td>
              <td style="padding:8px 0;border-bottom:1px solid #efe3d5;text-align:right;color:#9a3412;font-weight:600;">${escapeHtml(
                item.quantityLabel
              )} · ${escapeHtml(item.statusLabel)}</td>
            </tr>`
            )
            .join("")}
        </table>
      `
      : "";

  const expiringHtml =
    payload.expiringItems.length > 0
      ? `
        <h3 style="margin:0 0 10px;font-size:15px;color:#b91c1c;">⏰ Insumos próximos a vencer / vencidos (${payload.expiringItems.length})</h3>
        <table style="width:100%;border-collapse:collapse;margin-bottom:20px;font-size:13px;">
          ${payload.expiringItems
            .map(
              (item) => `
            <tr>
              <td style="padding:8px 0;border-bottom:1px solid #efe3d5;font-weight:600;color:#1b1410;">${escapeHtml(
                item.name
              )}</td>
              <td style="padding:8px 0;border-bottom:1px solid #efe3d5;text-align:right;color:${
                item.isExpired ? "#b91c1c" : "#9a3412"
              };font-weight:600;">${
                item.isExpired ? "Vencido" : "Vence"
              }: ${escapeHtml(item.expirationDate)}</td>
            </tr>`
            )
            .join("")}
        </table>
      `
      : "";

  const html = `
    <div style="font-family:'Helvetica Neue',Arial,sans-serif;background:#f6efe7;padding:32px 16px;color:#1b1410;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #decbb6;border-radius:16px;overflow:hidden;">
        <div style="height:6px;background:linear-gradient(90deg,#1c1410,#a86434);"></div>
        <div style="background:#1c1410;color:#fcf7f1;padding:24px 28px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#df9f6c;">Gestión de Insumos</p>
          <h1 style="margin:8px 0 0;font-size:22px;font-weight:500;letter-spacing:0.12em;">${escapeHtml(
            payload.brandName
          )}</h1>
        </div>
        <div style="padding:28px;">
          <p style="margin:0 0 16px;font-size:14px;color:#4a433d;line-height:1.6;">
            Aquí tienes el resumen actual de insumos que requieren reposición o revisión de fecha de vencimiento:
          </p>
          ${lowStockHtml}
          ${expiringHtml}
          ${renderActionButton(adminUrl, "Abrir Gestión de Insumos")}
        </div>
      </div>
    </div>
  `;

  return sendEmail({
    to: payload.toEmail.trim(),
    replyTo: payload.toEmail.trim(),
    brandName: payload.brandName,
    subject,
    html,
  });
}
