"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";

export function MobileLandingNav() {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [open]);

  return (
    <div ref={menuRef} className="relative flex items-center gap-2 sm:hidden">
      <Link
        href="/login"
        className="rounded-full bg-accent px-4 py-1.5 text-xs font-semibold text-accent-fg shadow-xs"
      >
        Reservar
      </Link>
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        aria-label="Menú"
        className="rounded-full border border-border bg-surface p-2 text-fg hover:bg-surface-muted cursor-pointer"
      >
        {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-40 w-48 overflow-hidden rounded-2xl border border-accent/25 bg-surface p-1.5 shadow-xl">
          <Link
            href="/login"
            onClick={() => setOpen(false)}
            className="block rounded-xl px-3.5 py-2.5 text-xs font-medium text-fg hover:bg-accent/10 hover:text-accent"
          >
            Iniciar sesión
          </Link>
          <Link
            href="/login?mode=signup"
            onClick={() => setOpen(false)}
            className="block rounded-xl px-3.5 py-2.5 text-xs font-medium text-fg hover:bg-accent/10 hover:text-accent"
          >
            Crear cuenta
          </Link>
          <a
            href="#catalogo"
            onClick={() => setOpen(false)}
            className="block rounded-xl px-3.5 py-2.5 text-xs font-medium text-fg hover:bg-accent/10 hover:text-accent"
          >
            Ver servicios y precios
          </a>
          <Link
            href="/privacidad"
            onClick={() => setOpen(false)}
            className="block rounded-xl px-3.5 py-2.5 text-xs font-medium text-muted-fg hover:bg-accent/10 hover:text-accent"
          >
            Política de privacidad
          </Link>
        </div>
      )}
    </div>
  );
}
