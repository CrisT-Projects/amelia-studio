import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getSiteSettings } from "@/lib/queries";
import { BrandMark } from "@/components/BrandMark";

export const dynamic = "force-dynamic";

export default async function PrivacyPolicyPage() {
  const settings = await getSiteSettings();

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

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6">
        <article className="rounded-3xl border border-accent/25 bg-surface p-7 shadow-sm sm:p-10 space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">
              Información Legal
            </p>
            <h1 className="mt-1 font-display text-3xl font-semibold text-fg sm:text-4xl">
              Política de Privacidad
            </h1>
            <p className="mt-2 text-xs text-muted-fg">
              Última actualización: {new Date().toLocaleDateString("es-CO", { year: "numeric", month: "long", day: "numeric" })}
            </p>
          </div>

          <section className="space-y-2 text-sm text-muted-fg leading-relaxed">
            <h2 className="font-semibold text-base text-fg">
              1. Información que recopilamos
            </h2>
            <p>
              En <strong className="text-fg">{settings.brand_name}</strong> únicamente
              recopilamos los datos necesarios para gestionar tus citas de manicuría y
              servicios del estudio: tu nombre completo, correo electrónico (proporcionado
              directamente o mediante inicio de sesión con Google) y el historial de
              reservas que solicites.
            </p>
          </section>

          <section className="space-y-2 text-sm text-muted-fg leading-relaxed">
            <h2 className="font-semibold text-base text-fg">
              2. Uso de la información
            </h2>
            <p>Utilizamos tu información exclusivamente para:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Crear y autenticar tu cuenta de acceso al panel de reservas.</li>
              <li>Registrar, confirmar, reprogramar o cancelar tus citas.</li>
              <li>
                Enviarte notificaciones por correo electrónico sobre el estado de tus
                reservas (pendiente, confirmada o cancelada) y enlaces de acceso.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm text-muted-fg leading-relaxed">
            <h2 className="font-semibold text-base text-fg">
              3. Almacenamiento y protección de datos
            </h2>
            <p>
              Tus datos se almacenan de forma segura en infraestructura en la nube con
              cifrado y controles de acceso por rol (Row Level Security), de modo que solo
              tú y la administración de <strong className="text-fg">{settings.brand_name}</strong>{" "}
              pueden consultar tus reservas. Nunca vendemos ni compartimos tu información
              personal con terceros con fines comerciales.
            </p>
          </section>

          <section className="space-y-2 text-sm text-muted-fg leading-relaxed">
            <h2 className="font-semibold text-base text-fg">
              4. Derechos de los usuarios y contacto
            </h2>
            <p>
              Puedes solicitar la actualización o eliminación de tu cuenta y datos
              personales en cualquier momento escribiendo a{" "}
              <a
                href={`mailto:${settings.notification_email}`}
                className="font-medium text-accent underline underline-offset-2"
              >
                {settings.notification_email}
              </a>
              .
            </p>
          </section>
        </article>
      </main>

      <footer className="border-t border-accent/20 bg-primary py-6 text-center text-xs text-primary-fg/80">
        © {new Date().getFullYear()} {settings.brand_name} · {settings.brand_tagline}
      </footer>
    </div>
  );
}
