import { useId, useState } from "react";
import { Icon } from "../../../components/Icon";
import { AvisoOk, Boton, Cargando, Confirmar, ErrorMsg, useAviso } from "../../../components/ui";
import { apiMetas } from "../../../lib/diaADia/api";
import {
  estadoDeMeta,
  fechaCorta,
  preguntaEliminarMeta,
  resumenDeMetas,
  textoEstadoMeta,
  textoFalta,
  textoGuardado,
} from "../../../lib/diaADia/diaADia";
import type { AporteAhorro, ListaMetas, MetaAhorro } from "../../../lib/diaADia/tipos";
import { fmtNum, fmtPlata } from "../../../lib/format";
import { FormAporte } from "./FormAporte";
import { FormMeta } from "./FormMeta";

/**
 * «Metas de ahorro» (CONTRATO-dia-a-dia-tablero-movil-2dic §5.2): arriba el
 * resumen (cuánto hay que guardar por día y si alcanza con lo que viene
 * quedando), después una tarjeta por meta con su avance y lo que dice de ella
 * el backend (por día, cuándo llegarías, vencida, cumplida), y lo que se
 * anotó como guardado, plegado.
 *
 * Es una libreta: nada de acá mueve la caja. Después de cada cambio se vuelve a
 * traer la lista (el orden y lo que hay que guardar por día dependen de todas).
 * Una sola hoja por vez.
 */
export function MetasDeAhorro({
  metas,
  hoy,
  hoyQueda,
}: {
  metas: { datos: ListaMetas | null; error: string; recargar: () => void };
  /** Hoy, el del negocio (lo dice el backend); null hasta la primera respuesta. */
  hoy: string | null;
  /** Lo que quedó hoy en el negocio entero (para «Guardé plata»); null si no se sabe. */
  hoyQueda: number | null;
}) {
  const id = useId();
  const [formulario, setFormulario] = useState<{ meta: MetaAhorro | null } | null>(null);
  const [aportando, setAportando] = useState<MetaAhorro | null>(null);
  const [aEliminar, setAEliminar] = useState<MetaAhorro | null>(null);
  const [aQuitar, setAQuitar] = useState<{ meta: MetaAhorro; aporte: AporteAhorro } | null>(null);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useAviso();
  const datos = metas.datos;
  // Sin saber hoy no se abre ningún formulario: sus fechas se miden contra hoy.
  const dia = datos?.hoy ?? hoy;

  async function eliminar() {
    if (!aEliminar || procesando) return;
    setProcesando(true);
    setError("");
    try {
      await apiMetas.eliminar(aEliminar.id);
      setAviso(`Se eliminó la meta «${aEliminar.nombre}».`);
      metas.recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo eliminar la meta.");
    } finally {
      setAEliminar(null);
      setProcesando(false);
    }
  }

  async function quitar() {
    if (!aQuitar || procesando) return;
    setProcesando(true);
    setError("");
    try {
      await apiMetas.quitarAporte(aQuitar.meta.id, aQuitar.aporte.id);
      setAviso(`Se quitaron ${fmtPlata(aQuitar.aporte.monto)} de «${aQuitar.meta.nombre}».`);
      metas.recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo quitar lo guardado.");
    } finally {
      setAQuitar(null);
      setProcesando(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-titulo`} className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-titulo`} className="text-base font-bold text-texto">
          Metas de ahorro
        </h2>
        <Boton
          icono="plus"
          className="min-h-11"
          disabled={dia == null}
          onClick={() => {
            setError("");
            setFormulario({ meta: null });
          }}
        >
          Nueva meta
        </Boton>
      </div>

      <AvisoOk>{aviso}</AvisoOk>
      <ErrorMsg>{error}</ErrorMsg>

      {metas.error && !datos ? (
        <ErrorMsg onReintentar={metas.recargar}>{metas.error}</ErrorMsg>
      ) : !datos ? (
        <Cargando />
      ) : datos.metas.length === 0 ? (
        <p className="text-[13px] text-texto-3">
          Todavía no tenés metas. Poné para qué querés guardar y el sistema te dice cuánto por día.
        </p>
      ) : (
        <>
          <p className="text-[14px] leading-relaxed text-texto-2">{resumenDeMetas(datos)}</p>
          <ul className="grid gap-3 md:grid-cols-2">
            {datos.metas.map((m) => (
              <TarjetaMeta
                key={m.id}
                meta={m}
                hoy={datos.hoy}
                onAportar={() => {
                  setError("");
                  setAportando(m);
                }}
                onEditar={() => {
                  setError("");
                  setFormulario({ meta: m });
                }}
                onEliminar={() => {
                  setError("");
                  setAEliminar(m);
                }}
                onQuitar={(a) => {
                  setError("");
                  setAQuitar({ meta: m, aporte: a });
                }}
              />
            ))}
          </ul>
        </>
      )}

      {formulario && dia != null && (
        <FormMeta
          meta={formulario.meta}
          hoy={dia}
          onClose={() => setFormulario(null)}
          onGuardada={(m, nueva) => {
            setFormulario(null);
            setAviso(nueva ? `Listo: «${m.nombre}» quedó en tus metas.` : `Listo: «${m.nombre}» quedó actualizada.`);
            metas.recargar();
          }}
        />
      )}

      {aportando && dia != null && (
        <FormAporte
          meta={aportando}
          hoy={dia}
          hoyQueda={hoyQueda}
          onClose={() => setAportando(null)}
          onGuardado={(m, monto) => {
            setAportando(null);
            setAviso(`Anotado: ${fmtPlata(monto)} para «${m.nombre}».`);
            metas.recargar();
          }}
        />
      )}

      <Confirmar
        abierto={aEliminar != null}
        titulo="Eliminar la meta"
        texto={aEliminar ? preguntaEliminarMeta(aEliminar.nombre) : ""}
        etiquetaOk="Eliminar"
        peligroso
        procesando={procesando}
        onCancel={() => setAEliminar(null)}
        onOk={() => void eliminar()}
      />
      <Confirmar
        abierto={aQuitar != null}
        titulo="Quitar lo guardado"
        texto={
          aQuitar
            ? `¿Quitar ${fmtPlata(aQuitar.aporte.monto)} del ${fechaCorta(aQuitar.aporte.fecha, dia ?? aQuitar.aporte.fecha)}? Deja de contar en «${aQuitar.meta.nombre}».`
            : ""
        }
        etiquetaOk="Quitar"
        peligroso
        procesando={procesando}
        onCancel={() => setAQuitar(null)}
        onOk={() => void quitar()}
      />
    </section>
  );
}

/** Una meta: nombre, lo guardado, la barra, lo que falta, en qué anda, la nota, las acciones y lo guardado (plegado). */
function TarjetaMeta({
  meta: m,
  hoy,
  onAportar,
  onEditar,
  onEliminar,
  onQuitar,
}: {
  meta: MetaAhorro;
  hoy: string;
  onAportar: () => void;
  onEditar: () => void;
  onEliminar: () => void;
  onQuitar: (aporte: AporteAhorro) => void;
}) {
  const id = useId();
  const [verAportes, setVerAportes] = useState(false);
  const estado = estadoDeMeta(m);
  const avance = Math.max(0, Math.min(100, m.avancePct));
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-xl border border-borde p-4">
      {/* «Editar» y «Eliminar», de sólo ícono en la línea del nombre: la acción de todos los días es «Guardé plata». */}
      <div className="flex items-start gap-1">
        <h3 className="min-w-0 flex-1 break-words pt-2.5 text-[15px] font-bold text-texto">{m.nombre}</h3>
        <button
          type="button"
          onClick={onEditar}
          aria-label={`Editar la meta ${m.nombre}`}
          title="Editar"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-texto-3 transition-colors hover:bg-muted hover:text-texto"
        >
          <Icon name="edit" size={18} />
        </button>
        <button
          type="button"
          onClick={onEliminar}
          aria-label={`Eliminar la meta ${m.nombre}`}
          title="Eliminar"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-texto-3 transition-colors hover:bg-danger-suave hover:text-danger-text"
        >
          <Icon name="trash" size={18} />
        </button>
      </div>
      <p className="text-sm font-semibold tabular-nums text-texto-2">{textoGuardado(m)}</p>
      <div
        role="progressbar"
        aria-label={`Lo guardado para ${m.nombre}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(avance)}
        aria-valuetext={`${fmtNum(Math.round(avance))} %`}
        className="h-2.5 overflow-hidden rounded-full bg-slate-100"
      >
        <div
          className={`h-full rounded-full ${estado === "VENCIDA" ? "bg-warning" : "bg-primary"}`}
          style={{ width: `${avance}%` }}
        />
      </div>
      {(estado === "CON_FECHA" || estado === "SIN_FECHA") && <p className="text-[13px] font-semibold text-texto">{textoFalta(m)}</p>}
      {estado === "CUMPLIDA" ? (
        <p className="flex items-center gap-1.5 text-[13px] font-bold text-primary-700">
          <Icon name="checkCirculo" size={16} className="shrink-0" />
          {textoEstadoMeta(m, hoy)}
        </p>
      ) : estado === "VENCIDA" ? (
        <p className="rounded-lg border border-warning-borde bg-warning-suave px-3 py-2 text-[13px] font-semibold text-warning-text">
          {textoEstadoMeta(m, hoy)}
        </p>
      ) : (
        <p className="text-[13px] text-texto-2">{textoEstadoMeta(m, hoy)}</p>
      )}
      {m.nota && <p className="break-words text-xs text-texto-3">{m.nota}</p>}

      {/* La acción principal: en el teléfono, de lado a lado; desde 640 px, de su ancho. */}
      <div className="pt-1">
        <Boton variante="soft" icono="coins" className="min-h-11 w-full sm:w-auto" onClick={onAportar}>
          Guardé plata
        </Boton>
      </div>

      {m.aportes.length > 0 && (
        <div className="border-t border-borde-soft pt-1">
          <button
            type="button"
            aria-expanded={verAportes}
            aria-controls={`${id}-aportes`}
            onClick={() => setVerAportes((v) => !v)}
            className="flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-texto-2"
          >
            <Icon name="chevronDown" size={16} className={`shrink-0 transition-transform ${verAportes ? "rotate-180" : ""}`} />
            Lo que guardaste
          </button>
          {verAportes && (
            <ul id={`${id}-aportes`} aria-label={`Lo que guardaste para ${m.nombre}`} className="divide-y divide-borde-soft">
              {m.aportes.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1.5">
                  <span className="whitespace-nowrap text-[13px] text-texto-3">{fechaCorta(a.fecha, hoy)}</span>
                  <span className="whitespace-nowrap text-[13px] font-semibold tabular-nums text-texto">{fmtPlata(a.monto)}</span>
                  {a.nota && <span className="min-w-0 flex-1 break-words text-xs text-texto-3">{a.nota}</span>}
                  <button
                    type="button"
                    onClick={() => onQuitar(a)}
                    aria-label={`Quitar ${fmtPlata(a.monto)} del ${fechaCorta(a.fecha, hoy)}`}
                    className="ml-auto min-h-11 rounded-lg px-2 text-[13px] font-semibold text-danger-text hover:bg-danger-suave"
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}
