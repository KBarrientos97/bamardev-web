import { Fragment, useRef, useState, type ReactNode } from "react";
import { Icon } from "../../../components/Icon";
import { Boton, Modal } from "../../../components/ui";
import { fechaLarga, fmtNumero, hoyIso } from "../../../lib/nutricion/calculo";
import { apiSeguimiento, hojaDesactualizada } from "../../../lib/nutricion/seguimiento/api";
import { delCatalogo, fmtDosis, textoPresentacion } from "../../../lib/nutricion/seguimiento/formato";
import { hayErrores } from "../../../lib/nutricion/seguimiento/formulario";
import type { CatalogoSeguimiento, MovimientoVial, Tratamiento, TipoMovimientoVial, VialesActual } from "../../../lib/nutricion/seguimiento/tipos";
import {
  avisoDeMovimiento,
  avisosViales,
  equivalenciaDelAbierto,
  erroresDeMovimiento,
  estadoDe,
  dosisAnotadaDe,
  formaDelAbierto,
  formasDelAbierto,
  fraseCompleta,
  frasesPaciente,
  frasesViales,
  MAX_VIALES,
  mismoProducto,
  movimientoAInput,
  movimientoCambio,
  movimientoDesde,
  movimientoVacio,
  productoDe,
  productosParaViales,
  textoMovimiento,
  textoViales,
  tonoViales,
  unidadDeLasDosis,
  vialDelMovimiento,
  type AbiertoEn,
  type ErroresMovimiento,
  type FormMovimientoVial,
  type LineaSemana,
  type TonoViales,
} from "../../../lib/nutricion/seguimiento/viales";
import { CampoNumero, CampoTexto, Rotulo } from "../piezas";
import { SelectorVial } from "./bloques";
import { CLASE_MARCADO, CLASE_SIN_MARCAR } from "./DiaSemana";
import { BotonSugerencia } from "./piezas";

/**
 * Los viales del paciente y cuánto le queda (CONTRATO-nutricion-viales-17dic
 * §3): la pastilla de la hoja del paciente, el diálogo «Viales» (el estado, la
 * compra y el conteo), el renglón de la hoja «Semana» y la tarjeta que ve el
 * paciente. La cuenta de lo que queda la hace el servidor; acá sólo se muestra
 * y se anotan las compras y los conteos.
 */

/** Un texto con tramos en **negrita** (así los escriben `frasesViales` y `frasesPaciente`). */
export function Negritas({ texto }: { texto: string }) {
  return (
    <>
      {texto.split("**").map((parte, i) => (i % 2 === 1 ? <strong key={i} className="font-bold">{parte}</strong> : <Fragment key={i}>{parte}</Fragment>))}
    </>
  );
}

// ── La pastilla ─────────────────────────────────────────────────────────────

/**
 * Los tonos de la pastilla: neutro mientras alcanza, `warning` con la última
 * dosis y `danger` si ya no hay (o se aplicó sin viales cargados). NO el azul
 * del día ni el verde de «Mes N»: cada pastilla del título dice una cosa.
 */
const TONO_PASTILLA: Record<TonoViales, string> = {
  normal: "bg-muted text-texto-2 ring-borde",
  poco: "bg-warning-bg text-warning-text ring-warning-text/25",
  sin: "bg-danger-bg text-danger-text ring-danger-text/25",
};

/** Mismo tamaño que la del día (13 px), sin heredar el del título y entera: si no entra, baja. */
const PASTILLA = "inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-medium leading-4 tracking-normal ring-1 ring-inset";

/**
 * «Vial · 3 viales + 12,5 mg» al lado del nombre del paciente, después de la del
 * día (§3.2). Con `onAbrir` (quien edita) es un botón de 44 px con el lápiz que
 * abre «Viales»; sin él, texto. Con la última dosis lo dice al final (desde
 * `sm`: en el teléfono la pastilla ya es lo más ancho del renglón).
 */
export function ChipViales({
  actual,
  dosis = null,
  onAbrir,
  className = "",
}: {
  actual: VialesActual;
  /** La dosis actual como se anotó («8 UI»), para la frase del lector de pantalla. */
  dosis?: string | null;
  onAbrir?: () => void;
  className?: string;
}) {
  const tono = tonoViales(actual);
  const sufijo = tono === "sin" ? null : actual.alcanzaDosis === 1 ? "Última dosis" : actual.alcanzaDosis === 0 ? "No alcanza" : null;
  const contenido = (
    <>
      {/* En un teléfono muy angosto (menos de 352 px) no entraba con los dos íconos: el del frasco se va, como el calendario del día. */}
      <Icon name="vial" size={14} className="shrink-0 max-[351px]:hidden" />
      <span>{textoViales(estadoDe(actual))}</span>
      {sufijo && <span className="font-bold max-sm:hidden">· {sufijo}</span>}
      {onAbrir && <Icon name="edit" size={13} className="shrink-0 opacity-75" />}
    </>
  );
  const frase = fraseCompleta(actual, dosis);
  if (!onAbrir) {
    return (
      <span className={`${PASTILLA} ${TONO_PASTILLA[tono]} ${className}`}>
        <span aria-hidden="true" className="contents">
          {contenido}
        </span>
        <span className="sr-only">Viales: {frase}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onAbrir}
      aria-label={`Viales: ${frase} Tocá para ver o corregir.`}
      title="Ver los viales"
      className={`group/vial inline-flex min-h-11 max-w-full shrink-0 items-center rounded-full outline-none lg:min-h-9 ${className}`}
    >
      <span className={`${PASTILLA} ${TONO_PASTILLA[tono]} transition-shadow group-hover/vial:ring-2 group-focus-visible/vial:ring-2 group-focus-visible/vial:ring-primary`}>{contenido}</span>
    </button>
  );
}

// ── Elegir una cantidad ─────────────────────────────────────────────────────

/**
 * Los botones «1 · 2 · 3 · 4 · Otro» de «¿Cuántos compró?» (y de los cerrados del
 * conteo, que arrancan en 0). NINGUNO viene marcado. «Otro» abre un campo para
 * escribir el número (hasta `MAX_VIALES`); es un botón cuyo único fin es empezar
 * a escribir, así que ahí sí toma el foco, también con el dedo (`foco.ts`).
 * `desmarcable`: otro toque sobre el marcado lo deja sin elegir (el campo es
 * opcional al iniciar el tratamiento). `valor`: "" o el número, como el formulario.
 */
export function ElegirCantidad({
  id,
  etiqueta,
  valor,
  onCambiar,
  opciones,
  desmarcable = false,
  invalido = false,
}: {
  id: string;
  etiqueta: string;
  valor: string;
  onCambiar: (v: string) => void;
  opciones: number[];
  desmarcable?: boolean;
  invalido?: boolean;
}) {
  // Un valor guardado que no es de los botones (al corregir una compra de 6) viene en «Otro».
  const [otro, setOtro] = useState(() => valor.trim() !== "" && !opciones.some((n) => String(n) === valor.trim()));
  const campo = useRef<HTMLInputElement>(null);
  const tocar = (n: number) => {
    const marcado = !otro && valor === String(n);
    setOtro(false);
    onCambiar(marcado && desmarcable ? "" : String(n));
  };
  const tocarOtro = () => {
    if (otro) {
      if (desmarcable) {
        setOtro(false);
        onCambiar("");
      }
      return;
    }
    setOtro(true);
    onCambiar("");
    setTimeout(() => campo.current?.focus(), 0);
  };
  return (
    <div className="space-y-2">
      <div role="group" aria-label={etiqueta} className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {opciones.map((n) => {
          const marcado = !otro && valor === String(n);
          return (
            <button
              key={n}
              type="button"
              aria-pressed={marcado}
              onClick={() => tocar(n)}
              className={`min-h-12 min-w-0 rounded-xl border-2 px-1 text-[15px] font-semibold tabular-nums transition-colors ${
                !marcado && invalido ? "border-danger/60 bg-white text-texto-2" : marcadoONo(marcado)
              }`}
            >
              {n}
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={otro}
          onClick={tocarOtro}
          className={`min-h-12 min-w-0 whitespace-nowrap rounded-xl border-2 px-1 text-[15px] font-semibold transition-colors ${
            !otro && invalido ? "border-danger/60 bg-white text-texto-2" : marcadoONo(otro)
          }`}
        >
          Otro
        </button>
      </div>
      {otro && (
        <div className="w-32">
          <CampoNumero
            ref={campo}
            id={`${id}-otro`}
            aria-label={`${etiqueta}: otra cantidad`}
            inputMode="numeric"
            value={valor}
            onChange={onCambiar}
            invalido={invalido}
            maxLength={3}
            placeholder={`1 a ${MAX_VIALES}`}
            className="min-h-12 text-base"
          />
        </div>
      )}
    </div>
  );
}

// ── El diálogo «Viales» ─────────────────────────────────────────────────────

type Vista = { v: "estado" } | { v: "formulario"; corrigiendo: MovimientoVial | null } | { v: "borrar"; movimiento: MovimientoVial };

const ESTADO: Vista = { v: "estado" };

const marcadoONo = (marcado: boolean) => (marcado ? CLASE_MARCADO : CLASE_SIN_MARCAR);

const TONO_ESTADO: Record<TonoViales, string> = {
  normal: "bg-muted text-texto",
  poco: "bg-warning-bg text-warning-text",
  sin: "bg-danger-bg text-danger-text",
};

/**
 * «Viales» (§3.3): tres vistas en el MISMO diálogo, nunca dos hojas apiladas:
 * el estado (lo que le queda, los avisos y el historial), «Compró viales» y
 * «Corregir lo que queda». Cada guardado devuelve el `Tratamiento` entero y se
 * lo pasa a la hoja de atrás con `onCambio`; el diálogo sigue abierto y vuelve
 * al estado. `abrirEn="compra"` (desde la hoja «Semana») abre directo el
 * formulario de la compra y, al guardar o cancelar, se cierra: la hoja de abajo
 * sigue abierta con todo lo escrito.
 *
 * `Esc` y la ✕ cierran sólo lo de arriba: de un formulario vuelven al estado.
 * Ningún campo toma el foco solo con el dedo (`foco.ts`: acá ni en la PC, son
 * botones primero).
 */
export function DialogoViales({
  t,
  catalogo,
  pacienteNombre,
  abrirEn,
  onCerrar,
  onCambio,
  onDesactualizada,
}: {
  t: Tratamiento;
  catalogo: CatalogoSeguimiento;
  pacienteNombre: string;
  abrirEn?: "compra";
  onCerrar: () => void;
  /** El tratamiento ya cambiado por el servidor y el aviso: la hoja de atrás lo toma sin cerrarse. */
  onCambio: (t: Tratamiento, aviso: string) => void;
  /** El servidor dijo que la hoja de atrás quedó vieja (404 / 409): se vuelve a leer al cerrar. */
  onDesactualizada?: () => void;
}) {
  const directo = abrirEn === "compra";
  const viales = t.viales;
  const [vista, setVista] = useState<Vista>(directo ? { v: "formulario", corrigiendo: null } : ESTADO);
  const [tipo, setTipo] = useState<TipoMovimientoVial>("COMPRA");
  const [form, setForm] = useState<FormMovimientoVial>(() => movimientoVacio("COMPRA"));
  // Lo que había al abrir el formulario (para no llamar al servidor si corregir no cambió nada).
  const [inicial, setInicial] = useState<FormMovimientoVial>(form);
  // «Cambiar» (producto y vial): sin vial en el tratamiento ya viene abierto.
  const [cambiando, setCambiando] = useState(false);
  const [intento, setIntento] = useState(false);
  const [guardando, setGuardando] = useState(false);
  // Al toque, sin esperar el dibujo: dos toques seguidos en «Guardar» no lo mandan dos veces.
  const enCurso = useRef(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const hoy = hoyIso();

  const cambiar = <K extends keyof FormMovimientoVial>(campo: K, valor: FormMovimientoVial[K]) => setForm((f) => ({ ...f, [campo]: valor }));

  function abrirFormulario(nuevoTipo: TipoMovimientoVial, corrigiendo: MovimientoVial | null) {
    const f = corrigiendo ? movimientoDesde(corrigiendo) : movimientoVacio(nuevoTipo);
    setTipo(nuevoTipo);
    setForm(f);
    setInicial(f);
    // Sin vial cargado en el tratamiento, el del movimiento se escribe sí o sí: ya a la vista.
    setCambiando(!corrigiendo && !t.presentacion);
    setIntento(false);
    setError("");
    setAviso("");
    setVista({ v: "formulario", corrigiendo });
  }

  const volverAlEstado = () => {
    setVista(ESTADO);
    setError("");
    setIntento(false);
  };
  // Un formulario o la pregunta de borrar vuelven al estado; el estado (o el formulario abierto directo desde «Semana») cierra.
  const atras = () => (vista.v === "estado" || directo ? onCerrar() : volverAlEstado());

  const errores = erroresDeMovimiento(form, t, hoy, catalogo.uiPorMl);
  // «Hay un dato para revisar» se va en cuanto ya no queda nada mal: quedaba en rojo
  // debajo de un formulario ya corregido hasta el próximo «Guardar».
  const errorVisto = error === HAY_QUE_REVISAR && !hayErrores(errores) ? "" : error;
  const corrigiendo = vista.v === "formulario" ? vista.corrigiendo : null;
  const avisos = viales ? avisosViales(viales) : [];

  async function guardar() {
    if (enCurso.current) return;
    setIntento(true);
    if (hayErrores(errores)) {
      setError(HAY_QUE_REVISAR);
      return;
    }
    if (corrigiendo && !movimientoCambio(inicial, form, t, catalogo.uiPorMl)) {
      volverAlEstado();
      return;
    }
    setError("");
    enCurso.current = true;
    setGuardando(true);
    try {
      const cuerpo = movimientoAInput(form, t, !!corrigiendo, catalogo.uiPorMl);
      const nuevo = corrigiendo ? await apiSeguimiento.corregirViales(corrigiendo.id, cuerpo) : await apiSeguimiento.anotarViales(t.id, cuerpo);
      const texto = avisoDeMovimiento(form, !!corrigiendo);
      onCambio(nuevo, texto);
      if (directo) {
        onCerrar();
      } else {
        setAviso(texto);
        volverAlEstado();
      }
    } catch (e) {
      if (hojaDesactualizada(e)) onDesactualizada?.();
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      enCurso.current = false;
      setGuardando(false);
    }
  }

  async function borrar(m: MovimientoVial) {
    if (enCurso.current) return;
    enCurso.current = true;
    setGuardando(true);
    setError("");
    try {
      const nuevo = await apiSeguimiento.borrarViales(m.id);
      const texto = m.tipo === "COMPRA" ? "Se borró la compra." : "Se borró el conteo.";
      onCambio(nuevo, texto);
      setAviso(texto);
      volverAlEstado();
    } catch (e) {
      if (hojaDesactualizada(e)) onDesactualizada?.();
      setError(e instanceof Error ? e.message : "No se pudo borrar.");
    } finally {
      enCurso.current = false;
      setGuardando(false);
    }
  }

  const pie =
    vista.v === "formulario" ? (
      <>
        <Boton variante="ghost" className="min-h-11" onClick={atras} disabled={guardando}>
          Cancelar
        </Boton>
        <Boton className="min-h-11" onClick={() => void guardar()} disabled={guardando}>
          {guardando ? "Guardando…" : "Guardar"}
        </Boton>
      </>
    ) : vista.v === "borrar" ? (
      <>
        <Boton variante="ghost" className="min-h-11" onClick={volverAlEstado} disabled={guardando}>
          Cancelar
        </Boton>
        <Boton variante="danger" className="min-h-11" onClick={() => void borrar(vista.movimiento)} disabled={guardando}>
          {guardando ? "Borrando…" : "Borrar"}
        </Boton>
      </>
    ) : (
      <Boton variante="ghost" className="min-h-11" onClick={onCerrar}>
        Cerrar
      </Boton>
    );

  return (
    <Modal
      abierto
      titulo="Viales"
      subtitulo={pacienteNombre}
      onClose={guardando ? sinCerrar : atras}
      ancho="max-w-xl"
      // Con un formulario a medio llenar, un clic afuera no lo borra.
      cerrarAlClicAfuera={vista.v === "estado"}
      acciones={pie}
    >
      {vista.v === "estado" && (
        <div className="space-y-4">
          {aviso && (
            <p role="status" className="rounded-xl bg-primary-50 px-3.5 py-2.5 text-sm font-semibold text-primary-700">
              {aviso}
            </p>
          )}
          {viales?.actual ? <EstadoActual actual={viales.actual} dosis={dosisAnotadaDe(t)} /> : <SinViales producto={t.nombre} conMovimientos={(viales?.movimientos.length ?? 0) > 0} />}
          {avisos.length > 0 && (
            <ul className="space-y-1.5">
              {avisos.map((a) => (
                <li key={a} className={`flex items-start gap-2 text-[13px] ${a.startsWith("Se aplicaron") || a.includes("no se pudo") ? "font-semibold text-warning-text" : "text-texto-3"}`}>
                  <Icon name="info" size={15} className="mt-px shrink-0" />
                  <span className="min-w-0">{a}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <Boton className="min-h-12" icono="plus" onClick={() => abrirFormulario("COMPRA", null)}>
              Compró viales
            </Boton>
            <Boton variante="ghost" className="min-h-12" onClick={() => abrirFormulario("CONTEO", null)}>
              Corregir lo que queda
            </Boton>
          </div>
          {viales && viales.movimientos.length > 0 && <Historial movimientos={viales.movimientos} onEditar={(m) => abrirFormulario(m.tipo, m)} onBorrar={(m) => setVista({ v: "borrar", movimiento: m })} />}
        </div>
      )}

      {vista.v === "borrar" && (
        <div className="space-y-3">
          <p className="text-[15px] font-semibold text-texto">
            {vista.movimiento.tipo === "COMPRA" ? "¿Borrar esta compra?" : "¿Borrar este conteo?"} Lo que le queda se vuelve a calcular.
          </p>
          <p className="rounded-xl bg-muted px-3.5 py-2.5 text-sm text-texto-2">
            {fechaLarga(vista.movimiento.fecha)} · {textoMovimiento(vista.movimiento)}
          </p>
          {error && <ErrorDentro>{error}</ErrorDentro>}
        </div>
      )}

      {vista.v === "formulario" && (
        <div
          className="space-y-4"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void guardar();
            }
          }}
        >
          <div>
            <h3 className="text-[15px] font-bold text-texto">{tipo === "COMPRA" ? (corrigiendo ? "Corregir la compra" : "Compró viales") : corrigiendo ? "Corregir el conteo" : "Corregir lo que queda"}</h3>
            {tipo === "CONTEO" && !corrigiendo && (
              <p className="mt-0.5 text-[13px] text-texto-3">Contá lo que tiene ahora. Las semanas y compras que anotes después se cuentan desde acá.</p>
            )}
          </div>

          <ProductoYVial form={form} t={t} catalogo={catalogo} cambiando={cambiando} onCambiando={() => setCambiando(true)} cambiar={cambiar} errores={errores} intento={intento} />

          <div className="space-y-2">
            <p className="text-[13px] font-semibold text-texto-2">{tipo === "COMPRA" ? "¿Cuántos compró?" : "Viales cerrados"}</p>
            <ElegirCantidad
              id="vi-cantidad"
              etiqueta={tipo === "COMPRA" ? "¿Cuántos compró?" : "Viales cerrados"}
              valor={form.cantidad}
              onCambiar={(v) => cambiar("cantidad", v)}
              opciones={tipo === "COMPRA" ? [1, 2, 3, 4] : [0, 1, 2, 3, 4]}
              invalido={intento && !!errores.cantidad}
            />
            {(intento || form.cantidad) && errores.cantidad && <p className="text-xs text-danger-text">{errores.cantidad}</p>}
          </div>

          {tipo === "CONTEO" && <ElAbierto form={form} t={t} uiPorMl={catalogo.uiPorMl} cambiar={cambiar} errores={errores} intento={intento} />}

          <div className="grid gap-3 sm:grid-cols-2">
            <Rotulo htmlFor="vi-fecha" label="Fecha" error={intento ? errores.fecha : null}>
              <CampoTexto id="vi-fecha" type="date" value={form.fecha} max={hoy} invalido={intento && !!errores.fecha} onChange={(e) => cambiar("fecha", e.target.value)} className="min-h-12 text-base" />
            </Rotulo>
            <Rotulo htmlFor="vi-nota" label={<>Nota <span className="font-normal text-texto-4">(opcional)</span></>}>
              <CampoTexto id="vi-nota" value={form.nota} maxLength={200} autoComplete="off" onChange={(e) => cambiar("nota", e.target.value)} className="min-h-12 text-base" />
            </Rotulo>
          </div>

          {errorVisto && <ErrorDentro>{errorVisto}</ErrorDentro>}
        </div>
      )}
    </Modal>
  );
}

const sinCerrar = () => {};

const HAY_QUE_REVISAR = "Hay un dato para revisar.";

/** El error del servidor o de lo escrito, dentro del diálogo. */
function ErrorDentro({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-xl bg-danger-bg px-3.5 py-2.5 text-sm text-danger-text">
      {children}
    </p>
  );
}

/** Lo que le queda ahora, grande, en el color de su tono. */
function EstadoActual({ actual, dosis }: { actual: VialesActual; dosis: string | null }) {
  const f = frasesViales(actual, dosis);
  return (
    <div className={`space-y-1 rounded-2xl px-4 py-3.5 ${TONO_ESTADO[tonoViales(actual)]}`}>
      <p className="flex items-start gap-2.5 text-[17px] leading-snug">
        <Icon name="vial" size={22} className="mt-0.5 shrink-0" />
        <span className="min-w-0">
          <Negritas texto={f.queda} />
        </span>
      </p>
      {f.alcance && (
        <p className="pl-[34px] text-[15px] leading-snug">
          <Negritas texto={f.alcance} />
        </p>
      )}
    </div>
  );
}

function SinViales({ producto, conMovimientos }: { producto: string; conMovimientos: boolean }) {
  return (
    <p className="rounded-2xl bg-muted px-4 py-3.5 text-sm text-texto-2">
      {conMovimientos ? `Todavía no tiene viales de ${producto} anotados.` : "Anotá los viales que compró y se van descontando con cada dosis."}
    </p>
  );
}

function Historial({ movimientos, onEditar, onBorrar }: { movimientos: MovimientoVial[]; onEditar: (m: MovimientoVial) => void; onBorrar: (m: MovimientoVial) => void }) {
  return (
    <section aria-label="Historial de viales" className="space-y-1">
      <p className="text-xs font-bold uppercase tracking-[0.06em] text-texto-3">Historial</p>
      <ol className="divide-y divide-borde-soft">
        {movimientos.map((m) => (
          <li key={m.id} className="space-y-0.5 py-2.5">
            <p className="text-sm font-semibold text-texto">
              {fechaLarga(m.fecha)} · {textoMovimiento(m)}
            </p>
            <p className="text-xs text-texto-3">
              {m.producto}
              {m.registradoPor ? ` · cargó ${m.registradoPor}` : ""}
              {m.actualizadoPor && m.actualizadoEn !== m.creadoEn ? ` · corrigió ${m.actualizadoPor}` : ""}
            </p>
            {m.nota && <p className="whitespace-pre-line break-words text-[13px] text-texto-2">{m.nota}</p>}
            <div className="-ml-2 flex gap-1">
              <button type="button" onClick={() => onEditar(m)} className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-primary-700 hover:bg-muted lg:min-h-9">
                <Icon name="edit" size={14} />
                Editar
              </button>
              <button type="button" onClick={() => onBorrar(m)} className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-danger-text hover:bg-danger-bg lg:min-h-9">
                <Icon name="trash" size={14} />
                Borrar
              </button>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * «Viales de **Tirzepatida** · 15 mg en 0,5 ml» con «Cambiar» (§3.3): el
 * producto y el vial del tratamiento, en TEXTO (no hay nada que elegir). Con
 * «Cambiar», los botones del catálogo (ninguno marcado) y «Vial de [ ] mg en
 * [ ] ml» vacíos con las presentaciones de ese producto. Sin vial en el
 * tratamiento ya viene abierto y los mg son obligatorios.
 */
function ProductoYVial({
  form,
  t,
  catalogo,
  cambiando,
  onCambiando,
  cambiar,
  errores,
  intento,
}: {
  form: FormMovimientoVial;
  t: Tratamiento;
  catalogo: CatalogoSeguimiento;
  cambiando: boolean;
  onCambiando: () => void;
  cambiar: <K extends keyof FormMovimientoVial>(campo: K, valor: FormMovimientoVial[K]) => void;
  errores: ReturnType<typeof erroresDeMovimiento>;
  intento: boolean;
}) {
  const producto = productoDe(form, t);
  const vial = vialDelMovimiento(form, t);
  const productos = productosParaViales(
    catalogo.tratamientos.map((x) => x.nombre),
    t,
    form.producto,
  );
  const presentaciones = delCatalogo(catalogo, producto)?.presentaciones ?? [];
  // Mismo producto, otra concentración que la del tratamiento: la dosis se sigue pasando con la del tratamiento.
  const p = t.presentacion;
  const otraConcentracion =
    !!p && !!vial && vial.ml != null && mismoProducto(producto, t.nombre) && Math.abs(vial.mg / vial.ml - p.mg / p.ml) > 0.005;
  const errMg = intento || form.vialMg ? errores.vialMg : null;
  const errMl = intento || form.vialMl ? errores.vialMl : null;
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-xl bg-muted px-3.5 py-1.5">
        <p className="min-w-0 break-words py-1.5 text-sm text-texto-2">
          Viales de <strong className="font-bold text-texto">{producto}</strong>
          {vial ? ` · ${vial.ml != null ? textoPresentacion(vial.mg, vial.ml) : `${vial.mg} mg`}` : " · sin vial cargado"}
        </p>
        {!cambiando && (
          <button type="button" onClick={onCambiando} className="-mr-2 inline-flex min-h-11 items-center rounded-lg px-2 text-[13px] font-semibold text-primary-700 hover:bg-white lg:min-h-9">
            Cambiar
          </button>
        )}
      </div>
      {cambiando && (
        <div className="space-y-3 rounded-xl border border-borde p-3.5">
          <div className="space-y-2">
            <p className="text-[13px] font-semibold text-texto-2">Producto</p>
            <div role="group" aria-label="Producto" className="flex flex-wrap gap-2">
              {productos.map((n) => {
                const marcado = !!form.producto.trim() && mismoProducto(form.producto, n);
                return (
                  <BotonSugerencia key={n} aria-pressed={marcado} onClick={() => cambiar("producto", marcado ? "" : n)} className={marcado ? "border-primary! bg-primary-50! text-primary-700!" : ""}>
                    {n}
                  </BotonSugerencia>
                );
              })}
            </div>
          </div>
          <SelectorVial
            id="vi-vial"
            titulo="Presentación del vial"
            vialMg={form.vialMg}
            vialMl={form.vialMl}
            onCambiar={(mg, ml) => {
              cambiar("vialMg", mg);
              cambiar("vialMl", ml);
            }}
            presentaciones={presentaciones}
            primerPasoMg={null}
            uiPorMl={catalogo.uiPorMl}
            error={errMg ?? errMl}
            invalidoMg={!!errMg}
            invalidoMl={!!errMl}
            opcional={!!vialDelMovimiento({ ...form, vialMg: "", vialMl: "" }, t)}
          />
        </div>
      )}
      {!cambiando && intento && errores.vialMg && <p className="text-xs text-danger-text">{errores.vialMg}</p>}
      {otraConcentracion && p && (
        <p className="text-[13px] text-texto-3">
          El tratamiento pasa la dosis con el vial de {textoPresentacion(p.mg, p.ml)}. Si ahora usa este, cambialo también en «Editar tratamiento».
        </p>
      )}
    </div>
  );
}

const FORMAS_DEL_ABIERTO: Record<AbiertoEn, string> = {
  UI: "En UI",
  mg: "En mg",
  dosis: "Por las dosis que sacó",
  ninguno: "No hay ninguno abierto",
};

/**
 * «¿Cuánto queda en el abierto?» de un conteo, dicho como lo sabe la doctora: en
 * UI (lo que ve en la jeringa), en mg, o por las dosis que ya sacó de ese vial
 * («3 dosis de 8 UI»); se pasa a mg solo (`mgDelAbierto`). Kevin, 17-dic: había
 * pacientes con un vial a medias y el campo sólo aceptaba mg, que nadie sabe de
 * memoria. Ninguna forma viene elegida, como los cerrados de arriba; «8 UI (la
 * de ahora)» escribe la dosis del tratamiento sólo si se la toca.
 */
function ElAbierto({
  form,
  t,
  uiPorMl,
  cambiar,
  errores,
  intento,
}: {
  form: FormMovimientoVial;
  t: Tratamiento;
  uiPorMl: number;
  cambiar: <K extends keyof FormMovimientoVial>(campo: K, valor: FormMovimientoVial[K]) => void;
  errores: ErroresMovimiento;
  intento: boolean;
}) {
  const vial = vialDelMovimiento(form, t);
  const forma = formaDelAbierto(form, vial);
  const unidad = unidadDeLasDosis(t, vial);
  const actual = t.resumen.dosisActual;
  const sugerida = actual && actual.unidadDosis === unidad ? actual.dosis : null;
  const equivalencia = equivalenciaDelAbierto(form, t, uiPorMl);
  // El error de un campo se ve al intentar guardar o en cuanto se escribe algo (como estaba).
  const ver = (error: string | null | undefined, texto: string) => (intento || texto.trim() ? (error ?? null) : null);
  const errorUi = ver(errores.abiertoUi, form.abiertoUi);
  const errorMg = ver(errores.abiertoMg, form.abiertoMg);
  const errorSacadas = ver(errores.dosisSacadas, form.dosisSacadas);
  const errorCada = ver(errores.dosisDe, form.dosisDe);
  const sinElegir = intento ? (errores.abiertoEn ?? null) : null;
  const error = sinElegir ?? (forma === "UI" ? errorUi : forma === "mg" ? errorMg : forma === "dosis" ? (errorSacadas ?? errorCada) : null);

  return (
    <div className="space-y-2">
      <p className="text-[13px] font-semibold text-texto-2">¿Cuánto queda en el abierto?</p>
      <div role="group" aria-label="¿Cuánto queda en el abierto?" className="flex flex-wrap gap-1.5 sm:gap-2">
        {formasDelAbierto(vial).map((f) => {
          const marcado = forma === f;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={marcado}
              onClick={() => cambiar("abiertoEn", f)}
              className={`min-h-12 rounded-xl border-2 px-3.5 text-[15px] font-semibold transition-colors ${!marcado && sinElegir ? "border-danger/60 bg-white text-texto-2" : marcadoONo(marcado)}`}
            >
              {FORMAS_DEL_ABIERTO[f]}
            </button>
          );
        })}
      </div>

      {(forma === "UI" || forma === "mg") && (
        <div className="flex items-center gap-2.5">
          <label htmlFor="vi-abierto" className="text-[13px] font-semibold text-texto-2">
            Quedan
          </label>
          <div className="w-32">
            {forma === "UI" ? (
              <CampoNumero key="ui" id="vi-abierto" aria-label="UI que quedan en el vial abierto" value={form.abiertoUi} unidad="UI" invalido={!!errorUi} onChange={(v) => cambiar("abiertoUi", v)} className="min-h-12 text-base" />
            ) : (
              <CampoNumero key="mg" id="vi-abierto" aria-label="Miligramos que quedan en el vial abierto" value={form.abiertoMg} unidad="mg" invalido={!!errorMg} onChange={(v) => cambiar("abiertoMg", v)} className="min-h-12 text-base" />
            )}
          </div>
        </div>
      )}

      {forma === "dosis" && (
        <>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 text-[13px] font-semibold text-texto-2">
            <div className="flex items-center gap-2.5">
              <label htmlFor="vi-dosis-sacadas">Ya sacó</label>
              <div className="w-20">
                <CampoNumero id="vi-dosis-sacadas" aria-label="Dosis que ya sacó de ese vial" value={form.dosisSacadas} invalido={!!errorSacadas} maxLength={3} onChange={(v) => cambiar("dosisSacadas", v)} className="min-h-12 text-base" />
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <label htmlFor="vi-dosis-de">dosis de</label>
              <div className="w-32">
                <CampoNumero id="vi-dosis-de" aria-label="De cuánto es cada dosis" value={form.dosisDe} unidad={unidad} invalido={!!errorCada} onChange={(v) => cambiar("dosisDe", v)} className="min-h-12 text-base" />
              </div>
            </div>
            {sugerida != null && <BotonSugerencia onClick={() => cambiar("dosisDe", fmtNumero(sugerida, 3))}>{fmtDosis(sugerida, unidad)} (la de ahora)</BotonSugerencia>}
          </div>
          <p className="text-[13px] text-texto-3">Contá también la de hoy, si ya se la puso.</p>
        </>
      )}

      {equivalencia && !error && <p className="text-[13px] text-texto-3">{equivalencia}</p>}
      {error && <p className="text-xs text-danger-text">{error}</p>}
    </div>
  );
}

// ── La hoja «Semana»: lo que queda con la dosis de hoy ──────────────────────

const TONO_LINEA: Record<LineaSemana["tono"], string> = {
  normal: "text-texto-2",
  destacado: "rounded-lg bg-warning-bg px-2.5 py-1.5 font-semibold text-warning-text",
  peligro: "rounded-lg bg-danger-bg px-2.5 py-1.5 font-semibold text-danger-text",
};

/**
 * Debajo de «Dosis de hoy» (§3.5): lo que le queda y lo que le quedaría con
 * esta dosis. Si la dosis abre otro vial, va resaltado: es lo que la doctora
 * tiene que saber para ir a buscarlo. `onComprar` (quien edita) abre «Viales»
 * encima de la hoja, directo en la compra.
 */
export function RenglonVialesSemana({ lineas, onComprar }: { lineas: LineaSemana[]; onComprar?: () => void }) {
  return (
    <section aria-label="Viales" className="space-y-1.5 rounded-2xl border border-borde bg-muted/60 px-3.5 py-3 text-sm leading-snug sm:px-4">
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-texto-2">
        <Icon name="vial" size={15} className="shrink-0" />
        Viales
      </p>
      {lineas.map((l, i) => (
        <p key={i} className={TONO_LINEA[l.tono]}>
          {l.texto}
        </p>
      ))}
      {onComprar && (
        <button type="button" onClick={onComprar} className="-ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 text-[13px] font-semibold text-primary-700 hover:underline lg:min-h-9">
          <Icon name="plus" size={14} />
          Compró viales
        </button>
      )}
    </section>
  );
}

// ── Lo que ve el paciente ───────────────────────────────────────────────────

const TONO_PACIENTE: Record<TonoViales, string> = {
  normal: "bg-muted text-texto",
  poco: "bg-warning-bg text-warning-text",
  sin: "bg-danger-bg text-danger-text",
};

/** «Tus viales» en «Consultar mi ficha» (§3.6): sólo lo que le queda; sin historial ni quién cargó. */
export function TusViales({ actual }: { actual: VialesActual }) {
  const f = frasesPaciente(actual);
  return (
    <section aria-label="Tus viales" className={`space-y-1 rounded-2xl px-4 py-3.5 ${TONO_PACIENTE[tonoViales(actual)]}`}>
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em]">
        <Icon name="vial" size={15} className="shrink-0" />
        Tus viales
      </p>
      <p className="text-[15px] leading-snug">
        <Negritas texto={f.queda} />
      </p>
      {f.alcance && (
        <p className="text-[15px] leading-snug">
          <Negritas texto={f.alcance} />
        </p>
      )}
    </section>
  );
}

