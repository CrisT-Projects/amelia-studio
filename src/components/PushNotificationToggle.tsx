"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Loader2,
  Send,
  Share,
} from "lucide-react";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

interface PushNotificationToggleProps {
  compact?: boolean;
  onFeedback?: (type: "success" | "error", message: string) => void;
}

type PushState =
  | "checking"
  | "unsupported"
  | "ios-needs-install"
  | "denied"
  | "prompt"
  | "subscribed";

export function PushNotificationToggle({
  compact = false,
  onFeedback,
}: PushNotificationToggleProps) {
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";

  const [state, setState] = useState<PushState>("checking");
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [inlineMsg, setInlineMsg] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  function report(type: "success" | "error", msg: string) {
    if (onFeedback) {
      onFeedback(type, msg);
    } else {
      setInlineMsg(msg);
      window.setTimeout(() => setInlineMsg(null), 4500);
    }
  }

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [menuOpen]);

  useEffect(() => {
    let active = true;

    async function inspect() {
      if (!vapidPublicKey) {
        if (active) setState("unsupported");
        return;
      }

      const ua = window.navigator.userAgent;
      const isIos =
        /iPad|iPhone|iPod/.test(ua) &&
        !(window as Window & { MSStream?: unknown }).MSStream;
      const isStandalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (window.navigator as Navigator & { standalone?: boolean }).standalone ===
          true;

      if (isIos && !isStandalone) {
        if (active) setState("ios-needs-install");
        return;
      }

      if (
        typeof window === "undefined" ||
        !("Notification" in window) ||
        !("serviceWorker" in navigator) ||
        !("PushManager" in window)
      ) {
        if (active) setState("unsupported");
        return;
      }

      if (Notification.permission === "denied") {
        if (active) setState("denied");
        return;
      }

      try {
        const reg = await navigator.serviceWorker.register("/sw.js");
        const existing = await reg.pushManager.getSubscription();
        if (existing) {
          // Ensure backend stays synced with current user/role
          const json = existing.toJSON();
          if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
            fetch("/api/push/subscribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(json),
            }).catch(() => {});
          }
          if (active) setState("subscribed");
        } else {
          if (active) setState("prompt");
        }
      } catch {
        if (active) setState("unsupported");
      }
    }

    inspect();
    return () => {
      active = false;
    };
  }, [vapidPublicKey]);

  async function handleEnable() {
    if (!vapidPublicKey) return;
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "prompt");
        report(
          "error",
          permission === "denied"
            ? "Bloqueaste las notificaciones. Puedes habilitarlas en la configuración del navegador."
            : "No se otorgó permiso para notificaciones."
        );
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey.buffer as ArrayBuffer,
        });
      }

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        report(
          "error",
          data.error || "No se pudo guardar la suscripción de notificaciones."
        );
        return;
      }

      setState("subscribed");
      report(
        "success",
        "¡Notificaciones activadas en este dispositivo! Ya te avisaremos en la barra superior."
      );
    } catch (err) {
      console.error("[AMELIA Push] Enable error:", err);
      report(
        "error",
        "No se pudieron activar las notificaciones en este navegador."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint }),
        });
      }
      setState("prompt");
      setMenuOpen(false);
      report("success", "Notificaciones desactivadas en este dispositivo.");
    } catch {
      report("error", "No se pudieron desactivar las notificaciones.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSendTest() {
    setTesting(true);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        report("error", data.error || "No se pudo enviar la prueba.");
        return;
      }
      setMenuOpen(false);
      report(
        "success",
        "Notificación de prueba enviada. Revisa la barra superior de tu dispositivo."
      );
    } catch {
      report("error", "Error de red enviando la prueba.");
    } finally {
      setTesting(false);
    }
  }

  if (state === "checking" || state === "unsupported") {
    return null;
  }

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      {state === "prompt" && (
        <button
          type="button"
          disabled={busy}
          onClick={handleEnable}
          title="Activar notificaciones push en tu celular"
          className={`inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 font-semibold text-accent hover:bg-accent hover:text-accent-fg transition disabled:opacity-50 cursor-pointer ${
            compact ? "px-2.5 py-1.5 text-[11px]" : "px-3 py-1.5 text-xs"
          }`}
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Bell className="h-3.5 w-3.5" />
          )}
          <span className={compact ? "hidden sm:inline" : ""}>
            Activar alertas
          </span>
        </button>
      )}

      {state === "subscribed" && (
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          title="Notificaciones push activas"
          className={`inline-flex items-center gap-1.5 rounded-full border border-emerald-500/50 bg-emerald-600/12 font-semibold text-emerald-800 hover:bg-emerald-600/20 transition cursor-pointer ${
            compact ? "px-2.5 py-1.5 text-[11px]" : "px-3 py-1.5 text-xs"
          }`}
        >
          <BellRing className="h-3.5 w-3.5 text-emerald-700" />
          <span className={compact ? "hidden sm:inline" : ""}>
            Alertas activas
          </span>
        </button>
      )}

      {(state === "ios-needs-install" || state === "denied") && (
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          title="Información sobre notificaciones"
          className={`inline-flex items-center gap-1.5 rounded-full border border-border bg-surface font-medium text-muted-fg hover:border-accent/40 hover:text-fg transition cursor-pointer ${
            compact ? "px-2.5 py-1.5 text-[11px]" : "px-3 py-1.5 text-xs"
          }`}
        >
          <BellOff className="h-3.5 w-3.5" />
          <span className={compact ? "hidden sm:inline" : ""}>Alertas</span>
        </button>
      )}

      {menuOpen && (
        <div className="absolute right-0 top-full z-50 mt-2 w-68 rounded-2xl border border-border bg-surface p-3.5 shadow-xl space-y-2.5">
          {state === "subscribed" && (
            <>
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Notificaciones activas en este dispositivo</span>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-fg">
                Recibirás avisos emergentes en la parte superior de tu celular
                incluso con la app cerrada.
              </p>
              <div className="flex flex-col gap-1.5 pt-1">
                <button
                  type="button"
                  disabled={testing}
                  onClick={handleSendTest}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {testing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Probar notificación ahora
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDisable}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-medium text-muted-fg hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 disabled:opacity-50 cursor-pointer"
                >
                  <BellOff className="h-3.5 w-3.5" />
                  Desactivar en este dispositivo
                </button>
              </div>
            </>
          )}

          {state === "ios-needs-install" && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-fg">
                <Share className="h-4 w-4 text-accent shrink-0" />
                <span>Activar alertas en iPhone</span>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-fg">
                En iPhone/iPad (iOS 16.4+), toca{" "}
                <strong>Compartir → Agregar a inicio</strong>, abre{" "}
                <strong>AMELIA</strong> desde tu pantalla de inicio y pulsa{" "}
                <strong>Activar alertas</strong>.
              </p>
            </div>
          )}

          {state === "denied" && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-fg">
                Notificaciones bloqueadas
              </p>
              <p className="text-[11px] leading-relaxed text-muted-fg">
                Para volver a recibir alertas, abre los ajustes de tu navegador
                (ícono de candado junto a la dirección) y cambia{" "}
                <strong>Notificaciones</strong> a <strong>Permitir</strong>.
              </p>
            </div>
          )}
        </div>
      )}

      {inlineMsg && (
        <div className="fixed bottom-20 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 rounded-2xl border border-accent/40 bg-primary px-4 py-2.5 text-center text-xs font-medium text-primary-fg shadow-xl">
          {inlineMsg}
        </div>
      )}
    </div>
  );
}
