"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mail, Lock, User, Sparkles, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type AuthTab = "signin" | "signup" | "magic";

interface AuthFormProps {
  initialMode?: AuthTab;
  initialError?: string;
}

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("rate limit")) {
    return "Se alcanzó el límite temporal de envío de correos. Espera unos minutos o ingresa con tu contraseña.";
  }
  if (lower.includes("invalid login")) {
    return "Correo o contraseña incorrectos. Intenta de nuevo o usa Magic Link.";
  }
  if (lower.includes("email not confirmed")) {
    return "Tu correo aún no está confirmado. Revisa tu bandeja de entrada o carpeta de spam.";
  }
  if (lower.includes("already registered")) {
    return "Este correo ya tiene una cuenta registrada. Usa la pestaña Ingresar o Magic Link.";
  }
  return message;
}

export function AuthForm({ initialMode = "signin", initialError }: AuthFormProps) {
  const router = useRouter();
  const [tab, setTab] = useState<AuthTab>(initialMode);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [info, setInfo] = useState<string | null>(null);

  async function redirectByRole(userId: string) {
    const supabase = createClient();
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();

    const destination = profile?.role === "admin" ? "/admin" : "/reservar";
    router.push(destination);
    router.refresh();
  }

  async function handleGoogleLogin() {
    setError(null);
    setInfo(null);
    setGoogleLoading(true);

    try {
      const supabase = createClient();
      const origin = window.location.origin;
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${origin}/auth/callback`,
        },
      });

      if (oauthError) {
        setError(
          "No se pudo conectar con Google. Verifica que Google OAuth esté habilitado en Supabase."
        );
        setGoogleLoading(false);
      }
    } catch {
      setError("Error inesperado al iniciar sesión con Google.");
      setGoogleLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);

    const supabase = createClient();
    const cleanEmail = email.trim().toLowerCase();

    try {
      if (tab === "signin") {
        const { data, error: signInError } =
          await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password,
          });

        if (signInError) {
          setError(translateAuthError(signInError.message));
          setLoading(false);
          return;
        }

        if (data.user) {
          await redirectByRole(data.user.id);
        }
        return;
      }

      if (tab === "signup") {
        if (!fullName.trim()) {
          setError("Por favor ingresa tu nombre completo.");
          setLoading(false);
          return;
        }
        if (password.length < 6) {
          setError("La contraseña debe tener al menos 6 caracteres.");
          setLoading(false);
          return;
        }

        const origin = window.location.origin;
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: `${origin}/auth/callback`,
            data: {
              full_name: fullName.trim(),
            },
          },
        });

        if (signUpError) {
          setError(translateAuthError(signUpError.message));
          setLoading(false);
          return;
        }

        // If session is returned immediately (email confirmation disabled), redirect by role
        if (data.session && data.user) {
          await redirectByRole(data.user.id);
          return;
        }

        setInfo(
          "¡Cuenta creada! Revisa tu correo electrónico para confirmar tu cuenta y acceder automáticamente a tu panel."
        );
        setLoading(false);
        return;
      }

      if (tab === "magic") {
        const origin = window.location.origin;
        const { error: otpError } = await supabase.auth.signInWithOtp({
          email: cleanEmail,
          options: {
            emailRedirectTo: `${origin}/auth/callback`,
            data: fullName.trim() ? { full_name: fullName.trim() } : undefined,
          },
        });

        if (otpError) {
          setError(translateAuthError(otpError.message));
          setLoading(false);
          return;
        }

        setInfo(
          "Te enviamos un enlace mágico a tu correo. Haz clic en él para entrar directamente sin contraseña."
        );
        setLoading(false);
      }
    } catch {
      setError("Ocurrió un error inesperado. Inténtalo nuevamente.");
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Google OAuth button */}
      <button
        type="button"
        onClick={handleGoogleLogin}
        disabled={googleLoading || loading}
        className="flex w-full items-center justify-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm font-medium text-fg shadow-xs transition hover:bg-surface-muted disabled:opacity-60 cursor-pointer"
      >
        {googleLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              fill="#4285F4"
            />
            <path
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              fill="#34A853"
            />
            <path
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              fill="#FBBC05"
            />
            <path
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              fill="#EA4335"
            />
          </svg>
        )}
        Continuar con Google
      </button>

      <div className="relative flex items-center">
        <div className="flex-1 border-t border-border" />
        <span className="px-3 text-xs uppercase tracking-widest text-muted-fg">
          o con tu correo
        </span>
        <div className="flex-1 border-t border-border" />
      </div>

      {/* Mode Tabs */}
      <div className="grid grid-cols-3 rounded-xl border border-accent/20 bg-surface-muted p-1 text-xs font-medium">
        <button
          type="button"
          onClick={() => {
            setTab("signin");
            setError(null);
            setInfo(null);
          }}
          className={`rounded-lg py-2 transition cursor-pointer ${
            tab === "signin"
              ? "bg-accent text-accent-fg shadow-xs"
              : "text-muted-fg hover:text-fg"
          }`}
        >
          Ingresar
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("signup");
            setError(null);
            setInfo(null);
          }}
          className={`rounded-lg py-2 transition cursor-pointer ${
            tab === "signup"
              ? "bg-accent text-accent-fg shadow-xs"
              : "text-muted-fg hover:text-fg"
          }`}
        >
          Crear cuenta
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("magic");
            setError(null);
            setInfo(null);
          }}
          className={`rounded-lg py-2 transition cursor-pointer ${
            tab === "magic"
              ? "bg-accent text-accent-fg shadow-xs"
              : "text-muted-fg hover:text-fg"
          }`}
        >
          Magic Link
        </button>
      </div>

      {/* Alerts */}
      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50/90 p-3.5 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {info && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50/90 p-3.5 text-sm text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{info}</span>
        </div>
      )}

      {/* Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        {(tab === "signup" || tab === "magic") && (
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-fg">
              Nombre completo {tab === "magic" && "(si es tu primera vez)"}
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-fg" />
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required={tab === "signup"}
                placeholder="Ej. María Fernanda López"
                className="w-full rounded-xl border border-border bg-bg/50 py-2.5 pl-10 pr-4 text-sm text-fg placeholder:text-muted-fg/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-fg">
            Correo electrónico
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-fg" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              placeholder="tu@correo.com"
              className="w-full rounded-xl border border-border bg-bg/50 py-2.5 pl-10 pr-4 text-sm text-fg placeholder:text-muted-fg/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </div>
        </div>

        {tab !== "magic" && (
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-fg">
              Contraseña
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-fg" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                autoComplete={tab === "signup" ? "new-password" : "current-password"}
                placeholder="Mínimo 6 caracteres"
                className="w-full rounded-xl border border-border bg-bg/50 py-2.5 pl-10 pr-4 text-sm text-fg placeholder:text-muted-fg/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={loading || googleLoading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-medium text-primary-fg shadow-sm transition hover:opacity-90 disabled:opacity-60 cursor-pointer"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : tab === "magic" ? (
            <Sparkles className="h-4 w-4" />
          ) : null}
          {tab === "signin" && "Ingresar a mi panel"}
          {tab === "signup" && "Crear mi cuenta"}
          {tab === "magic" && "Enviar enlace mágico"}
        </button>
      </form>

      <p className="text-center text-xs text-muted-fg">
        El sistema detectará automáticamente tu rol y te llevará a tu panel
        correspondiente.
      </p>
    </div>
  );
}
