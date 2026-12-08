import { useState } from "react";
import { Icon } from "../../components/Icon";
import { Boton, Input, Modal } from "../../components/ui";
import {
  admitePresa,
  alternarGuarnicion,
  armadoDeMarcas,
  elegirPuro,
  firmaDeArmado,
  marcasDelArmado,
  mismasPiezas,
  NOMBRE_PIEZA,
  nombrePuro,
  opcionesDePresa,
  pideLaPresa,
  PIEZAS,
  textoDeGuarnicion,
  textoVaCompleta,
  totalDePiezas,
  type MarcasHoja,
} from "../../lib/recetas/armado";
import { fmtMoney } from "../../lib/format";
import { MAX_NOTA_LINEA } from "../../lib/notasRapidas";
import type { Armado, PiezaPollo, Producto, RecetaPlatoPos } from "../../types";
import NotasRapidas from "./NotasRapidas";

/** El espacio que no se parte: «Bs 28,00» queda en un renglón. */
const ESPACIO_DURO = String.fromCharCode(0xa0);

/**
 * La hoja de un plato con receta (CONTRATO-recetas-plato §4.2): la presa del
 * pollo y lo que el cliente quita de la guarnición («sin fideo») o pide «puro»
 * («pura papa»). Se ve y se maneja como la de toppings (`HojaAgregados`).
 *
 * Pensada para marcar rápido: en un alta con presa, tocar la presa agrega el
 * plato y cierra la hoja (dos toques por venta: el plato y la presa). La
 * guarnición sale completa y sólo se marca lo que cambió.
 *
 * Al editar una línea del carrito (CONTRATO-pos-rapido §5.4) se hace todo ahí:
 * la presa, la guarnición y la nota para la cocina con sus atajos. La presa se
 * ofrece siempre que el plato la tenga, también con el ajuste de preguntarla
 * apagado, y es opcional: el local que no la pregunta al vender la marca sólo
 * cuando el cliente pide una, y sin marcar el plato sale «de la que haya»,
 * como cuando entra directo. Tocar una presa sólo la marca (la marcada otra
 * vez la quita) y todo se guarda con «Guardar cambios».
 *
 * Nunca frena una venta: no dice «Agotado» ni apaga nada por el stock de un
 * insumo (puede quedar en negativo).
 */
export default function HojaReceta({
  producto,
  receta,
  elegirPresa,
  puroDoble,
  inicial,
  notasRapidas = [],
  notaInicial = "",
  cantidad = 1,
  onConfirmar,
  onClose,
}: {
  producto: Producto;
  receta: RecetaPlatoPos;
  /**
   * El local pidió que el punto de venta pregunte la presa (Configuración). Sólo
   * pesa en el alta: al editar, la presa se ofrece igual si el plato la tiene.
   */
  elegirPresa: boolean;
  /** «Pura papa» descuenta doble porción: el botón lo dice («Papa × 2»). */
  puroDoble: boolean;
  /** El armado de la línea que se edita (vacío si no tenía); sin esto, un alta. */
  inicial?: Armado;
  /** Al editar: los atajos del negocio para la nota (Configuración › Punto de venta). */
  notasRapidas?: readonly string[];
  /** Al editar: la nota que ya tenía la línea, o lo que el cajero estaba escribiendo en ella. */
  notaInicial?: string;
  /**
   * Al editar: cuántas unidades tiene la línea. Con más de una aparece «¿Cuántos
   * van así?» (pedido de Kevin, 8-dic): se pidieron 4 cuartos y 2 quieren pierna,
   * 1 sin arroz, 1 sin papa; antes lo marcado le caía a los 4 y no había cómo
   * separarlos. Arranca en todas, que es lo que hacía la hoja antes.
   */
  cantidad?: number;
  /**
   * Lo marcado; `undefined` = el plato de siempre. Al editar, también la nota
   * (recortada; vacía = sin nota). En un alta no hay nota: no llega. Con una
   * línea de más de una unidad llega además cuántas llevan lo marcado (1 a N).
   */
  onConfirmar: (armado: Armado | undefined, nota?: string, cuantos?: number) => void;
  onClose: () => void;
}) {
  const editando = inicial !== undefined;
  const conPresa = editando ? admitePresa(receta) : pideLaPresa(receta, { elegirPresa });
  const opciones = conPresa ? opcionesDePresa(receta.presas) : [];
  const [marcas, setMarcas] = useState<MarcasHoja>(() => {
    const m = marcasDelArmado(inicial, receta);
    // Con la presa a la vista, sólo una que calce con el plato. Sin ella (un
    // plato que no es el pollo en 8 de 1 o 2 presas, o cuya receta cambió), la
    // de la línea se conserva tal cual.
    return conPresa && m.piezas && totalDePiezas(m.piezas) !== receta.presas ? { ...m, piezas: null } : m;
  });
  // «Otra combinación» abierta de entrada al editar una que no es ninguna de
  // las de siempre («contra y ala»).
  const [otra, setOtra] = useState(
    () => conPresa && receta.presas === 2 && !!marcas.piezas && !opciones.some((o) => mismasPiezas(o.piezas, marcas.piezas)),
  );
  const [nota, setNota] = useState(notaInicial);
  // Sólo al editar una línea de varias unidades; con una sola no hay nada que repartir.
  const total = editando && cantidad > 1 ? Math.floor(cantidad) : 1;
  const [cuantos, setCuantos] = useState(total);

  const armado = armadoDeMarcas(marcas, receta);
  const cambioGuarnicion = textoDeGuarnicion(armado, receta);
  const fuera = new Set(marcas.fuera);
  const puros = receta.guarnicion.filter((g) => g.puro);
  const armadas = otra ? totalDePiezas(marcas.piezas) : 0;
  /** Una de las presas de la hoja está marcada (en «Otra combinación» no hay ninguna «misma» que tocar). */
  const presaMarcada = !otra && !!marcas.piezas;
  // En el alta la presa es lo que agrega el plato. Al editar es opcional, pero
  // «Otra combinación» a medias («1 de 2») no se guarda: o ninguna, o todas.
  const listo = !conPresa || (otra ? armadas === receta.presas || (editando && armadas === 0) : editando || !!marcas.piezas);
  // En un alta con presa no hay botón: tocar la presa ya agrega. Al editar, con
  // otra combinación o sin presa que elegir, sí.
  const conBoton = editando || !conPresa || otra;
  // «2 de 4» con la misma presa y guarnición que ya tenía la línea no separa
  // nada: el carrito distingue las líneas por el armado, no por la nota, así que
  // guardar le ponía la nota a los 4 con el botón diciendo «para 2 de 4». Mejor
  // no dejarlo y decir qué falta.
  const separaSinCambio =
    total > 1 && cuantos < total && firmaDeArmado(armado) === firmaDeArmado(inicial);
  // El monto nunca se parte en dos renglones («Bs» arriba y «28,00» abajo).
  const precio = fmtMoney(producto.precio).replace(" ", ESPACIO_DURO);

  const confirmar = () => {
    if (!listo || separaSinCambio) return;
    if (editando) {
      if (total > 1) onConfirmar(armado, nota.trim(), cuantos);
      else onConfirmar(armado, nota.trim());
    }
    else onConfirmar(armado);
  };
  const tocarPresa = (piezas: Partial<Record<PiezaPollo, number>>) => {
    if (editando) {
      // La marcada otra vez se quita: la presa va sólo si el cliente pidió una.
      setMarcas((m) => ({ ...m, piezas: presaMarcada && mismasPiezas(m.piezas, piezas) ? null : piezas }));
      setOtra(false);
    } else {
      onConfirmar(armadoDeMarcas({ ...marcas, piezas }, receta));
    }
  };
  const abrirOtra = () => {
    setOtra(true);
    setMarcas((m) => ({ ...m, piezas: null }));
  };
  const cambiarPieza = (k: PiezaPollo, d: number) =>
    setMarcas((m) => {
      const piezas = { ...(m.piezas ?? {}) };
      const n = Math.max(0, (piezas[k] ?? 0) + d);
      if (n > 0) piezas[k] = n;
      else delete piezas[k];
      return { ...m, piezas: totalDePiezas(piezas) > 0 ? piezas : null };
    });

  return (
    <Modal
      abierto
      titulo={producto.nombre}
      subtitulo={`${precio} · ${conPresa && !editando ? "tocá la presa y se agrega" : "marcá lo que cambió"}`}
      onClose={onClose}
      ancho="max-w-lg"
      cerrarAlClicAfuera={false}
      acciones={
        // Como en la hoja de toppings: en el celular, si no entran en una fila,
        // los botones bajan juntos y el total no se aprieta.
        <div className="flex w-full flex-wrap items-center justify-end gap-3">
          <div className="mr-auto">
            <p className="text-[11px] font-bold uppercase tracking-wide text-texto-4">Total</p>
            <p className="whitespace-nowrap text-xl font-extrabold text-texto" data-testid="total-hoja">
              {fmtMoney(producto.precio)}
            </p>
          </div>
          <div className="flex gap-3">
            <Boton variante="ghost" onClick={onClose} className="min-h-12">
              Cancelar
            </Boton>
            {conBoton && (
              <Boton
                icono="check"
                onClick={confirmar}
                disabled={!listo || separaSinCambio}
                className="min-h-12"
              >
                {!editando
                  ? "Agregar al pedido"
                  : total === 1
                    ? "Guardar cambios"
                    : cuantos === total
                      ? `Guardar para los ${total}`
                      : `Guardar para ${cuantos} de ${total}`}
              </Boton>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Sin foco ni teclado: es un stepper, no un campo (con el dedo, lo que
            se abre solo tapa la hoja). El «de N» y el botón de abajo dicen lo
            mismo, para que no quede duda de a cuántos les cae lo marcado. En
            360 px el título y el stepper bajan juntos en vez de cortarse. */}
        {total > 1 && (
          <section
            aria-label="Cuántos van así"
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-muted px-3 py-1.5"
          >
            <h3 className="text-[13px] font-bold text-texto">¿Cuántos van así?</h3>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg border border-borde bg-white">
                <button
                  type="button"
                  onClick={() => setCuantos((c) => Math.max(1, c - 1))}
                  disabled={cuantos <= 1}
                  aria-label="Menos platos"
                  className="flex h-12 w-12 items-center justify-center text-texto-2 hover:bg-muted disabled:opacity-30 disabled:hover:bg-transparent"
                >
                  <Icon name="minus" size={16} />
                </button>
                <span className="min-w-6 text-center text-sm font-bold" aria-label={`Van así: ${cuantos}`}>
                  {cuantos}
                </span>
                <button
                  type="button"
                  onClick={() => setCuantos((c) => Math.min(total, c + 1))}
                  disabled={cuantos >= total}
                  aria-label="Más platos"
                  className="flex h-12 w-12 items-center justify-center text-texto-2 hover:bg-muted disabled:opacity-30 disabled:hover:bg-transparent"
                >
                  <Icon name="plus" size={16} />
                </button>
              </div>
              <span className="whitespace-nowrap text-[13px] font-semibold text-texto-2">de {total}</span>
            </div>
            {separaSinCambio && (
              <p className="w-full text-[12px] text-texto-3" role="status">
                Para separarlos, marcá una presa o una guarnición distinta. Una nota sola va para los {total}.
              </p>
            )}
          </section>
        )}

        {receta.guarnicion.length > 0 && (
          <section aria-label="Guarnición">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3 className="text-[13px] font-bold text-texto">Guarnición</h3>
              <p className="text-[12px] text-texto-3">Sólo si el cliente quita algo</p>
            </div>
            <p
              aria-live="polite"
              data-testid="estado-guarnicion"
              className={`mb-2 rounded-xl px-3 py-2 text-[13px] font-semibold ${
                cambioGuarnicion ? "bg-warning-bg text-warning-text" : "bg-primary-50 text-primary-700"
              }`}
            >
              {cambioGuarnicion ?? textoVaCompleta(receta)}
            </p>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(6rem,1fr))] gap-2">
              {receta.guarnicion.map((g) => {
                const puesta = !fuera.has(g.insumoId);
                return (
                  <button
                    key={g.insumoId}
                    type="button"
                    aria-pressed={puesta}
                    onClick={() => setMarcas((m) => alternarGuarnicion(m, g))}
                    className={`min-h-12 min-w-0 break-words rounded-xl border-2 px-2 py-1.5 text-sm font-semibold transition-colors ${
                      puesta ? "border-primary bg-primary-50 text-texto" : "border-borde bg-white text-texto-4 line-through"
                    }`}
                  >
                    {g.nombre}
                    {puroDoble && marcas.puro === g.insumoId ? " × 2" : ""}
                  </button>
                );
              })}
            </div>
            {/* Los atajos sólo tienen sentido con dos o más que pueden ir puro. */}
            {puros.length > 1 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {puros.map((g) => {
                  const activo = marcas.puro === g.insumoId;
                  return (
                    <button
                      key={g.insumoId}
                      type="button"
                      aria-pressed={activo}
                      onClick={() => setMarcas((m) => elegirPuro(m, g, receta))}
                      className={`min-h-12 min-w-0 flex-1 basis-24 rounded-full border px-3 text-[13px] font-semibold transition-colors ${
                        activo ? "border-primary-boton bg-primary-boton text-white" : "border-borde bg-white text-texto-2 hover:bg-muted"
                      }`}
                    >
                      {nombrePuro(g.nombre)}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {conPresa && (
          <section aria-label="Presa">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3 className="text-[13px] font-bold text-texto">Presa</h3>
              <p className="text-[12px] text-texto-3">
                {!editando
                  ? "Tocá una y se agrega al pedido"
                  : presaMarcada
                    ? "Tocá otra para cambiarla, o la misma para quitarla"
                    : "Sólo si el cliente pidió una"}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {opciones.map((o) => {
                const elegida = !otra && !!marcas.piezas && mismasPiezas(o.piezas, marcas.piezas);
                return (
                  <button
                    key={o.nombre}
                    type="button"
                    aria-pressed={elegida}
                    aria-label={o.detalle ? `${o.nombre} (${o.detalle})` : o.nombre}
                    onClick={() => tocarPresa(o.piezas)}
                    className={`flex min-h-16 min-w-0 flex-col justify-center rounded-xl border-2 px-3 py-2 text-left transition-colors ${
                      elegida ? "border-primary bg-primary-50" : "border-borde bg-white hover:bg-muted"
                    }`}
                  >
                    <span className="text-base font-bold text-texto">{o.nombre}</span>
                    {o.detalle && <span className="text-xs text-texto-2">{o.detalle}</span>}
                  </button>
                );
              })}
            </div>
            {receta.presas === 2 &&
              (otra ? (
                <div className="mt-2 overflow-hidden rounded-xl border border-borde">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-muted px-3 py-2">
                    <span className="text-[13px] font-semibold text-texto">Armá las presas una por una</span>
                    <span
                      aria-live="polite"
                      className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        armadas === receta.presas ? "bg-primary-50 text-primary-700" : "bg-warning-bg text-warning-text"
                      }`}
                    >
                      {armadas} de {receta.presas} presas
                    </span>
                  </div>
                  <ul className="divide-y divide-borde-soft">
                    {PIEZAS.map((k) => {
                      const n = marcas.piezas?.[k] ?? 0;
                      const nombre = NOMBRE_PIEZA[k].una;
                      return (
                        <li key={k} className="flex items-center gap-2 py-1 pl-3 pr-1.5">
                          <span className="min-w-0 flex-1 text-sm font-semibold text-texto">
                            {nombre.charAt(0).toUpperCase() + nombre.slice(1)}
                          </span>
                          <div className="flex items-center gap-1 rounded-lg border border-borde">
                            <button
                              type="button"
                              onClick={() => cambiarPieza(k, -1)}
                              disabled={n === 0}
                              aria-label={`Menos ${nombre}`}
                              className="flex h-12 w-12 items-center justify-center text-texto-2 hover:bg-muted disabled:opacity-30 disabled:hover:bg-transparent"
                            >
                              <Icon name="minus" size={16} />
                            </button>
                            <span className="min-w-6 text-center text-sm font-bold" aria-label={`${nombre}: ${n}`}>
                              {n}
                            </span>
                            <button
                              type="button"
                              onClick={() => cambiarPieza(k, 1)}
                              disabled={armadas >= receta.presas}
                              aria-label={`Más ${nombre}`}
                              className="flex h-12 w-12 items-center justify-center text-texto-2 hover:bg-muted disabled:opacity-30 disabled:hover:bg-transparent"
                            >
                              <Icon name="plus" size={16} />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={abrirOtra}
                  className="mt-2 min-h-12 w-full rounded-xl border border-dashed border-borde bg-white px-3 text-[13px] font-semibold text-texto-2 hover:bg-muted"
                >
                  Otra combinación (ej. contra y ala)
                </button>
              ))}
          </section>
        )}

        {/* La nota de la línea, acá también (CONTRATO-pos-rapido §5.4): quien
            abrió la hoja para la presa o la guarnición termina el pedido de
            una vez («pierna, extra ají»). Es la MISMA nota de la línea. Sin
            foco solo: con el dedo, el teclado taparía la hoja. En un alta no
            va: la hoja tiene que seguir siendo dos toques. */}
        {editando && (
          <section aria-label="Nota para la cocina">
            <h3 className="mb-2 text-[13px] font-bold text-texto">Nota para la cocina</h3>
            <div className="space-y-2">
              <NotasRapidas notas={notasRapidas} nota={nota} onCambiar={setNota} tamano="hoja" />
              <Input
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") confirmar();
                }}
                placeholder="Ej. sin cebolla"
                aria-label="Nota para la cocina"
                maxLength={MAX_NOTA_LINEA}
                className="min-h-12 text-[13px]"
              />
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}
