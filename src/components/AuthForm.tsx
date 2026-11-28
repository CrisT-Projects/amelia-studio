"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Sparkles,
  User,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { applySessionPersistence } from "@/lib/session-persistence";

export type AuthMode = "signin" | "magic" | "signup" | "forgot";

interface AuthFormProps {
  initialMode?: AuthMode;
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
    return "Este correo ya tiene una cuenta registrada. Usa Ingresar o Magic Link.";
  }
  return message;
}

export function AuthForm({ initialMode = "signin", initialError }: AuthFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Magic Link email-check step
  const [magicStep, setMagicStep] = useState<"email" | "new_user">("email");

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [info, setInfo] = useState<string | null>(null);

  function switchMode(next: AuthMode) {
    setMode(next);
    setError(null);
    setInfo(null);
    setShowPassword(false);
    if (next !== "magic") {
      setMagicStep("email");
    }
  }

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
    applySessionPersistence(true);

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
      // ==================== SIGN IN ====================
      if (mode === "signin") {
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

        applySessionPersistence(rememberMe);

        if (data.user) {
          await redirectByRole(data.user.id);
        }
        return;
      }

      // ==================== SIGN UP ====================
      if (mode === "signup") {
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

        applySessionPersistence(true);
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

      // ==================== MAGIC LINK (WITH EMAIL CHECK) ====================
      if (mode === "magic") {
        const origin = window.location.origin;

        if (magicStep === "email") {
          const { data: isRegistered, error: checkError } = await supabase.rpc(
            "check_email_registered",
            { p_email: cleanEmail }
          );

          if (checkError) {
            // Safe fallback: let user provide name if verification check fails
            setMagicStep("new_user");
            setLoading(false);
            return;
          }

          if (!isRegistered) {
            setMagicStep("new_user");
            setLoading(false);
            return;
          }

          // Returning user: send Magic Link directly without asking for name
          applySessionPersistence(true);
          const { error: otpError } = await supabase.auth.signInWithOtp({
            email: cleanEmail,
            options: {
              emailRedirectTo: `${origin}/auth/callback`,
            },
          });

          if (otpError) {
            setError(translateAuthError(otpError.message));
            setLoading(false);
            return;
          }

          setInfo(
            `¡Cuenta verificada! Te enviamos tu enlace mágico a ${cleanEmail}. Haz clic en él para ingresar directamente.`
          );
          setLoading(false);
          return;
        }

        // Step 2 for new users (email not registered yet)
        if (!fullName.trim()) {
          setError("Por favor escribe tu nombre completo para crear tu cuenta.");
          setLoading(false);
          return;
        }

        applySessionPersistence(true);
        const { error: otpError } = await supabase.auth.signInWithOtp({
          email: cleanEmail,
          options: {
            emailRedirectTo: `${origin}/auth/callback`,
            data: { full_name: fullName.trim() },
          },
        });

        if (otpError) {
          setError(translateAuthError(otpError.message));
          setLoading(false);
          return;
        }

        setInfo(
          `¡Listo, ${fullName.trim()}! Te enviamos un enlace mágico a ${cleanEmail} para activar tu cuenta e ingresar sin contraseña.`
        );
        setLoading(false);
        return;
      }

      // ==================== FORGOT PASSWORD ====================
      if (mode === "forgot") {
        const origin = window.location.origin;
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(
          cleanEmail,
          {
            redirectTo: `${origin}/auth/callback?next=/actualizar-contrasena`,
          }
        );

        if (resetError) {
          setError(translateAuthError(resetError.message));
          setLoading(false);
          return;
        }

        setInfo(
          `Si existe una cuenta asociada a ${cleanEmail}, te enviamos un enlace para restablecer tu contraseña. Revisa tu bandeja de entrada o carpeta de spam.`
        );
        setLoading(false);
      }
    } catch {
      setError("Ocurrió un error inesperado. Inténtalo nuevamente.");
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3.5 leading-snug">
      {/* Primary Auth Views: Google + 2-Tab Switcher (Ingresar | Magic Link) */}
      {(mode === "signin" || mode === "magic") && (
        <>
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={googleLoading || loading}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-medium text-fg shadow-xs transition hover:bg-surface-muted disabled:opacity-60 cursor-pointer"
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

          <div className="grid grid-cols-2 rounded-xl border border-accent/20 bg-surface-muted p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => switchMode("signin")}
              className={`rounded-lg py-2 transition cursor-pointer ${
                mode === "signin"
                  ? "bg-accent text-accent-fg shadow-xs"
                  : "text-muted-fg hover:text-fg"
              }`}
            >
              Ingresar
            </button>
            <button
              type="button"
              onClick={() => switchMode("magic")}
              className={`rounded-lg py-2 transition cursor-pointer ${
                mode === "magic"
                  ? "bg-accent text-accent-fg shadow-xs"
                  : "text-muted-fg hover:text-fg"
              }`}
            >
              Magic Link
            </button>
          </div>
        </>
      )}

      {/* Dedicated Header for Signup / Forgot Password */}
      {mode === "signup" && (
        <div className="space-y-1 text-center">
          <h2 className="font-display text-2xl font-semibold text-fg">
            Crear cuenta
          </h2>
          <p className="text-xs text-muted-fg">
            Regístrate para agendar y gestionar tus citas fácilmente.
          </p>
        </div>
      )}

      {mode === "forgot" && (
        <div className="space-y-1 text-center">
          <h2 className="font-display text-2xl font-semibold text-fg">
            Recuperar contraseña
          </h2>
          <p className="text-xs text-muted-fg">
            Te enviaremos un enlace seguro a tu correo para crear una nueva
            contraseña.
          </p>
        </div>
      )}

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
      <form onSubmit={handleSubmit} className="space-y-3">
        {/* Signup: Full Name first */}
        {mode === "signup" && (
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-muted-fg">
              Nombre completo
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-fg" />
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                autoComplete="name"
                placeholder="Ej. María Fernanda López"
                className="w-full rounded-xl border border-border bg-bg/50 py-2 pl-10 pr-4 text-sm text-fg placeholder:text-muted-fg/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
          </div>
        )}

        {/* Email field (all modes) */}
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="block text-xs font-medium uppercase tracking-wider text-muted-fg">
              Correo electrónico
            </label>
            {mode === "magic" && magicStep === "new_user" && (
              <button
                type="button"
                onClick={() => {
                  setMagicStep("email");
                  setError(null);
                  setInfo(null);
                }}
                className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
              >
                Cambiar correo
              </button>
            )}
          </div>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-fg" />
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (mode === "magic" && magicStep !== "email") {
                  setMagicStep("email");
                }
              }}
              required
              readOnly={mode === "magic" && magicStep === "new_user"}
              autoComplete="email"
              placeholder="tu@correo.com"
              className={`w-full rounded-xl border border-border bg-bg/50 py-2 pl-10 pr-4 text-sm text-fg placeholder:text-muted-fg/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 ${
                mode === "magic" && magicStep === "new_user"
                  ? "opacity-75"
                  : ""
              }`}
            />
          </div>
          {mode === "magic" && magicStep === "email" && (
            <p className="mt-1 text-[11px] leading-snug text-muted-fg">
              Verificaremos si ya estás registrada para enviar tu enlace sin
              pedirte datos adicionales.
            </p>
          )}
        </div>

        {/* Magic Link Step 2: Only shown if email is NOT registered yet */}
        {mode === "magic" && magicStep === "new_user" && (
          <div className="space-y-2.5 rounded-2xl border border-accent/30 bg-accent/5 p-3">
            <p className="text-xs leading-snug font-medium text-fg">
              Es tu primera vez con este correo. Escribe tu nombre para crear tu
              cuenta y enviarte el enlace mágico:
            </p>
            <div>
              <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-muted-fg">
                Nombre completo
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-fg" />
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  autoFocus
                  autoComplete="name"
                  placeholder="Ej. María Fernanda López"
                  className="w-full rounded-xl border border-border bg-surface py-2 pl-10 pr-4 text-sm text-fg placeholder:text-muted-fg/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                />
              </div>
            </div>
          </div>
        )}

        {/* Password field with Show/Hide toggle (Signin & Signup) */}
        {(mode === "signin" || mode === "signup") && (
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-muted-fg">
              Contraseña
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-fg" />
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                autoComplete={
                  mode === "signup" ? "new-password" : "current-password"
                }
                placeholder="Mínimo 6 caracteres"
                className="w-full rounded-xl border border-border bg-bg/50 py-2 pl-10 pr-11 text-sm text-fg placeholder:text-muted-fg/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={
                  showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                }
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-muted-fg transition hover:bg-surface-muted hover:text-fg cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        )}

        {/* Remember me + Forgot password (Signin only) */}
        {mode === "signin" && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="inline-flex items-center gap-2 text-fg cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-border accent-accent cursor-pointer"
              />
              <span>Mantener sesión iniciada</span>
            </label>

            <button
              type="button"
              onClick={() => switchMode("forgot")}
              className="font-medium text-accent hover:underline underline-offset-2 cursor-pointer"
            >
              ¿Olvidaste tu contraseña?
            </button>
          </div>
        )}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={loading || googleLoading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-fg shadow-sm transition hover:opacity-90 disabled:opacity-60 cursor-pointer"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : mode === "magic" ? (
            <Sparkles className="h-4 w-4" />
          ) : mode === "forgot" ? (
            <KeyRound className="h-4 w-4" />
          ) : null}
          {mode === "signin" && "Ingresar"}
          {mode === "signup" && "Crear cuenta"}
          {mode === "magic" &&
            (magicStep === "email"
              ? "Verificar correo y continuar"
              : "Enviar enlace mágico")}
          {mode === "forgot" && "Enviar enlace de recuperación"}
        </button>
      </form>

      {/* Bottom Account Switcher Pill Card (matches reference design) */}
      {(mode === "signin" || mode === "magic") && (
        <div className="rounded-2xl bg-surface-muted/85 px-4 py-2.5 text-center text-sm text-muted-fg">
          ¿No tienes una cuenta?{" "}
          <button
            type="button"
            onClick={() => switchMode("signup")}
            className="font-semibold text-accent underline underline-offset-4 transition hover:opacity-80 cursor-pointer"
          >
            Crear cuenta
          </button>
        </div>
      )}

      {mode === "signup" && (
        <div className="rounded-2xl bg-surface-muted/85 px-4 py-2.5 text-center text-sm text-muted-fg">
          ¿Ya tienes una cuenta?{" "}
          <button
            type="button"
            onClick={() => switchMode("signin")}
            className="font-semibold text-accent underline underline-offset-4 transition hover:opacity-80 cursor-pointer"
          >
            Iniciar sesión
          </button>
        </div>
      )}

      {mode === "forgot" && (
        <div className="rounded-2xl bg-surface-muted/85 px-4 py-2.5 text-center text-sm text-muted-fg">
          <button
            type="button"
            onClick={() => switchMode("signin")}
            className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline underline-offset-4 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver a iniciar sesión
          </button>
        </div>
      )}

      <p className="text-center text-xs tracking-wide text-muted-fg">
        Tu tiempo, tu estilo, tu espacio
      </p>
    </div>
  );
}
