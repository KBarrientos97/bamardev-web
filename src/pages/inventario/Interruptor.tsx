// Sacado de Productos.tsx (15-dic) para que lo compartan el formulario del artículo
// y «Venta por unidad» sin importarse en círculo. Es el mismo, sin cambios.

/**
 * Interruptor de sí/no.
 *
 * Es un checkbox por dentro (el teclado y el lector de pantalla lo ven como lo
 * que es); lo que cambia es que se lee encendido o apagado desde lejos. Vale la
 * pena en estos dos: "maneja lote" decide si el ingreso pide vencimiento, y
 * "controlado" si la venta se asienta en el libro del SEDES. Un tilde de 16 px
 * es poco para dos decisiones de ese peso.
 */
export function Interruptor({
  titulo,
  ayuda,
  activo,
  onChange,
  peligroso,
  bloqueado,
}: {
  titulo: string;
  ayuda: string;
  activo: boolean;
  onChange: (v: boolean) => void;
  /** Lo enciende en rojo: no es una preferencia, es una obligación legal. */
  peligroso?: boolean;
  /**
   * Fijo en lo que muestra: lo decide otro campo (el controlado con una
   * receta archivada o valorada). La `ayuda` tiene que decir por qué.
   */
  bloqueado?: boolean;
}) {
  return (
    <label
      className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
        bloqueado ? "cursor-not-allowed" : "cursor-pointer"
      } ${
        activo
          ? peligroso
            ? "border-danger/40 bg-danger-bg/40"
            : "border-primary/40 bg-primary-50/60"
          : "border-borde bg-white"
      }`}
    >
      <span className="min-w-0">
        <span className="block text-[13px] font-semibold text-texto">{titulo}</span>
        <span className="block text-xs text-texto-3">{ayuda}</span>
      </span>
      <input
        type="checkbox"
        checked={activo}
        disabled={bloqueado}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-primary-100 peer-disabled:opacity-60 ${
          activo ? (peligroso ? "bg-danger" : "bg-primary-boton") : "bg-slate-300"
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
            activo ? "left-[1.375rem]" : "left-0.5"
          }`}
        />
      </span>
    </label>
  );
}
