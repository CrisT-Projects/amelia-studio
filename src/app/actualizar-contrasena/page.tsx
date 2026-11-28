import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getCurrentUserAndProfile, getSiteSettings } from "@/lib/queries";
import { BrandMark } from "@/components/BrandMark";
import { ResetPasswordForm } from "@/components/ResetPasswordForm";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  const [{ user }, settings] = await Promise.all([
    getCurrentUserAndProfile(),
    getSiteSettings(),
  ]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-fg hover:text-fg transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver a iniciar sesión
          </Link>
        </div>

        <div className="relative overflow-hidden rounded-3xl border border-accent/35 bg-surface p-7 shadow-xl sm:p-8">
          <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-primary via-accent to-accent/60" />
          <div className="mb-6 flex flex-col items-center text-center pt-1">
            <BrandMark settings={settings} size="md" showTagline={true} />
            <h1 className="mt-5 font-display text-2xl font-semibold text-fg">
              Nueva contraseña
            </h1>
            <p className="mt-1 text-xs text-muted-fg">
              Elige una contraseña segura para acceder a tu cuenta.
            </p>
          </div>

          {user ? (
            <ResetPasswordForm />
          ) : (
            <div className="space-y-4 text-center">
              <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
                Tu enlace de recuperación ha expirado o ya fue utilizado.
                Solicita uno nuevo para actualizar tu contraseña.
              </p>
              <Link
                href="/login?mode=forgot"
                className="inline-flex w-full items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-medium text-primary-fg shadow-sm transition hover:opacity-90"
              >
                Solicitar nuevo enlace
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
