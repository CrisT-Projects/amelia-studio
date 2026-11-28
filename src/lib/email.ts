import nodemailer from "nodemailer";
import { Resend } from "resend";
import { formatDateSpanish, formatTime12h } from "./availability";
import { formatCurrency, formatDuration } from "./themes";
import type { AppointmentAddon } from "./types";

export interface NewAppointmentEmailPayload {
  toEmail: string;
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
}

export async function sendNewAppointmentNotification(
  payload: NewAppointmentEmailPayload
): Promise<{ sent: boolean; provider?: "smtp" | "resend"; reason?: string }> {
  const recipient =
    payload.toEmail?.trim() ||
    process.env.NOTIFICATION_TO_EMAIL?.trim() ||
    "yosisgamarra@gmail.com";

  const baseSiteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "https://amelia-studio-nine.vercel.app"
  ).replace(/\/+$/, "");
  const adminUrl = `${baseSiteUrl}/admin`;

  const dateLabel = formatDateSpanish(payload.appointmentDate);
  const timeRange = `${formatTime12h(payload.startTime)} – ${formatTime12h(payload.endTime)}`;
  const totalFormatted = formatCurrency(
    payload.totalPrice,
    payload.currencyCode,
    payload.currencyLocale
  );
  const durationFormatted = formatDuration(payload.totalDurationMinutes);

  const subject = `Nueva cita: ${payload.clientName} · ${payload.appointmentDate} (${formatTime12h(
    payload.startTime
  )})`;

  const addonsHtml =
    payload.addons.length > 0
      ? payload.addons
          .map(
            (addon) =>
              `<li style="margin:4px 0;color:#4a433d;">${escapeHtml(addon.name)}${
                addon.quantity > 1 ? ` × ${addon.quantity}` : ""
              } (${formatDuration(addon.unit_duration * addon.quantity)} · ${formatCurrency(
                addon.unit_price * addon.quantity,
                payload.currencyCode,
                payload.currencyLocale
              )})</li>`
          )
          .join("")
      : `<li style="margin:4px 0;color:#857a70;">Sin adicionales</li>`;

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

          <table style="width:100%;border-collapse:collapse;margin-bottom:20px;font-size:14px;">
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #efe3d5;color:#6f5b4c;width:36%;">Clienta</td>
              <td style="padding:10px 0;border-bottom:1px solid #efe3d5;font-weight:600;">${escapeHtml(
                payload.clientName
              )}<br/><span style="font-weight:400;color:#6f5b4c;font-size:13px;">${escapeHtml(
                payload.clientEmail
              )}</span></td>
            </tr>
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #efe3d5;color:#6f5b4c;">Fecha</td>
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
                  <p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:0.08em;color:#a86434;">Notas de la clienta</p>
                  <p style="margin:0;font-size:14px;color:#1b1410;">${escapeHtml(payload.notes.trim())}</p>
                </div>`
              : ""
          }

          <div style="margin-top:24px;text-align:center;">
            <a
              href="${escapeHtml(adminUrl)}"
              style="display:inline-block;background:#a86434;color:#fffbf7;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:999px;"
            >
              Abrir Panel Administrativo &rarr;
            </a>
          </div>

          <p style="margin:18px 0 0;font-size:12px;color:#857a70;text-align:center;line-height:1.5;">
            Ingresa a tu Panel Administrativo para confirmar, completar o gestionar esta cita:<br/>
            <a href="${escapeHtml(adminUrl)}" style="color:#a86434;text-decoration:underline;">${escapeHtml(
              adminUrl
            )}</a>
          </p>
        </div>
      </div>
    </div>
  `;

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
        `${payload.brandName} <${smtpUser}>`;

      await transporter.sendMail({
        from: fromHeader,
        to: recipient,
        replyTo: payload.clientEmail,
        subject,
        html,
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
      `${payload.brandName} <onboarding@resend.dev>`;

    try {
      const resend = new Resend(apiKey);
      const { error } = await resend.emails.send({
        from: fromEmail,
        to: [recipient],
        subject,
        html,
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
    "[AMELIA Email] Ni SMTP_USER/SMTP_PASS ni RESEND_API_KEY están configurados. Alerta omitida para:",
    recipient
  );
  return { sent: false, reason: "missing_email_provider" };
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
