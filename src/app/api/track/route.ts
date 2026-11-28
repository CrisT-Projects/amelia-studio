import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      path?: string;
      visitorId?: string;
      deviceType?: string;
      referrer?: string;
    } | null;

    if (!body?.path || !body?.visitorId) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const cleanPath = String(body.path).trim().slice(0, 120);
    if (
      !cleanPath.startsWith("/") ||
      cleanPath.startsWith("/admin") ||
      cleanPath.startsWith("/auth") ||
      cleanPath.startsWith("/api")
    ) {
      return NextResponse.json({ ok: true, skipped: true });
    }

    const deviceType =
      body.deviceType === "mobile" || body.deviceType === "tablet"
        ? body.deviceType
        : "desktop";

    const cleanVisitor = String(body.visitorId).trim().slice(0, 80);
    const cleanReferrer = String(body.referrer ?? "").trim().slice(0, 200);

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    await supabase.from("page_visits").insert({
      path: cleanPath,
      visitor_id: cleanVisitor,
      device_type: deviceType,
      referrer: cleanReferrer,
      user_id: user?.id ?? null,
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
