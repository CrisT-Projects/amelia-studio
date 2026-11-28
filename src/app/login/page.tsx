import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentUserAndProfile, getSiteSettings } from "@/lib/queries";
import { BrandMark } from "@/components/BrandMark";
import { AuthForm } from "@/components/AuthForm";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; error?: string }>;
}) {
  const [{ profile }, settings, params] = await Promise.all([
    getCurrentUserAndProfile(),
    getSiteSettings(),
    searchParams,
  ]);

  if (profile) {
    redirect(profile.role === "admin" ? "/admin" : "/reservar");
  }

  const initialMode =
    params.mode === "signup"
      ? "signup"
      : params.mode === "magic"
      ? "magic"
      : params.mode === "forgot"
      ? "forgot"
      : "signin";

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-6 sm:py-8">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-fg hover:text-fg transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver al inicio
          </Link>
        </div>

        <div className="relative overflow-hidden rounded-3xl border border-accent/35 bg-surface p-6 shadow-xl sm:p-7">
          <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-primary via-accent to-accent/60" />
          <div className="mb-5 flex flex-col items-center text-center pt-0.5">
            <BrandMark settings={settings} size="md" showTagline={true} />
          </div>

          <AuthForm initialMode={initialMode} initialError={params.error} />
        </div>
      </div>
    </div>
  );
}
