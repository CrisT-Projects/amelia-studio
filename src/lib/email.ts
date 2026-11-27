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
): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const recipient =
    payload.toEmail?.trim() ||
    process.env.NOTIFICATION_TO_EMAIL?.trim() ||
    "yosisgamarra@gmail.com";

  if (!apiKey) {
    console.warn(
      "[AMELIA Email] RESEND_API_KEY no configurada. Correo de alerta omitido para:",
      recipient
    );
    return { sent: false, reason: "missing_api_key" };
  }

  const fromEmail =
    process.env.NOTIFICATION_FROM_EMAIL?.trim() ||
    `${payload.brandName} <onboarding@resend.dev>`;

  const dateLabel = formatDateSpanish(payload.appointmentDate);
  const timeRange = `${formatTime12h(payload.startTime)} – ${formatTime12h(payload.endTime)}`;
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
    <div style="font-family:'Helvetica Neue',Arial,sans-serif;background:#f5efe7;padding:32px 16px;color:#171412;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #dfd3c3;border-radius:16px;overflow:hidden;">
        <div style="background:#171412;color:#faf6f0;padding:24px 28px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#d6b994;">Nueva Reserva Recibida</p>
          <h1 style="margin:8px 0 0;font-size:22px;font-weight:500;letter-spacing:0.06em;">${escapeHtml(
            payload.brandName
          )}</h1>
        </div>
        <div style="padding:28px;">
          <p style="margin:0 0 20px;font-size:15px;color:#4a433d;">
            <strong>${escapeHtml(payload.clientName)}</strong> ha agendado una nueva cita.
          </p>

          <table style="width:100%;border-collapse:collapse;margin-bottom:20px;font-size:14px;">
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #efe7dd;color:#6c6056;width:36%;">Clienta</td>
              <td style="padding:10px 0;border-bottom:1px solid #efe7dd;font-weight:600;">${escapeHtml(
                payload.clientName
              )}<br/><span style="font-weight:400;color:#6c6056;font-size:13px;">${escapeHtml(
                payload.clientEmail
              )}</span></td>
            </tr>
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #efe7dd;color:#6c6056;">Fecha</td>
              <td style="padding:10px 0;border-bottom:1px solid #efe7dd;font-weight:600;text-transform:capitalize;">${escapeHtml(
                dateLabel
              )}</td>
            </tr>
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #efe7dd;color:#6c6056;">Horario</td>
              <td style="padding:10px 0;border-bottom:1px solid #efe7dd;font-weight:600;">${escapeHtml(
                timeRange
              )} (${escapeHtml(durationFormatted)})</td>
            </tr>
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #efe7dd;color:#6c6056;">Servicio principal</td>
              <td style="padding:10px 0;border-bottom:1px solid #efe7dd;font-weight:600;">${escapeHtml(
                payload.mainServiceName
              )} · ${formatCurrency(
                payload.mainServicePrice,
                payload.currencyCode,
                payload.currencyLocale
              )}</td>
            </tr>
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #efe7dd;color:#6c6056;vertical-align:top;">Adicionales</td>
              <td style="padding:10px 0;border-bottom:1px solid #efe7dd;"><ul style="margin:0;padding-left:18px;">${addonsHtml}</ul></td>
            </tr>
            <tr>
              <td style="padding:12px 0;color:#6c6056;font-weight:600;">Total estimado</td>
              <td style="padding:12px 0;font-size:18px;font-weight:700;color:#171412;">${escapeHtml(
                totalFormatted
              )}</td>
            </tr>
          </table>

          ${
            payload.notes?.trim()
              ? `<div style="background:#f9f5ef;border:1px solid #e6dacb;border-radius:10px;padding:12px 14px;margin-bottom:20px;">
                  <p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:0.08em;color:#6c6056;">Notas de la clienta</p>
                  <p style="margin:0;font-size:14px;color:#171412;">${escapeHtml(payload.notes.trim())}</p>
                </div>`
              : ""
          }

          <p style="margin:0;font-size:12px;color:#857a70;">
            Ingresa a tu Panel Administrativo para confirmar, completar o gestionar esta cita.
          </p>
        </div>
      </div>
    </div>
  `;

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: fromEmail,
      to: [recipient],
      subject: `Nueva cita: ${payload.clientName} · ${payload.appointmentDate} (${formatTime12h(
        payload.startTime
      )})`,
      html,
    });

    if (error) {
      console.error("[AMELIA Email] Error enviando correo vía Resend:", error);
      return { sent: false, reason: error.message };
    }

    return { sent: true };
  } catch (err) {
    console.error("[AMELIA Email] Excepción al enviar correo:", err);
    return {
      sent: false,
      reason: err instanceof Error ? err.message : "unknown_error",
    };
  }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
