"use client";

import { useState, useTransition } from "react";
import {
  Cake,
  Check,
  Copy,
  Gift,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import { getLocalTodayISO } from "@/lib/availability";
import { saveClientBirthdayAction } from "@/app/reservar/actions";

interface BirthdayPromoReward {
  code: string;
  title: string;
  discountLabel: string;
}

interface BirthdayModalProps {
  open: boolean;
  onClose: () => void;
  brandName: string;
  onSaved: (birthDate: string, promo?: BirthdayPromoReward | null) => void;
}

export function BirthdayModal({
  open,
  onClose,
  brandName,
  onSaved,
}: BirthdayModalProps) {
  const [birthDate, setBirthDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reward, setReward] = useState<BirthdayPromoReward | null>(null);
  const [savedDone, setSavedDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();

  if (!open) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!birthDate) {
      setError("Selecciona tu fecha de cumpleaños.");
      return;
    }
    setError(null);

    startTransition(async () => {
      const res = await saveClientBirthdayAction(birthDate);
      if (!res.ok) {
        setError(res.error);
        return;
      }

      setSavedDone(true);
      setReward(res.birthdayPromo ?? null);
      onSaved(res.birthDate, res.birthdayPromo ?? null);

      if (!res.birthdayPromo) {
        setTimeout(() => {
          onClose();
        }, 1600);
      }
    });
  }

  async function handleCopyCode() {
    if (!reward) return;
    try {
      await navigator.clipboard.writeText(reward.code);
    } catch {
      // Fallback ignored
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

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

        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute right-4 top-4 rounded-full p-1.5 text-muted-fg hover:bg-surface-muted hover:text-fg cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="p-6 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-accent/30 bg-accent/12 text-accent">
            {reward ? (
              <Gift className="h-7 w-7" />
            ) : (
              <Cake className="h-7 w-7" />
            )}
          </div>

          {!savedDone ? (
            <>
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
                  Regalo de cumpleaños · {brandName}
                </p>
                <h2 className="font-display text-2xl font-semibold text-fg">
                  ¡Queremos celebrar contigo!
                </h2>
                <p className="text-xs sm:text-sm text-muted-fg leading-relaxed">
                  Agrega tu fecha de cumpleaños para recibir un{" "}
                  <strong className="text-fg">código de descuento especial</strong>{" "}
                  durante tu mes de cumpleaños.
                </p>
              </div>

              {error && (
                <p className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {error}
                </p>
              )}

              <form onSubmit={handleSubmit} className="space-y-3 pt-1 text-left">
                <div>
                  <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-muted-fg">
                    Tu fecha de cumpleaños
                  </label>
                  <input
                    type="date"
                    required
                    max={getLocalTodayISO()}
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isPending}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-xs sm:text-sm font-semibold text-accent-fg shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  Guardar mi cumpleaños
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-1.5 text-xs font-medium text-muted-fg hover:text-fg cursor-pointer"
                >
                  Recordármelo después
                </button>
              </form>
            </>
          ) : reward ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-semibold text-fg">
                  ¡Feliz mes de cumpleaños! 🎉
                </h2>
                <p className="text-xs sm:text-sm text-muted-fg">
                  Aquí tienes tu código especial (también te lo enviamos a tu
                  correo):
                </p>
              </div>

              <div className="rounded-2xl border-2 border-dashed border-accent bg-accent/8 p-4 space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                  {reward.title}
                </p>
                <p className="font-display text-3xl font-bold tracking-widest text-fg">
                  {reward.code}
                </p>
                <p className="text-xs font-semibold text-accent">
                  {reward.discountLabel}
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-bg/50 px-3 py-2.5 text-xs font-semibold text-fg hover:bg-surface-muted cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar código
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-xl bg-accent px-3 py-2.5 text-xs font-semibold text-accent-fg hover:opacity-90 cursor-pointer"
                >
                  Usar en mi reserva
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2 py-2">
              <h2 className="font-display text-2xl font-semibold text-fg">
                ¡Fecha guardada!
              </h2>
              <p className="text-xs sm:text-sm text-muted-fg">
                Cuando llegue tu mes de cumpleaños recibirás tu código especial
                de descuento.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
