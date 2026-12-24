import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { trackVisitSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = trackVisitSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const { path: cleanPath, visitorId, deviceType, referrer } = parsed.data;

    if (
      cleanPath.startsWith("/admin") ||
      cleanPath.startsWith("/auth") ||
      cleanPath.startsWith("/api")
    ) {
      return NextResponse.json({ ok: true, skipped: true });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    // Never count visits made by administrators
    if (user?.id) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();

      if (profile?.role === "admin") {
        return NextResponse.json({ ok: true, skipped: "admin" });
      }
    }

    await supabase.from("page_visits").insert({
      path: cleanPath,
      visitor_id: visitorId,
      device_type: deviceType,
      referrer,
      user_id: user?.id ?? null,
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
