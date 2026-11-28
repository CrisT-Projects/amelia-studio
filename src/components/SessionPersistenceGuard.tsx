"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  clearSessionPersistenceFlags,
  shouldTerminateEphemeralSession,
} from "@/lib/session-persistence";

export function SessionPersistenceGuard() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!shouldTerminateEphemeralSession()) return;

    let cancelled = false;
    async function terminate() {
      const supabase = createClient();
      await supabase.auth.signOut();
      clearSessionPersistenceFlags();
      if (cancelled) return;
      if (pathname?.startsWith("/admin") || pathname?.startsWith("/reservar")) {
        router.replace("/login");
      }
      router.refresh();
    }

    terminate().catch(() => {
      clearSessionPersistenceFlags();
    });

    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  return null;
}
