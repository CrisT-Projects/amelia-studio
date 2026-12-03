"use client";

import { useEffect, useState } from "react";
import { Download, Share, Smartphone, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "amelia_pwa_install_dismissed_until";

export function PwaInstallPrompt({ brandName }: { brandName: string }) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [iosGuideExpanded, setIosGuideExpanded] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    // Register minimal service worker for installable PWA support
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    // Do not show prompt if already running as installed standalone app
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true;
    if (isStandalone) return;

    try {
      const until = Number(window.localStorage.getItem(DISMISS_KEY) || "0");
      if (until > Date.now()) return;
    } catch {
      // Ignore storage errors
    }

    const ua = window.navigator.userAgent;
    const isIos =
      /iPad|iPhone|iPod/.test(ua) &&
      !(window as Window & { MSStream?: unknown }).MSStream;

    if (isIos) {
      setShowIosGuide(true);
      setDismissed(false);
    }

    function handleBeforeInstallPrompt(e: Event) {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setDismissed(false);
    }

    function handleAppInstalled() {
      setDeferredPrompt(null);
      setShowIosGuide(false);
      setDismissed(true);
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  function handleDismiss() {
    setDismissed(true);
    try {
      // Hide for 7 days if user dismisses
      window.localStorage.setItem(
        DISMISS_KEY,
        String(Date.now() + 7 * 86_400_000)
      );
    } catch {
      // Ignore storage errors
    }
  }

  async function handleInstallClick() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setDeferredPrompt(null);
      setDismissed(true);
    }
  }

  if (dismissed || (!deferredPrompt && !showIosGuide)) {
    return null;
  }

  return (
    <div className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 sm:bottom-5">
      <div className="rounded-2xl border border-accent/40 bg-surface/96 p-3.5 shadow-2xl backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <Smartphone className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-fg">
                Instala {brandName} en tu celular
              </p>
              <p className="truncate text-[11px] text-muted-fg">
                Acceso rápido como app sin ocupar espacio.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {deferredPrompt ? (
              <button
                type="button"
                onClick={handleInstallClick}
                className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-[11px] font-semibold text-accent-fg shadow-xs hover:opacity-90 cursor-pointer"
              >
                <Download className="h-3 w-3" />
                Instalar
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIosGuideExpanded((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-[11px] font-semibold text-accent-fg shadow-xs hover:opacity-90 cursor-pointer"
              >
                <Share className="h-3 w-3" />
                Cómo instalar
              </button>
            )}
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Cerrar"
              className="rounded-full p-1 text-muted-fg hover:bg-surface-muted hover:text-fg cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {showIosGuide && iosGuideExpanded && (
          <div className="mt-2.5 rounded-xl border border-border/80 bg-bg/60 px-3 py-2 text-[11px] text-fg space-y-1">
            <p>
              1. Toca el botón <strong>Compartir</strong> (cuadro con flecha
              hacia arriba) en Safari.
            </p>
            <p>
              2. Selecciona <strong>“Agregar a inicio”</strong> y pulsa{" "}
              <strong>Agregar</strong>.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
