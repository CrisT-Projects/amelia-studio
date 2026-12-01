"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  Check,
  Copy,
  Download,
  Loader2,
  MessageCircle,
  QrCode,
  Share2,
  X,
} from "lucide-react";

interface ShareStudioModalProps {
  open: boolean;
  onClose: () => void;
  brandName: string;
  brandTagline: string;
}

type ShareTarget = "home" | "login";

export function ShareStudioModal({
  open,
  onClose,
  brandName,
  brandTagline,
}: ShareStudioModalProps) {
  const [target, setTarget] = useState<ShareTarget>("home");
  const [origin, setOrigin] = useState("https://amelia-studio-nine.vercel.app");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [loadingQr, setLoadingQr] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.origin) {
      setOrigin(window.location.origin);
    }
  }, []);

  const shareUrl = target === "home" ? origin : `${origin}/login`;
  const shareText = `¡Agenda tu cita en ${brandName}! ${brandTagline}`;

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadingQr(true);

    QRCode.toDataURL(shareUrl, {
      width: 560,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#2b1d14",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (active) {
          setQrDataUrl(url);
          setLoadingQr(false);
        }
      })
      .catch(() => {
        if (active) setLoadingQr(false);
      });

    return () => {
      active = false;
    };
  }, [open, shareUrl]);

  if (!open) return null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = shareUrl;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  }

  async function handleNativeShare() {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: brandName,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled native share sheet or unsupported payload
      }
    }
    await handleCopy();
  }

  async function handleDownloadPng() {
    if (!qrDataUrl) return;
    setDownloading(true);
    try {
      const canvas = document.createElement("canvas");
      const width = 800;
      const height = 1040;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Warm boutique background
      ctx.fillStyle = "#faf6f1";
      ctx.fillRect(0, 0, width, height);

      // Top caramel accent stripe
      ctx.fillStyle = "#9c6644";
      ctx.fillRect(0, 0, width, 16);

      // Outer subtle border frame
      ctx.strokeStyle = "#dfc8b4";
      ctx.lineWidth = 3;
      ctx.strokeRect(32, 42, width - 64, height - 74);

      // Brand name
      ctx.fillStyle = "#2b1d14";
      ctx.textAlign = "center";
      ctx.font = "600 54px Georgia, serif";
      ctx.fillText(brandName.toUpperCase(), width / 2, 134);

      // Divider line
      ctx.fillStyle = "#9c6644";
      ctx.fillRect(width / 2 - 48, 156, 96, 4);

      // Tagline
      ctx.fillStyle = "#6e5a4d";
      ctx.font = "400 24px sans-serif";
      ctx.fillText(brandTagline, width / 2, 202);

      // White card behind QR
      const qrBoxSize = 520;
      const qrBoxX = (width - qrBoxSize) / 2;
      const qrBoxY = 248;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);
      ctx.strokeStyle = "#e6d5c5";
      ctx.lineWidth = 2;
      ctx.strokeRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);

      // Draw QR image
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("QR load error"));
        img.src = qrDataUrl;
      });
      ctx.drawImage(img, qrBoxX + 24, qrBoxY + 24, qrBoxSize - 48, qrBoxSize - 48);

      // Call to action text
      ctx.fillStyle = "#2b1d14";
      ctx.font = "600 30px sans-serif";
      ctx.fillText("Escanea para agendar tu cita", width / 2, 845);

      // Clean URL footer
      ctx.fillStyle = "#9c6644";
      ctx.font = "500 22px sans-serif";
      ctx.fillText(shareUrl.replace(/^https?:\/\//, ""), width / 2, 900);

      const link = document.createElement("a");
      const slug = brandName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      link.download = `qr-${slug || "estudio"}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } finally {
      setDownloading(false);
    }
  }

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
    `${shareText}\n${shareUrl}`
  )}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md overflow-hidden rounded-3xl border border-accent/35 bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 w-full bg-gradient-to-r from-primary via-accent to-accent/60" />

        <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-accent" />
            <h2 className="font-display text-xl font-semibold text-fg">
              Compartir tu página
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-full p-1.5 text-muted-fg hover:bg-surface-muted hover:text-fg cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Destination selector */}
          <div className="grid grid-cols-2 rounded-xl border border-accent/20 bg-surface-muted p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setTarget("home")}
              className={`rounded-lg py-1.5 transition cursor-pointer ${
                target === "home"
                  ? "bg-accent text-accent-fg shadow-xs"
                  : "text-muted-fg hover:text-fg"
              }`}
            >
              Página principal
            </button>
            <button
              type="button"
              onClick={() => setTarget("login")}
              className={`rounded-lg py-1.5 transition cursor-pointer ${
                target === "login"
                  ? "bg-accent text-accent-fg shadow-xs"
                  : "text-muted-fg hover:text-fg"
              }`}
            >
              Directo a reservar
            </button>
          </div>

          {/* QR Preview Card */}
          <div className="flex flex-col items-center rounded-2xl border border-accent/25 bg-bg/60 p-4 text-center">
            <div className="flex h-48 w-48 items-center justify-center overflow-hidden rounded-2xl border border-border bg-white p-2 shadow-xs">
              {loadingQr || !qrDataUrl ? (
                <Loader2 className="h-6 w-6 animate-spin text-accent" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qrDataUrl}
                  alt={`Código QR de ${brandName}`}
                  className="h-full w-full object-contain"
                />
              )}
            </div>
            <p className="mt-3 font-display text-lg font-semibold tracking-wider uppercase text-fg">
              {brandName}
            </p>
            <p className="text-xs text-muted-fg">
              Escanea con la cámara para agendar tu cita
            </p>
          </div>

          {/* Copyable Link Bar */}
          <div className="flex items-center gap-2 rounded-xl border border-border bg-bg/50 px-3 py-2">
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-fg">
              {shareUrl}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                copied
                  ? "bg-emerald-100 text-emerald-900"
                  : "bg-accent/12 text-accent hover:bg-accent hover:text-accent-fg"
              }`}
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copiar
                </>
              )}
            </button>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!qrDataUrl || downloading}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 py-2.5 text-xs font-semibold text-primary-fg shadow-xs transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {downloading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Descargar QR
            </button>

            <button
              type="button"
              onClick={handleNativeShare}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-accent px-3.5 py-2.5 text-xs font-semibold text-accent-fg shadow-xs transition hover:opacity-90 cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" />
              Compartir enlace
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100"
            >
              <MessageCircle className="h-4 w-4" />
              Enviar por WhatsApp
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
