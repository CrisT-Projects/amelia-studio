/**
 * Resolves the active PostgREST / Postgres schema for the current environment.
 * - Production (`main`): `"public"`
 * - Development (`dev-main`, with `NEXT_PUBLIC_DB_SCHEMA=dev`): `"dev"`
 *
 * Typed as `"public"` to satisfy `@supabase/supabase-js` default GenericSchema
 * while passing `"dev"` cleanly at runtime to `Accept-Profile` / `Content-Profile`.
 */
export function getDbSchema(): "public" {
  const raw = process.env.NEXT_PUBLIC_DB_SCHEMA?.trim().toLowerCase();
  return (raw === "dev" ? "dev" : "public") as "public";
}
