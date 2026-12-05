import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getServerNotificationEmail, getSiteSettings } from "@/lib/queries";
import { BrandMark } from "@/components/BrandMark";

export const dynamic = "force-dynamic";

export default async function PrivacyPolicyPage() {
  const [settings, contactEmail] = await Promise.all([
    getSiteSettings(),
    getServerNotificationEmail(),
  ]);

  const formattedDate = new Intl.DateTimeFormat("es-CO", {
    timeZone: settings.studio_timezone || "America/Bogota",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date());

  return (
    <div className="min-h-screen flex flex-col">
      <div className="h-1.5 w-full bg-gradient-to-r from-primary via-accent to-accent/70" />

      <header className="border-b border-accent/20 bg-bg/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/">
            <BrandMark settings={settings} size="sm" />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-accent/35 bg-surface px-4 py-2 text-xs font-medium text-fg transition hover:border-accent hover:bg-accent/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver al inicio
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 sm:py-12">
        <article className="rounded-3xl border border-accent/25 bg-surface p-6 shadow-sm sm:p-10 space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">
              Información Legal · Habeas Data
            </p>
            <h1 className="mt-1 font-display text-3xl font-semibold text-fg sm:text-4xl">
              Política de Privacidad y Tratamiento de Datos
            </h1>
            <p className="mt-2 text-xs text-muted-fg">
              Última actualización: {formattedDate}
            </p>
          </div>

          <section className="space-y-2 text-sm text-muted-fg leading-relaxed">
            <h2 className="font-semibold text-base text-fg">
              1. Información que recopilamos
            </h2>
            <p>
              En <strong className="text-fg">{settings.brand_name}</strong>{" "}
              tratamos tus datos personales conforme a la{" "}
              <strong className="text-fg">Ley 1581 de 2012</strong> (Colombia)
              y únicamente recopilamos la información necesaria para prestarte
              nuestros servicios de agenda en línea:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong className="text-fg">Datos de registro y contacto:</strong>{" "}
                nombre completo, correo electrónico (ingresado directamente o
                mediante inicio de sesión con Google) y teléfono de contacto.
              </li>
              <li>
                <strong className="text-fg">
                  Fecha de cumpleaños (opcional):
                </strong>{" "}
                si decides registrarla en tu perfil para acceder al beneficio de
                bono de descuento en tu mes de cumpleaños.
              </li>
              <li>
                <strong className="text-fg">Historial de reservas:</strong>{" "}
                servicios seleccionados, fechas, horarios, notas de tu cita,
                bonos redimidos y estado de cada reserva.
              </li>
              <li>
                <strong className="text-fg">
                  Suscripción a notificaciones push (opcional):
                </strong>{" "}
                si activas las alertas en tu celular o navegador, almacenamos el
                identificador técnico cifrado del dispositivo (<em>endpoint</em>{" "}
                y llaves Web Push) y el tipo de navegador.
              </li>
              <li>
                <strong className="text-fg">
                  Estadísticas básicas de navegación:
                </strong>{" "}
                página visitada, tipo de dispositivo (móvil, tablet o
                escritorio), origen de la visita y un identificador anónimo
                local para medir el funcionamiento del sitio.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm text-muted-fg leading-relaxed">
            <h2 className="font-semibold text-base text-fg">
              2. Finalidad y uso de la información
            </h2>
            <p>Utilizamos tu información exclusivamente para:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                Crear y autenticar tu cuenta de acceso a la plataforma de
                reservas.
              </li>
              <li>
                Agendar, confirmar, modificar, reprogramar o cancelar tus citas
                en el estudio.
              </li>
              <li>
                Enviarte correos electrónicos y notificaciones push sobre el
                estado de tus citas, recordatorios previos y enlaces de acceso.
              </li>
              <li>
                Enviarte tu bono especial en el mes de tu cumpleaños, avisos de
                promociones activas y notificaciones sobre cambios de
                disponibilidad o fechas bloqueadas del estudio.
              </li>
              <li>
                Mejorar la experiencia, disponibilidad y rendimiento de la
                aplicación mediante analítica interna agregada.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm text-muted-fg leading-relaxed">
            <h2 className="font-semibold text-base text-fg">
              3. Notificaciones Push, cookies y almacenamiento local
            </h2>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong className="text-fg">Cookies técnicas de sesión:</strong>{" "}
                empleamos cookies seguras administradas por el servidor para
                mantener tu sesión autenticada. No utilizamos cookies de
                publicidad de terceros.
              </li>
              <li>
                <strong className="text-fg">Almacenamiento local:</strong>{" "}
                guardamos únicamente preferencias locales no sensibles (como la
                opción de mantener sesión iniciada, el aviso de instalación de
                la app o un identificador anónimo de visita).
              </li>
              <li>
                <strong className="text-fg">Control de notificaciones:</strong>{" "}
                las notificaciones push son voluntarias y puedes desactivarlas
                en cualquier momento desde el ícono de campana en la barra
                superior de la app o desde los ajustes de tu navegador/celular.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm text-muted-fg leading-relaxed">
            <h2 className="font-semibold text-base text-fg">
              4. Almacenamiento, seguridad y proveedores tecnológicos
            </h2>
            <p>
              Tus datos se protegen mediante cifrado en tránsito (HTTPS/TLS),
              cabeceras de seguridad HTTP y políticas estrictas de control de
              acceso por rol (<em>Row Level Security</em>), garantizando que
              solo tú y la administración autorizada de{" "}
              <strong className="text-fg">{settings.brand_name}</strong> puedan
              consultar tus reservas. Para operar el servicio utilizamos
              proveedores de infraestructura segura en la nube (alojamiento web,
              base de datos/autenticación, envío de correos y mensajería push
              del navegador). Nunca vendemos ni cedemos tu información personal
              a terceros con fines comerciales.
            </p>
          </section>

          <section className="space-y-2 text-sm text-muted-fg leading-relaxed">
            <h2 className="font-semibold text-base text-fg">
              5. Derechos de los titulares (Habeas Data) y contacto
            </h2>
            <p>
              Como titular de tus datos personales tienes derecho a conocer,
              actualizar, rectificar y solicitar la supresión de tu información,
              así como a revocar la autorización para recibir avisos
              promocionales o solicitar la eliminación completa de tu cuenta en
              cualquier momento
              {contactEmail ? (
                <>
                  {" "}
                  escribiendo a{" "}
                  <a
                    href={`mailto:${contactEmail}`}
                    className="font-medium text-accent underline underline-offset-2"
                  >
                    {contactEmail}
                  </a>
                  .
                </>
              ) : (
                " comunicándote directamente con la administración del estudio."
              )}
            </p>
          </section>
        </article>
      </main>

      <footer className="border-t border-accent/20 bg-primary py-6 text-center text-xs text-primary-fg/80">
        © {new Date().getFullYear()} {settings.brand_name} ·{" "}
        {settings.brand_tagline}
      </footer>
    </div>
  );
}
