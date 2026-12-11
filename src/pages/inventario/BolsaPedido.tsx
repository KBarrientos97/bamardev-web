import { useEffect, useState } from "react";
import { Buscador } from "../../components/filtros";
import { AvisoOk, Boton, Cargando, ErrorMsg, Input, useAviso } from "../../components/ui";
import { apiRecetas } from "../../lib/recetas/api";
import { bolsasParaEnviar, comoQueda, MAX_BOLSAS, validarBolsas, type FilaBolsa } from "../../lib/recetas/bolsas";
import type { InsumoReceta } from "../../lib/recetas/tipos";
import { contiene } from "../../lib/texto";
import { useApi } from "../../lib/useApi";
import type { BolsaConfigRecetas } from "../../types";
import { SiNo } from "../tickets/piezas";

/**
 * Configuración › Inventario y stock › «Recetas y costo por plato» ›
 * «Bolsa para llevar» (CONTRATO-bolsa-del-pedido, 8-dic).
 *
 * Kevin: «si es solo 1 eco, utilizará su bolsa nomás de eco, la chica; si es 4
 * eco, no va a utilizar 4 bolsas chica», y «todo eso se debe configurar para
 * cada negocio que nos contraten». Por eso la lista de bolsas y cuánto le entra
 * a cada una la arma el dueño; nada viene precargado ni «recordado» de otro
 * negocio: la fila nueva nace vacía y el interruptor viene apagado si el
 * backend no tiene ninguna.
 *
 * A diferencia del resto de la tarjeta, acá NO se guarda al tocar: la lista
 * sólo vale completa (una bolsa sin su número no se puede mandar) y cada cambio
 * a medias sería un 400. Se guarda con su botón. Apagar el interruptor sí
 * guarda en el acto (`bolsas: []`), como cualquier otro interruptor de la tarjeta.
 */
export default function BolsaPedido({
  guardadas,
  ocupado,
  onGuardar,
}: {
  guardadas: BolsaConfigRecetas[];
  ocupado: boolean;
  /** Devuelve `true` si el backend la aceptó (el error ya lo muestra la tarjeta). */
  onGuardar: (bolsas: { insumoId: number; hasta: number }[]) => Promise<boolean>;
}) {
  const [activo, setActivo] = useState(guardadas.length > 0);
  const [filas, setFilas] = useState<FilaBolsa[]>(() => deGuardadas(guardadas));
  const [eligiendo, setEligiendo] = useState<number | null>(null);
  const [error, setError] = useState("");
  // Es el único botón «Guardar» de la tarjeta (lo demás se guarda al tocar y se
  // ve en el acto): sin aviso, el dueño no sabía si la lista había quedado.
  const [listo, setListo] = useAviso();

  // La pantalla sigue a lo guardado, pero por CONTENIDO: la tarjeta cambia de
  // objeto con cada ajuste de al lado (el %, la presa) y, comparando por
  // referencia, eso borraba la fila que el dueño estaba armando.
  const huella = guardadas.map((b) => `${b.insumoId}:${b.hasta}`).join("|");
  useEffect(() => {
    setActivo(guardadas.length > 0);
    setFilas(deGuardadas(guardadas));
    setEligiendo(null);
    setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `huella` ya resume `guardadas`.
  }, [huella]);

  const prender = (v: boolean) => {
    setError("");
    if (v) {
      // Una fila vacía: ni bolsa ni número, el dueño pone los suyos.
      setActivo(true);
      setFilas((f) => (f.length ? f : [vacia()]));
      return;
    }
    setActivo(false);
    setEligiendo(null);
    // Sin nada guardado no hay nada que apagar en el backend.
    if (guardadas.length > 0) void onGuardar([]).then((ok) => !ok && setActivo(true));
    else setFilas([]);
  };

  const cambiarFila = (i: number, cambio: Partial<FilaBolsa>) => {
    setError("");
    setListo("");
    setFilas((f) => f.map((x, j) => (j === i ? { ...x, ...cambio } : x)));
  };

  const guardar = async () => {
    setListo("");
    const mal = validarBolsas(filas);
    if (mal) {
      setError(mal);
      return;
    }
    setError("");
    if (await onGuardar(bolsasParaEnviar(filas))) setListo("Bolsas guardadas.");
  };

  const cuenta = comoQueda(filas);

  return (
    <div role="group" aria-label="Bolsa para llevar">
      <p className="text-sm font-semibold text-texto">Bolsa para llevar</p>
      <SiNo
        activo={activo}
        onCambiar={prender}
        etiqueta="Una sola bolsa por pedido"
        detalle="Los platos para llevar del mismo pedido van juntos. El sistema los cuenta y descuenta una sola bolsa: la más chica en la que entran. Un plato que en su receta usa una bolsa más grande (el medio, el entero) cuenta como lo que le entra a esa bolsa."
      />

      {activo && (
        <div className="mt-1 space-y-2.5">
          {filas.map((f, i) => (
            <div key={i} className="rounded-xl bg-white p-2.5">
              {/* En 360 px la bolsa va arriba y «le entran hasta» abajo: en un solo renglón no entran sin partirse. */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
                <button
                  type="button"
                  onClick={() => setEligiendo(eligiendo === i ? null : i)}
                  aria-expanded={eligiendo === i}
                  aria-label={`Bolsa ${i + 1}: ${f.insumoId === null ? "sin elegir" : f.nombre}`}
                  className="min-h-11 min-w-0 flex-1 basis-44 break-words rounded-xl border border-borde px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  {f.insumoId === null ? <span className="text-texto-4">Elegir la bolsa</span> : <span className="font-semibold text-texto">{f.nombre}</span>}
                </button>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="whitespace-nowrap text-sm text-texto-2">le entran hasta</span>
                  <div className="w-16 shrink-0">
                    <Input
                      inputMode="numeric"
                      value={f.hasta}
                      onChange={(e) => cambiarFila(i, { hasta: e.target.value })}
                      aria-label={`Platos que le entran a la bolsa ${i + 1}`}
                      className="text-right"
                    />
                  </div>
                  <span className="whitespace-nowrap text-sm text-texto-2">platos</span>
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setEligiendo(null);
                      setFilas((x) => x.filter((_, j) => j !== i));
                    }}
                    aria-label={`Quitar la bolsa ${i + 1}`}
                    className="min-h-11 shrink-0 rounded-lg px-2 text-[13px] font-semibold text-danger hover:bg-muted"
                  >
                    Quitar
                  </button>
                </div>
              </div>
              {eligiendo === i && (
                <ElegirBolsa
                  yaElegidas={filas.filter((_, j) => j !== i).flatMap((x) => (x.insumoId === null ? [] : [x.insumoId]))}
                  onElegir={(ins) => {
                    cambiarFila(i, { insumoId: ins.id, nombre: ins.nombre });
                    setEligiendo(null);
                  }}
                />
              )}
            </div>
          ))}

          {filas.length < MAX_BOLSAS && (
            <Boton
              variante="soft"
              icono="plus"
              className="min-h-11"
              onClick={() => {
                setError("");
                setFilas((f) => [...f, vacia()]);
              }}
            >
              Agregar bolsa
            </Boton>
          )}

          {cuenta.length > 0 && (
            <div className="rounded-xl bg-white px-3 py-2.5" aria-label="Cómo queda">
              <p className="text-[13px] font-semibold text-texto-2">Cómo queda</p>
              <ul className="mt-1 space-y-0.5 text-[13px] text-texto-2">
                {cuenta.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </div>
          )}

          <ErrorMsg>{error}</ErrorMsg>
          <AvisoOk>{listo}</AvisoOk>
          <Boton className="min-h-11" onClick={() => void guardar()} disabled={ocupado}>
            Guardar bolsas
          </Boton>
        </div>
      )}
    </div>
  );
}

const vacia = (): FilaBolsa => ({ insumoId: null, nombre: "", hasta: "" });

const deGuardadas = (g: BolsaConfigRecetas[]): FilaBolsa[] =>
  g.map((b) => ({ insumoId: b.insumoId, nombre: b.nombre, hasta: String(b.hasta) }));

/** Los insumos del negocio, con buscador (hay muchos) y sin los que ya están en otra fila. */
function ElegirBolsa({ yaElegidas, onElegir }: { yaElegidas: number[]; onElegir: (i: InsumoReceta) => void }) {
  const insumos = useApi(() => apiRecetas.insumos(), []);
  const [q, setQ] = useState("");
  const todos = (insumos.datos ?? []).filter((i) => !yaElegidas.includes(i.id));
  const visibles = q.trim() ? todos.filter((i) => contiene(i.nombre, q)) : todos;
  return (
    <div className="mt-2.5 space-y-2.5 rounded-xl bg-muted p-3">
      {insumos.error ? (
        <ErrorMsg onReintentar={insumos.recargar}>{insumos.error}</ErrorMsg>
      ) : insumos.cargando && !insumos.datos ? (
        <Cargando />
      ) : (
        <>
          {todos.length > 8 && <Buscador valor={q} onChange={setQ} placeholder="Buscar un insumo" etiqueta="Buscar un insumo" />}
          {visibles.length === 0 ? (
            <p className="text-[13px] text-texto-3">{todos.length === 0 ? "No hay insumos para elegir. Los nuevos se cargan en Insumos." : "Ningún insumo se llama así."}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {visibles.map((i) => (
                <button
                  key={i.id}
                  type="button"
                  onClick={() => onElegir(i)}
                  className="min-h-11 max-w-full break-words rounded-full bg-primary-50 px-4 text-left text-[13px] font-semibold text-primary-700 hover:bg-primary-100"
                >
                  {i.nombre}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
