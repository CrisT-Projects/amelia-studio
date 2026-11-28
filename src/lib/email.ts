import nodemailer from "nodemailer";
import { Resend } from "resend";
import { formatDateSpanish, formatTime12h } from "./availability";
import { buildGoogleCalendarUrl } from "./calendar";
import { formatCurrency, formatDuration } from "./themes";
import type { AppointmentAddon } from "./types";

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
  // 1. Primary: Gmail / Custom SMTP (works without a custom domain)
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.replace(/\s+/g, "").trim();

  if (smtpUser && smtpPass) {
    try {
      const smtpHost = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
      const smtpPort = Number(process.env.SMTP_PORT || 465);
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      const fromHeader =
        process.env.NOTIFICATION_FROM_EMAIL?.trim() ||
        `${params.brandName} <${smtpUser}>`;

      await transporter.sendMail({
        from: fromHeader,
        to: params.to,
        replyTo: params.replyTo,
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
  const recipient =
    payload.toEmail?.trim() ||
    process.env.NOTIFICATION_TO_EMAIL?.trim() ||
    "yosisgamarra@gmail.com";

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
  const recipient =
    payload.toEmail?.trim() ||
    process.env.NOTIFICATION_TO_EMAIL?.trim() ||
    "yosisgamarra@gmail.com";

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
