"use client";

import { useState } from "react";
import { FlaskConical, X } from "lucide-react";

interface DevEnvironmentBannerProps {
  branchName: string;
}

export function DevEnvironmentBanner({
  branchName,
}: DevEnvironmentBannerProps) {
  const [hidden, setHidden] = useState(false);

  if (hidden) return null;

  return (
    <div className="relative z-50 border-b border-amber-500/40 bg-amber-950 px-3 py-1.5 text-amber-100">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 text-[11px] sm:text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-950">
            <FlaskConical className="h-3 w-3" />
            DEV
          </span>
          <p className="truncate font-medium">
            Entorno de desarrollo (<strong>{branchName}</strong>) · Pruebas
            previas antes de pasar a producción
          </p>
        </div>
        <button
          type="button"
          onClick={() => setHidden(true)}
          aria-label="Ocultar aviso de desarrollo"
          className="shrink-0 rounded-full p-1 text-amber-200 hover:bg-amber-900 hover:text-white cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
