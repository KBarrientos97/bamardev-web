import { Icon } from "../../components/Icon";
import {
  admiteCoccion,
  ajustarCocciones,
  alternarGuarnicion,
  elegirPuro,
  mismasPiezas,
  NOMBRE_PIEZA,
  nombrePuro,
  opcionesDePresa,
  PIEZAS,
  textoDeGuarnicion,
  textoVaCompleta,
  totalDePiezas,
} from "../../lib/recetas/armado";
import type { PiezaPollo, RecetaPlatoPos } from "../../types";
import CoccionDePlato from "./CoccionDePlato";
import type { EstadoDePlato, PiezasMarcadas } from "./useEstadoDePlato";

/**
 * El editor de UN plato con receta: la franja «Va completa: …», los botones de
 * guarnición con los atajos de «puro», y la presa con «Otra combinación» y su
 * contador. Es el cuerpo de la hoja de un plato (`HojaReceta`) y, desde el
 * 9-dic, también el «Más» de un plato dentro de la hoja plato por plato
 * (`HojaPorPlato`): los dos tienen que verse y comportarse igual, por eso es
 * uno solo. No lleva la nota ni nada de cantidades. Desde el 10-dic suma la
 * «Cocción» (`CoccionDePlato`) debajo de la presa.
 */

export default function EditorDePlato({
  receta,
  estado,
  conPresa,
  editando,
  puroDoble,
  onTocarPresa,
}: {
  receta: RecetaPlatoPos;
  estado: EstadoDePlato;
  conPresa: boolean;
  /** Al editar la presa es opcional y la marcada otra vez se quita; en un alta, tocarla agrega el plato. */
  editando: boolean;
  /** «Pura papa» descuenta doble porción: el botón lo dice («Papa × 2»). */
  puroDoble: boolean;
  onTocarPresa: (piezas: PiezasMarcadas) => void;
}) {
  const { marcas, setMarcas, otra, setOtra, armadas, presaMarcada, coccionAbierta } = estado;
  // Con la cocción abierta, tocar una presa sólo la marca (como al editar): el
  // cajero todavía tiene que decir cuál va de la otra cocción.
  const soloMarca = editando || coccionAbierta;
  const opciones = conPresa ? opcionesDePresa(receta.presas) : [];
  const cambioGuarnicion = textoDeGuarnicion(estado.armado, receta);
  const fuera = new Set(marcas.fuera);
  const puros = receta.guarnicion.filter((g) => g.puro);

  const abrirOtra = () => {
    setOtra(true);
    // Las cocciones se calculan sobre las presas que van: sin ellas, se vacían.
    setMarcas((m) => ajustarCocciones({ ...m, piezas: null }, receta));
  };
  const cambiarPieza = (k: PiezaPollo, d: number) =>
    setMarcas((m) => {
      const piezas = { ...(m.piezas ?? {}) };
      const n = Math.max(0, (piezas[k] ?? 0) + d);
      if (n > 0) piezas[k] = n;
      else delete piezas[k];
      return ajustarCocciones({ ...m, piezas: totalDePiezas(piezas) > 0 ? piezas : null }, receta);
    });

  return (
    <div className="space-y-5">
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
              {!soloMarca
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
                  onClick={() => onTocarPresa(o.piezas)}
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

      {admiteCoccion(receta) && <CoccionDePlato receta={receta} estado={estado} />}
    </div>
  );
}
