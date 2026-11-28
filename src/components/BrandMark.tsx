import type { SiteSettings } from "@/lib/types";

interface BrandMarkProps {
  settings: Pick<SiteSettings, "brand_name" | "brand_tagline" | "logo_url">;
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
}

export function BrandMark({
  settings,
  size = "md",
  showTagline = true,
}: BrandMarkProps) {
  const logoDimensions =
    size === "sm"
      ? "h-10 w-10 rounded-xl"
      : size === "lg"
      ? "h-20 w-20 rounded-2xl"
      : "h-12 w-12 rounded-xl";

  const titleSize =
    size === "sm"
      ? "text-lg tracking-[0.22em]"
      : size === "lg"
      ? "text-3xl tracking-[0.28em]"
      : "text-xl tracking-[0.24em]";

  return (
    <div className="flex items-center gap-3.5">
      <div
        className={`${logoDimensions} overflow-hidden border border-border bg-surface-muted shadow-sm shrink-0`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={settings.logo_url || "/amelia-logo.jpg"}
          alt={`Logo de ${settings.brand_name}`}
          className="h-full w-full object-cover"
        />
      </div>
      <div className="min-w-0">
        <p className={`font-display font-semibold uppercase text-fg leading-none ${titleSize}`}>
          {settings.brand_name}
        </p>
        {showTagline && settings.brand_tagline && (
          <p className="mt-1 hidden text-xs text-muted-fg truncate sm:block">
            {settings.brand_tagline}
          </p>
        )}
      </div>
    </div>
  );
}
