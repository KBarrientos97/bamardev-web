import type { ReactNode } from "react";

/** El botón de una opción tipo chip, el mismo en todos los diálogos de Mi plata. */
export function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={`min-h-11 rounded-xl border px-3.5 py-2 text-left text-[13px] font-semibold transition-colors ${
        activo
          ? "border-primary bg-primary-50 text-primary-700"
          : "border-borde bg-white text-texto-2 hover:border-primary hover:bg-primary-50"
      }`}
    >
      {children}
    </button>
  );
}
