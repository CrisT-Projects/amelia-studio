# AMELIA Studio — Sistema de Reservas y Gestión de Citas

Aplicación web full-stack para estudio de manicuría construida desde cero con **Next.js (App Router)**, **Supabase** (Auth, PostgreSQL, RLS, Realtime y Storage), **Tailwind CSS** y **Vercel**.

## Funcionalidades principales

- **Acceso y Redirección Inteligente por Rol:** Registro e inicio de sesión con correo + contraseña, **Magic Link** (acceso sin contraseña) y **Google OAuth**. Redirige automáticamente a `/admin` si el usuario es `admin` o a `/reservar` si es `client`.
- **Panel de Clientas (`/reservar`):**
  - Catálogo dinámico en tiempo real desde Supabase (servicios principales y adicionales/diseños con precio y duración).
  - Motor de disponibilidad (9:00 AM – 6:00 PM por defecto, bloques cada 30 min, descontando citas no canceladas y respetando días bloqueados).
  - Agendamiento en 1 clic e historial personal con estados en vivo.
- **Panel Administrativo (`/admin`):**
  - Agenda global del día actual con filtro por fecha o próximas citas.
  - Control de estados: `confirmed`, `completed`, `cancelled`.
  - CRUD completo de servicios y adicionales (nombre, descripción, categoría, duración, precio).
  - Bloqueo de días o rangos de vacaciones.
  - **Marca, Logo y Tema Visual:** Cambio de nombre, slogan, subida de logo a Supabase Storage, 5 paletas editoriales + colores personalizados, moneda, horario laboral y correo de alertas.
- **Alertas automáticas por correo:** Al confirmar una nueva reserva se envía un correo con el resumen completo al correo configurado (por defecto `yosisgamarra@gmail.com`).

## Variables de entorno

Copia `.env.example` a `.env.local` (y configúralas también en Vercel):

```bash
NEXT_PUBLIC_SUPABASE_URL=https://trkmskpkpfmdfgvzpjbx.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
RESEND_API_KEY=re_...
NOTIFICATION_FROM_EMAIL=AMELIA Studio <onboarding@resend.dev>
NOTIFICATION_TO_EMAIL=yosisgamarra@gmail.com
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

## Desarrollo local

```bash
npm install
npm run dev
```

Abre `http://localhost:3000`.

## Configuración de Google OAuth y URLs

1. En **Supabase Dashboard → Authentication → URL Configuration**, configura:
   - **Site URL:** tu URL de Vercel (o `http://localhost:3000` en local)
   - **Redirect URLs:** `http://localhost:3000/auth/callback` y `https://<tu-dominio>/auth/callback`
2. En **Supabase Dashboard → Authentication → Providers → Google**, habilita Google con tu Client ID y Client Secret de Google Cloud Console.
3. Si más adelante cambias tu subdominio `.vercel.app` o conectas un dominio propio (`.com`, `.co`, etc.) en Vercel, solo actualiza **Site URL** y **Redirect URLs** en Supabase y el origen autorizado en Google Cloud.
