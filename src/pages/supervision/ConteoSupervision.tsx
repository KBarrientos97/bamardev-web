import { useState } from "react";
import { AvisoOk, Boton, ErrorMsg, Modal, useAviso } from "../../components/ui";
import { api } from "../../lib/api";
import { leerCantidad, lineasCambiadas, nombreConteo } from "../../lib/conteo";
import { fmtNum } from "../../lib/format";
import type { EstadoConteoSucursal, ItemConteoSucursal } from "../../types";
import { BotonB, Tarjeta } from "../billar/ui";
import { cuando } from "./Supervision.datos";

/** Lo más que acepta el servidor en una línea (`MAX_CANTIDAD_CONTEO`). */
const MAXIMO = 100_000;

/**
 * «Vasos en Las Brisas» (17-nov): cuántos quedan de cada categoría contada en
 * el local que mira el dueño, y los botones para reponer y corregir.
 *
 * Son dos gestos distintos, por eso son dos botones:
 *  - Reponer SUMA al saldo: el dueño llega con una caja de vasos y dice cuántos
 *    trae, no tiene que saber cuántos quedaban en ese instante.
 *  - Corregir (26-dic) FIJA el saldo: el número está mal (repuso de más, se
 *    rompieron vasos) y el dueño escribe cuántos hay. Hasta ese día sólo se
 *    podía bajar cerrando la caja y volviéndola a abrir. Se pide el total y no
 *    «cuántos sacar» porque el que corrige tiene los vasos en la mano, no la
 *    resta hecha.
 *
 * Un negativo se pinta en rojo: se vendió más de lo que se había contado.
 */
export default function ConteoSupervision({
  conteo,
  sucursal,
  ahora,
  onCambio,
}: {
  conteo: EstadoConteoSucursal;
  /** El nombre del local que se mira. */
  sucursal: string;
  /** La hora del servidor (para el «lun 09:00» del conteo). */
  ahora: number;
  /** Después de reponer o corregir: que la Supervisión vuelva a pedir lo suyo. */
  onCambio: () => void;
}) {
  const nombre = nombreConteo(conteo.nombre);
  const [reponiendo, setReponiendo] = useState(false);
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [aviso, setAviso] = useAviso(8000);

  return (
    <Tarjeta
      icono="box"
      titulo={`${nombre} en ${sucursal}`}
      extra={
        <span className="flex gap-2">
          <BotonB icono="edit" className="max-sm:flex-1" onClick={() => setCorrigiendo(true)}>
            Corregir
          </BotonB>
          <BotonB icono="plus" className="max-sm:flex-1" onClick={() => setReponiendo(true)}>
            Reponer
          </BotonB>
        </span>
      }
      extraAbajo
      cuerpo="p-0"
    >
      {aviso && (
        <div className="px-4 pt-3 sm:px-5">
          <AvisoOk>{aviso}</AvisoOk>
        </div>
      )}
      <ul className="divide-y divide-borde-soft">
        {conteo.items.map((i) => (
          <li key={i.categoriaId} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-texto">{i.nombre}</p>
              <p className="text-[12px] text-texto-3">{detalle(i, ahora)}</p>
            </div>
            <div className="shrink-0 text-right">
              {i.quedan == null ? (
                <p className="text-sm font-semibold text-texto-3">Sin contar</p>
              ) : (
                <>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-texto-4">Quedan</p>
                  <p className={`text-xl font-extrabold leading-tight tabular-nums ${i.quedan < 0 ? "text-danger-text" : "text-texto"}`}>
                    {fmtNum(i.quedan)}
                  </p>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>

      {reponiendo && (
        <ReponerConteo
          conteo={conteo}
          sucursal={sucursal}
          onClose={() => setReponiendo(false)}
          onListo={(total) => {
            setReponiendo(false);
            setAviso(`Listo: se repusieron ${fmtNum(total)} ${nombre.toLocaleLowerCase("es")}.`);
            onCambio();
          }}
        />
      )}
      {corrigiendo && (
        <CorregirConteo
          conteo={conteo}
          sucursal={sucursal}
          onClose={() => setCorrigiendo(false)}
          onListo={(cambios) => {
            setCorrigiendo(false);
            setAviso(`Listo: ${cambios}.`);
            onCambio();
          }}
        />
      )}
    </Tarjeta>
  );
}

/** «Contados 100 · lun 09:00 · vendidos 80 · repuestos 0», o por qué no hay conteo. */
function detalle(i: ItemConteoSucursal, ahora: number): string {
  if (i.contado == null || i.contadoEn == null) return "Todavía no se contó en este local";
  return `Contados ${fmtNum(i.contado)} · ${cuando(i.contadoEn, ahora)} · vendidos ${fmtNum(i.vendido)} · repuestos ${fmtNum(i.repuesto)}`;
}

function ReponerConteo({
  conteo,
  sucursal,
  onClose,
  onListo,
}: {
  conteo: EstadoConteoSucursal;
  sucursal: string;
  onClose: () => void;
  /** Con cuántas unidades se repuso en total. */
  onListo: (total: number) => void;
}) {
  const nombre = nombreConteo(conteo.nombre);
  const [agregar, setAgregar] = useState<Record<number, number>>({});
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");

  const lineas = conteo.items
    .map((i) => ({ categoriaId: i.categoriaId, cantidad: agregar[i.categoriaId] ?? 0 }))
    .filter((l) => l.cantidad > 0);
  const total = lineas.reduce((acc, l) => acc + l.cantidad, 0);

  const fijar = (id: number, valor: number) =>
    setAgregar((a) => ({ ...a, [id]: Math.min(MAXIMO, Math.max(0, Math.floor(valor) || 0)) }));

  async function guardar() {
    if (lineas.length === 0 || procesando) return;
    setProcesando(true);
    setError("");
    try {
      await api.reponerConteo({ sucursalId: conteo.sucursalId, lineas });
      onListo(total);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudo guardar. Probá de nuevo.");
    } finally {
      setProcesando(false);
    }
  }

  return (
    <Modal
      abierto
      titulo={`Reponer ${nombre.toLocaleLowerCase("es")}`}
      subtitulo={sucursal}
      onClose={onClose}
      acciones={
        <>
          <Boton variante="ghost" onClick={onClose} disabled={procesando}>
            Cancelar
          </Boton>
          <Boton onClick={() => void guardar()} disabled={procesando || lineas.length === 0}>
            {procesando ? "Guardando…" : total > 0 ? `Reponer ${fmtNum(total)}` : "Reponer"}
          </Boton>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-balance text-[13px] text-texto-3">
          Escribí cuántos agregás: se suman a lo que queda, no lo reemplazan.
        </p>
        <ErrorMsg>{error}</ErrorMsg>
        <ul className="divide-y divide-borde-soft">
          {conteo.items.map((i) => {
            const n = agregar[i.categoriaId] ?? 0;
            return (
              <li key={i.categoriaId} className="py-2.5">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-texto-2">{i.nombre}</span>
                    <span className="block text-[12px] text-texto-3">
                      {i.quedan == null ? "sin contar todavía" : `quedan ${fmtNum(i.quedan)}`}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => fijar(i.categoriaId, n - 1)}
                    disabled={n === 0}
                    aria-label={`Quitar uno de ${i.nombre}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-borde text-texto-2 disabled:opacity-40"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={n === 0 ? "" : n}
                    onChange={(e) => fijar(i.categoriaId, Number(e.target.value))}
                    placeholder="0"
                    aria-label={`Agregar de ${i.nombre}`}
                    className="w-16 rounded-lg border border-borde px-2 py-1 text-center text-[13px] outline-none focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => fijar(i.categoriaId, n + 1)}
                    aria-label={`Agregar uno de ${i.nombre}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-borde text-texto-2"
                  >
                    +
                  </button>
                </div>
                {/* Sin contar, lo repuesto es el primer conteo: el total arranca en lo que se agrega. */}
                {n > 0 && (
                  <p className="mt-1 text-right text-[12px] font-semibold text-primary-700">
                    → quedan {fmtNum((i.quedan ?? 0) + n)}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </Modal>
  );
}

/**
 * «Corregir vasos»: cuántos hay AHORA de cada tamaño. Se manda sólo lo que se
 * tocó (`lineasCambiadas`, la regla de la apertura): mandar todo pisaría lo que
 * la caja vendió de los otros tamaños con el número que bajó la pantalla.
 *
 * Se puede dejar en 0. Un número que ya es el que está no cambia nada y no se
 * manda; por eso «Guardar» está apagado hasta que algo cambie de verdad.
 */
function CorregirConteo({
  conteo,
  sucursal,
  onClose,
  onListo,
}: {
  conteo: EstadoConteoSucursal;
  sucursal: string;
  onClose: () => void;
  /** Con lo que cambió, para decirlo: «L 19 → 15». */
  onListo: (cambios: string) => void;
}) {
  const nombre = nombreConteo(conteo.nombre).toLocaleLowerCase("es");
  const [escrito, setEscrito] = useState<Record<number, string>>({});
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");

  const lineas = lineasCambiadas(
    conteo.items.map((i) => ({
      categoriaId: i.categoriaId,
      quedaban: i.quedan,
      cantidad: leerCantidad(escrito[i.categoriaId]),
    })),
  );

  const fijar = (id: number, valor: number) =>
    setEscrito((e) => ({ ...e, [id]: String(Math.min(MAXIMO, Math.max(0, Math.floor(valor) || 0))) }));

  async function guardar() {
    if (lineas.length === 0 || procesando) return;
    // Se arma antes de mandar: al volver, la Supervisión ya trae el número nuevo.
    const cambios = lineas
      .map((l) => {
        const i = conteo.items.find((x) => x.categoriaId === l.categoriaId)!;
        return i.quedan == null
          ? `${i.nombre} queda en ${fmtNum(l.cantidad)}`
          : `${i.nombre} pasó de ${fmtNum(i.quedan)} a ${fmtNum(l.cantidad)}`;
      })
      .join(", ");
    setProcesando(true);
    setError("");
    try {
      await api.corregirConteo({ sucursalId: conteo.sucursalId, lineas });
      onListo(cambios);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudo guardar. Probá de nuevo.");
    } finally {
      setProcesando(false);
    }
  }

  return (
    <Modal
      abierto
      titulo={`Corregir ${nombre}`}
      subtitulo={sucursal}
      onClose={onClose}
      acciones={
        <>
          <Boton variante="ghost" onClick={onClose} disabled={procesando}>
            Cancelar
          </Boton>
          <Boton onClick={() => void guardar()} disabled={procesando || lineas.length === 0}>
            {procesando ? "Guardando…" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-balance text-[13px] text-texto-3">
          Contá y escribí cuántos hay ahora: reemplaza el número que está. Lo que no toques sigue igual.
        </p>
        <ErrorMsg>{error}</ErrorMsg>
        <ul className="divide-y divide-borde-soft">
          {conteo.items.map((i) => {
            const texto = escrito[i.categoriaId] ?? "";
            const actual = leerCantidad(texto);
            // Sin escribir, + y − parten de lo que dice el sistema (un negativo, de 0).
            const base = Math.max(0, Math.floor(actual ?? i.quedan ?? 0));
            const diferencia = actual == null || i.quedan == null ? 0 : actual - i.quedan;
            return (
              <li key={i.categoriaId} className="py-2.5">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-texto-2">{i.nombre}</span>
                    <span className="block text-[12px] text-texto-3">
                      {i.quedan == null ? "sin contar todavía" : `el sistema dice ${fmtNum(i.quedan)}`}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => fijar(i.categoriaId, base - 1)}
                    disabled={base === 0}
                    aria-label={`Quitar uno de ${i.nombre}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-borde text-texto-2 disabled:opacity-40"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={texto}
                    onChange={(e) =>
                      // Vacío es «no lo toco», no 0: se puede borrar lo escrito y arrepentirse.
                      e.target.value === ""
                        ? setEscrito((v) => ({ ...v, [i.categoriaId]: "" }))
                        : fijar(i.categoriaId, Number(e.target.value))
                    }
                    placeholder={String(Math.max(0, i.quedan ?? 0))}
                    aria-label={`Cuántos hay de ${i.nombre}`}
                    className="w-16 rounded-lg border border-borde px-2 py-1 text-center text-[13px] outline-none placeholder:text-texto-4 focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => fijar(i.categoriaId, base + 1)}
                    aria-label={`Agregar uno de ${i.nombre}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-borde text-texto-2"
                  >
                    +
                  </button>
                </div>
                {diferencia !== 0 && (
                  <p className="mt-1 text-right text-[12px] font-semibold text-primary-700">
                    → {fmtNum(Math.abs(diferencia))} {diferencia < 0 ? "menos" : "más"}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </Modal>
  );
}
