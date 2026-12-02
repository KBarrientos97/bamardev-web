import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../components/Icon";
import { fechaConDia, sinPrefijoModulo } from "../../lib/academia/formato";
import type { CursoPublico, GrupoPublico, OpcionDeGrupo } from "../../lib/academia/tipos";
import { bs, hoyLocal } from "./piezasInscripcion";
import { pagosDelPlan } from "./restos";

/**
 * Las explicaciones de la inscripción (28-nov, pedido del dueño): la pantalla
 * muestra lo justo para decidir y el detalle sale en una hoja al tocar el
 * botón de información.
 */
export function BotonInfo({ texto, titulo, color, children }: { texto: string; titulo: string; color: string; children: ReactNode }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setAbierta(true)}
        aria-haspopup="dialog"
        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-3 text-[13px] font-semibold"
        style={{ color }}
      >
        <span aria-hidden="true" className="flex h-4 w-4 items-center justify-center rounded-full text-[11px] font-bold italic text-white" style={{ background: color }}>
          i
        </span>
        {texto}
      </button>
      {abierta && (
        <Hoja titulo={titulo} color={color} onCerrar={() => setAbierta(false)}>
          {children}
        </Hoja>
      )}
    </>
  );
}

/** Sube desde abajo en el celular; en la compu, una ventana al centro. */
function Hoja({ titulo, color, onCerrar, children }: { titulo: string; color: string; onCerrar: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const cerrar = useRef(onCerrar);
  useEffect(() => {
    cerrar.current = onCerrar;
  });
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    const alTecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") cerrar.current();
    };
    document.addEventListener("keydown", alTecla);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", alTecla);
      antes?.focus?.();
    };
  }, []);
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 sm:items-center sm:p-6"
      style={{ fontFamily: "Roboto, system-ui, sans-serif" }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        tabIndex={-1}
        className="max-h-[88dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 outline-none sm:max-w-md sm:rounded-2xl"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="text-lg font-bold text-[#111827]">{titulo}</h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F3F4F6] text-[#374151]">
            <Icon name="x" size={18} />
          </button>
        </div>
        {children}
        <button type="button" onClick={onCerrar} className="mt-5 w-full rounded-xl py-3 text-[15px] font-semibold text-white" style={{ background: color }}>
          Entendido
        </button>
      </div>
    </div>,
    document.body,
  );
}

function Numero({ n, color }: { n: number; color: string }) {
  return (
    <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white" style={{ background: color }}>
      {n}
    </span>
  );
}

/** Qué se aprende y dónde. */
export function InfoDelCurso({ curso, color }: { curso: CursoPublico; color: string }) {
  const modulos = curso.modulos?.length ? curso.modulos : curso.materias;
  const sedes = [...new Map(curso.grupos.map((g) => [g.sede.id, g.sede])).values()];
  return (
    <div className="space-y-4 text-sm text-[#374151]">
      {curso.descripcion && <p>{curso.descripcion}</p>}
      {modulos.length > 0 && (
        <ol className="space-y-2.5">
          {modulos.map((m, i) => (
            <li key={`${i}-${m}`} className="flex items-center gap-3">
              <Numero n={i + 1} color={color} />
              <span className="min-w-0 font-semibold text-[#111827]">{sinPrefijoModulo(m)}</span>
            </li>
          ))}
        </ol>
      )}
      {curso.precioModulo != null && modulos.length > 1 && <p>Son {modulos.length} módulos, uno por mes.</p>}
      {sedes.map((s) => (
        <p key={s.id} className="flex items-start gap-2">
          <Icon name="home" size={16} className="mt-0.5 shrink-0" />
          <span>
            <strong className="text-[#111827]">Sede {s.nombre}</strong>
            {s.direccion ? ` · ${s.direccion}` : ""}
          </span>
        </p>
      ))}
    </div>
  );
}

/**
 * Cómo se paga, paso por paso, con los montos del grupo elegido. El precio con
 * descuento sólo se nombra si todavía corre (la regla es la del servidor).
 */
export function InfoDelPago({ curso, grupo, color }: { curso: CursoPublico; grupo: GrupoPublico | null; color: string }) {
  const n = (curso.modulos?.length ? curso.modulos : curso.materias).length;
  const porModulo = curso.precioModulo ?? null;
  const opciones = grupo?.opciones ?? [];
  const minimo = opciones.find((o) => o.clave === "ADELANTO")?.monto ?? grupo?.adelantoDesde ?? null;
  const todo = opciones.find((o) => o.clave === "COMPLETO");
  const planes = opciones.filter((o) => o.clave !== "ADELANTO" && o.plan);
  const empezo = !!grupo && grupo.fechaInicio <= hoyLocal();
  const ahorro = todo ? (todo.ahorro ?? 0) : empezo ? 0 : (curso.ahorro ?? 0);
  const completo = todo?.monto ?? curso.precioCompleto ?? null;
  const pasos: [string, ReactNode][] = [
    minimo != null
      ? [`Asegurá tu lugar con ${bs(minimo)}`, "Se descuenta del curso: no es un costo aparte."]
      : ["Asegurá tu lugar", "Con tu primer pago."],
    [
      "Elegí cómo pagar el curso",
      <ul key="formas" className="space-y-1.5">
        {/* Con el servidor nuevo, cada plan del grupo con sus pagos y su total, como en la hoja de precios. */}
        {planes.map((o) => (
          <li key={o.clave}>
            <strong className="text-[#111827]">{o.clave === "COMPLETO" ? "Todo junto" : o.plan!.nombre}:</strong> {textoDelPlan(o)}
            {o.clave === "COMPLETO" && grupo && (o.ahorro ?? 0) > 0 ? `, pagando antes del ${fechaConDia(grupo.fechaInicio)}` : ""}.
          </li>
        ))}
        {planes.length === 0 && porModulo != null && n > 0 && (
          <li>
            <strong className="text-[#111827]">Mes a mes:</strong> {n} × {bs(porModulo)} = {bs(n * porModulo)}
          </li>
        )}
        {planes.length === 0 && ahorro > 0 && completo != null && (
          <li>
            <strong className="text-[#111827]">Todo junto:</strong> {bs(completo)} (ahorrás {bs(ahorro)}), pagando antes del{" "}
            {grupo ? fechaConDia(grupo.fechaInicio) : "inicio"}.
          </li>
        )}
        {planes.length === 0 && porModulo == null && <li>Según el plan del curso.</li>}
      </ul>,
    ],
    [
      "Pagá con QR",
      curso.pagoObligatorio
        ? "Al inscribirte y, después, entrando con tu carnet a «Pagar mi inscripción»."
        : "Desde esta página, entrando con tu carnet, o en la academia.",
    ],
  ];
  return (
    <ol className="space-y-4">
      {pasos.map(([titulo, detalle], i) => (
        <li key={titulo} className="flex gap-3">
          <Numero n={i + 1} color={color} />
          <div className="min-w-0 text-sm text-[#4B5563]">
            <p className="font-bold text-[#111827]">{titulo}</p>
            <div className="mt-0.5">{detalle}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** «3 × Bs 600 = Bs 1.800», «Bs 800 + Bs 600 + gratis = Bs 1.400 (ahorrás Bs 400)», «Bs 1.300 (ahorrás Bs 500)». */
function textoDelPlan(o: OpcionDeGrupo): string {
  const p = o.plan!;
  const ahorro = (o.ahorro ?? 0) > 0 ? ` (ahorrás ${bs(o.ahorro!)})` : "";
  // Un solo pago (el completo cubre los 3 módulos): nada va «gratis», es un pago único.
  if (p.pagos.length === 1) return `${bs(p.total)}${ahorro}`;
  const iguales = p.gratis === 0 && p.pagos.every((m) => m === p.pagos[0]);
  const pagos = iguales ? `${p.pagos.length} × ${bs(p.pagos[0])}` : pagosDelPlan(p);
  return `${pagos} = ${bs(p.total)}${ahorro}`;
}
