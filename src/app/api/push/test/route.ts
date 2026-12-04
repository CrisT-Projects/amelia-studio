import { NextResponse } from "next/server";
import { getCurrentUserAndProfile, getSiteSettings } from "@/lib/queries";
import { sendPushToUser } from "@/lib/push";

export async function POST() {
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user) {
    return NextResponse.json(
      { error: "Inicia sesión para probar las notificaciones." },
      { status: 401 }
    );
  }

  const settings = await getSiteSettings();
  const isAdmin = profile?.role === "admin";

  const result = await sendPushToUser(
    { userId: user.id },
    {
      title: `✨ ${settings.brand_name}`,
      body: isAdmin
        ? "¡Notificaciones activas! Aquí recibirás alertas de nuevas citas, cambios y cancelaciones."
        : "¡Notificaciones activas! Aquí te avisaremos cuando confirmemos tus citas, recordatorios y promociones.",
      url: isAdmin ? "/admin" : "/reservar?tab=history",
      tag: "amelia-test-notification",
    }
  );

  if (result.total === 0) {
    return NextResponse.json(
      {
        error:
          "No encontramos un dispositivo suscrito. Activa primero las notificaciones.",
      },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, sent: result.sent });
}
