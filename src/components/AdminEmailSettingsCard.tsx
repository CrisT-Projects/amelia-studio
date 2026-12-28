"use client";

import { useEffect, useState, useTransition } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  RotateCcw,
  Send,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import {
  getSmtpEmailSettingsAction,
  resetSmtpEmailSettingsAction,
  saveSmtpEmailSettingsAction,
  sendTestEmailAction,
  type SmtpEmailSettingsMeta,
} from "@/app/admin/actions";
import { CollapsibleSection } from "@/components/CollapsibleSection";
import type { SiteSettings } from "@/lib/types";

interface AdminEmailSettingsCardProps {
  settings: SiteSettings;
  open: boolean;
  onToggle: () => void;
  onSettingsUpdated: (next: SiteSettings) => void;
  onNotify: (type: "success" | "error", message: string) => void;
}

export function AdminEmailSettingsCard({
  settings,
  open,
  onToggle,
  onSettingsUpdated,
  onNotify,
}: AdminEmailSettingsCardProps) {
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [meta, setMeta] = useState<SmtpEmailSettingsMeta | null>(null);

  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [fromName, setFromName] = useState(settings.brand_name || "AMELIA Studio");
  const [notificationEmail, setNotificationEmail] = useState(
    settings.notification_email || ""
  );
  const [smtpHost, setSmtpHost] = useState("smtp.gmail.com");
  const [smtpPort, setSmtpPort] = useState("465");

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [testToEmail, setTestToEmail] = useState(
    settings.notification_email || ""
  );
  const [sendingTest, setSendingTest] = useState(false);
  const [isPending, startTransition] = useTransition();

  async function loadMeta() {
    setLoading(true);
    const res = await getSmtpEmailSettingsAction();
    setLoading(false);
    setLoaded(true);
    if (!res.ok) {
      onNotify("error", res.error);
      return;
    }
    setMeta(res.meta);
    setSmtpUser(res.meta.smtpUser);
    setFromName(res.meta.fromName || settings.brand_name || "AMELIA Studio");
    setNotificationEmail(
      res.meta.notificationEmail || settings.notification_email || ""
    );
    setSmtpHost(res.meta.smtpHost || "smtp.gmail.com");
    setSmtpPort(String(res.meta.smtpPort || 465));
    setTestToEmail(
      res.meta.notificationEmail ||
        res.meta.smtpUser ||
        settings.notification_email ||
        ""
    );
  }

  useEffect(() => {
    if (open && !loaded && !loading) {
      loadMeta();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!smtpUser.trim()) {
      onNotify("error", "Ingresa el correo remitente para notificaciones.");
      return;
    }
    if (meta?.source !== "database" && !smtpPass.replace(/\s+/g, "").trim()) {
      onNotify(
        "error",
        "Ingresa la Contraseña de Aplicación de 16 caracteres para activar esta cuenta."
      );
      return;
    }

    startTransition(async () => {
      const res = await saveSmtpEmailSettingsAction({
        smtpUser,
        smtpPass: smtpPass.trim() ? smtpPass : undefined,
        smtpHost,
        smtpPort: Number(smtpPort) || 465,
        fromName,
        notificationEmail,
      });

      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }

      setMeta(res.meta);
      setSmtpPass("");
      setTestToEmail(res.meta.notificationEmail || res.meta.smtpUser);
      onSettingsUpdated(res.settings);
      onNotify(
        "success",
        `¡Correo de notificaciones guardado (${res.meta.smtpUser})! Ahora puedes enviar un correo de prueba.`
      );
    });
  }

  async function handleSendTest() {
    const target = testToEmail.trim() || notificationEmail.trim() || smtpUser.trim();
    if (!target) {
      onNotify("error", "Escribe un correo destino para recibir la prueba.");
      return;
    }
    setSendingTest(true);
    const res = await sendTestEmailAction({ toEmail: target });
    setSendingTest(false);
    if (!res.ok) {
      onNotify("error", res.error);
      return;
    }
    onNotify(
      "success",
      `¡Correo de prueba enviado a ${target}! Revisa tu bandeja de entrada.`
    );
  }

  function handleResetToEnv() {
    if (
      !window.confirm(
        "¿Volver a usar el correo configurado en las variables de respaldo de Vercel?"
      )
    ) {
      return;
    }
    startTransition(async () => {
      const res = await resetSmtpEmailSettingsAction();
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      setSmtpPass("");
      await loadMeta();
      onNotify(
        "success",
        "Configuración restablecida al respaldo del servidor."
      );
    });
  }

  const subtitleText = meta?.smtpUser
    ? `${meta.smtpUser} · ${
        meta.source === "database"
          ? "Configurado desde el panel (cifrado)"
          : "Usando respaldo de Vercel"
      }`
    : settings.notification_email
    ? `Alertas: ${settings.notification_email} · Configura el buzón remitente SMTP y envía pruebas.`
    : "Configura tu correo genérico para notificaciones, alertas y Política de Privacidad.";

  return (
    <CollapsibleSection
      title="Correo de Notificaciones (SMTP y Alertas)"
      subtitle={subtitleText}
      icon={<Mail className="h-4 w-4" />}
      badge={
        meta?.source === "database" ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
            <ShieldCheck className="h-3 w-3" />
            Panel activo
          </span>
        ) : undefined
      }
      open={open}
      onToggle={onToggle}
      bodyClassName="space-y-4"
    >
      {loading && !loaded ? (
        <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-fg">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Cargando configuración de correo...
        </div>
      ) : (
        <div className="space-y-4 min-w-0">
          {/* Status Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-bg/45 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="h-4 w-4 shrink-0 text-accent" />
              <p className="min-w-0 break-words text-fg">
                {meta?.source === "database" ? (
                  <>
                    Enviando desde{" "}
                    <strong className="break-all">{meta.smtpUser}</strong>{" "}
                    (contraseña cifrada con AES-256-GCM en servidor).
                  </>
                ) : meta?.source === "env" ? (
                  <>
                    Usando respaldo del servidor:{" "}
                    <strong className="break-all">{meta.smtpUser}</strong>.
                    Guarda tu nuevo correo genérico aquí abajo para reemplazarlo.
                  </>
                ) : (
                  "Aún no hay un correo remitente configurado."
                )}
              </p>
            </div>
            {meta?.source === "database" && (
              <button
                type="button"
                disabled={isPending}
                onClick={handleResetToEnv}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-muted-fg hover:text-fg cursor-pointer shrink-0"
              >
                <RotateCcw className="h-3 w-3" />
                Usar respaldo
              </button>
            )}
          </div>

          {/* Main SMTP Form */}
          <form onSubmit={handleSave} className="space-y-3.5 min-w-0">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs min-w-0">
                <span className="font-medium text-muted-fg">
                  Correo remitente (buzón de notificaciones) *
                </span>
                <input
                  type="email"
                  required
                  value={smtpUser}
                  onChange={(e) => setSmtpUser(e.target.value)}
                  placeholder="ej. notificaciones.ameliastudio@gmail.com"
                  className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                />
              </label>

              <label className="space-y-1 text-xs min-w-0">
                <span className="font-medium text-muted-fg">
                  Nombre visible que verán las clientas
                </span>
                <input
                  type="text"
                  value={fromName}
                  onChange={(e) => setFromName(e.target.value)}
                  placeholder="Ej. AMELIA Studio"
                  maxLength={80}
                  className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1 text-xs min-w-0">
                <span className="block font-medium text-muted-fg">
                  Contraseña de aplicación (16 letras de Google){" "}
                  {meta?.source === "database" ? "(opcional si no cambió)" : "*"}
                </span>
                <div className="relative">
                  <input
                    type={showPass ? "text" : "password"}
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    autoComplete="new-password"
                    placeholder={
                      meta?.source === "database" && meta.hasPassword
                        ? "Guardada cifrada · déjalo vacío para conservarla"
                        : "xxxx xxxx xxxx xxxx"
                    }
                    className="w-full rounded-xl border border-border bg-bg/50 py-2 pl-3 pr-10 text-sm font-mono text-fg focus:border-accent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={
                      showPass ? "Ocultar contraseña" : "Mostrar contraseña"
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-fg hover:text-fg cursor-pointer"
                  >
                    {showPass ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-muted-fg">
                  Se guarda cifrada en una tabla privada del servidor y nunca se
                  expone al navegador. Los espacios se eliminan automáticamente.
                </p>
              </div>

              <div className="space-y-1 text-xs min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-muted-fg">
                    Correo de alertas, Reply-To y Privacidad *
                  </span>
                  {smtpUser.trim() &&
                    notificationEmail.trim().toLowerCase() !==
                      smtpUser.trim().toLowerCase() && (
                      <button
                        type="button"
                        onClick={() => setNotificationEmail(smtpUser.trim())}
                        className="text-[11px] font-semibold text-accent hover:underline cursor-pointer shrink-0"
                      >
                        Usar el mismo
                      </button>
                    )}
                </div>
                <input
                  type="email"
                  required
                  value={notificationEmail}
                  onChange={(e) => setNotificationEmail(e.target.value)}
                  placeholder="ej. notificaciones.ameliastudio@gmail.com"
                  className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                />
                <p className="text-[11px] text-muted-fg">
                  Aquí llegan las alertas de nuevas citas/cancelaciones y se
                  muestra en la Política de Privacidad.
                </p>
              </div>
            </div>

            {/* Optional Advanced SMTP Host / Port */}
            <div className="pt-0.5">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted-fg hover:text-accent cursor-pointer"
              >
                <Settings2 className="h-3.5 w-3.5" />
                Ajustes avanzados del servidor SMTP (por defecto Gmail)
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    showAdvanced ? "rotate-180" : ""
                  }`}
                />
              </button>

              {showAdvanced && (
                <div className="mt-2.5 grid grid-cols-1 gap-3 rounded-2xl border border-border bg-bg/35 p-3 sm:grid-cols-3">
                  <label className="space-y-1 text-xs sm:col-span-2">
                    <span className="font-medium text-muted-fg">
                      Servidor SMTP (Host)
                    </span>
                    <input
                      type="text"
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                      placeholder="smtp.gmail.com"
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs font-mono text-fg focus:border-accent focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">Puerto</span>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={smtpPort}
                      onChange={(e) => setSmtpPort(e.target.value)}
                      placeholder="465"
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs font-mono text-fg focus:border-accent focus:outline-none"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                Guardar configuración de correo
              </button>
            </div>
          </form>

          {/* Test Email Box */}
          <div className="rounded-2xl border border-accent/25 bg-accent/6 p-3.5 space-y-2.5 min-w-0">
            <p className="text-xs font-semibold text-fg">
              Probar envío de correo al instante
            </p>
            <p className="text-[11px] text-muted-fg">
              Después de guardar, envía un correo de prueba para confirmar que
              Google aceptó tu contraseña de aplicación y los correos llegan
              correctamente.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="email"
                value={testToEmail}
                onChange={(e) => setTestToEmail(e.target.value)}
                placeholder="Correo donde recibir la prueba"
                className="flex-1 min-w-0 rounded-xl border border-border bg-surface px-3 py-2 text-xs sm:text-sm text-fg focus:border-accent focus:outline-none"
              />
              <button
                type="button"
                disabled={sendingTest}
                onClick={handleSendTest}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-fg shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {sendingTest ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Enviar correo de prueba
              </button>
            </div>
          </div>

          {/* Built-in Step-by-Step Gmail App Password Manual */}
          <div className="rounded-2xl border border-border bg-bg/40 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowManual((v) => !v)}
              className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left text-xs font-semibold text-fg hover:bg-surface-muted/40 transition cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <BookOpen className="h-4 w-4 text-accent shrink-0" />
                <span className="break-words">
                  Manual paso a paso: ¿Cómo crear la Contraseña de Aplicación en
                  Gmail?
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-muted-fg transition-transform ${
                  showManual ? "rotate-180 text-accent" : ""
                }`}
              />
            </button>

            {showManual && (
              <div className="border-t border-border/65 px-3.5 py-3.5 space-y-2.5 text-xs text-muted-fg leading-relaxed">
                <p className="text-fg font-medium">
                  Gmail no permite usar la contraseña normal de tu cuenta para
                  envíos automáticos; requiere una{" "}
                  <strong>Contraseña de aplicación</strong> de 16 letras. Sigue
                  estos pasos desde la cuenta genérica nueva:
                </p>
                <ol className="list-decimal pl-5 space-y-2">
                  <li>
                    Inicia sesión en Google con tu{" "}
                    <strong className="text-fg">nuevo correo genérico</strong> y
                    abre{" "}
                    <a
                      href="https://myaccount.google.com/security"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 font-semibold text-accent underline"
                    >
                      Seguridad de tu cuenta Google
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    .
                  </li>
                  <li>
                    En la sección{" "}
                    <strong className="text-fg">
                      Cómo accedes a Google
                    </strong>
                    , activa la{" "}
                    <strong className="text-fg">Verificación en 2 pasos</strong>{" "}
                    (si aún no está activa, Google te pedirá confirmar tu
                    celular). Sin este paso, la opción de Contraseñas de
                    aplicación no aparece.
                  </li>
                  <li>
                    Una vez activa la Verificación en 2 pasos, entra directo a{" "}
                    <a
                      href="https://myaccount.google.com/apppasswords"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 font-semibold text-accent underline"
                    >
                      Contraseñas de aplicaciones
                      <ExternalLink className="h-3 w-3" />
                    </a>{" "}
                    (o busca <em>“Contraseñas de aplicaciones”</em> en la barra
                    superior de tu cuenta Google).
                  </li>
                  <li>
                    En <strong className="text-fg">Nombre de la app</strong>,
                    escribe{" "}
                    <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] text-fg">
                      AMELIA Studio
                    </code>{" "}
                    y haz clic en <strong className="text-fg">Crear</strong>.
                  </li>
                  <li>
                    Google mostrará un código amarillo de{" "}
                    <strong className="text-fg">16 letras</strong> (ejemplo:{" "}
                    <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] text-fg">
                      abcd efgh ijkl mnop
                    </code>
                    ). Cópialo exactamente como aparece.
                  </li>
                  <li>
                    Pega el correo nuevo y ese código de 16 letras aquí arriba,
                    haz clic en{" "}
                    <strong className="text-fg">
                      Guardar configuración de correo
                    </strong>{" "}
                    y presiona{" "}
                    <strong className="text-fg">Enviar correo de prueba</strong>{" "}
                    para confirmar que todo funciona.
                  </li>
                </ol>
                <p className="rounded-xl border border-amber-300/70 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950">
                  <strong>Tip:</strong> Si cambias la contraseña principal de
                  esa cuenta de Gmail en el futuro, Google revoca las
                  contraseñas de aplicación por seguridad y solo tendrías que
                  repetir los pasos 3 a 6 aquí mismo.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </CollapsibleSection>
  );
}
