"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

function getOrCreateVisitorId(): string {
  const key = "amelia_visitor_id";
  try {
    const existing = window.localStorage.getItem(key);
    if (existing && existing.length >= 8) return existing;
    const created =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `v_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(key, created);
    return created;
  } catch {
    return `v_${Date.now()}`;
  }
}

function detectDeviceType(): "mobile" | "tablet" | "desktop" {
  const width = window.innerWidth;
  if (width < 768) return "mobile";
  if (width < 1024) return "tablet";
  return "desktop";
}

function extractReferrerHost(): string {
  try {
    if (!document.referrer) return "";
    const url = new URL(document.referrer);
    if (url.origin === window.location.origin) return "";
    return url.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function VisitTracker() {
  const pathname = usePathname();
  const lastTrackedRef = useRef<string>("");

  useEffect(() => {
    if (!pathname) return;

    // Mark admin browser so admin visits to /, /login, or /reservar are never counted
    if (pathname.startsWith("/admin")) {
      try {
        window.localStorage.setItem("amelia_exclude_analytics", "1");
      } catch {}
      return;
    }

    if (pathname.startsWith("/auth")) {
      return;
    }

    try {
      if (window.localStorage.getItem("amelia_exclude_analytics") === "1") {
        return;
      }
    } catch {}

    // Dedupe same-session immediate double fires in StrictMode
    const key = `${pathname}:${Math.floor(Date.now() / 4000)}`;
    if (lastTrackedRef.current === key) return;
    lastTrackedRef.current = key;

    const visitorId = getOrCreateVisitorId();
    const deviceType = detectDeviceType();
    const referrer = extractReferrerHost();

    fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: pathname,
        visitorId,
        deviceType,
        referrer,
      }),
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);

  return null;
}
