import { Icon } from "../../components/Icon";
import {
  cambiarCoccion,
  NOMBRE_PIEZA,
  PIEZAS,
  piezasDeCoccion,
  textoDeCocciones,
  totalDePiezas,
} from "../../lib/recetas/armado";
import type { RecetaPlatoPos } from "../../types";
import type { EstadoDePlato } from "./useEstadoDePlato";

/**
 * La sección «Cocción» de la hoja de un plato (CONTRATO-coccion-presas §5.3,
 * pedido de Kevin, 10-dic): «1 pierna broaster y la contra brasa». Va debajo de
 * «Presa» (o sola, en un medio) y con el mismo estilo que «Guarnición».
 *
 * Todo sale con la cocción del plato; acá el cajero pasa presas a otra, de a
 * una por pieza. Cerrada de entrada (un botón punteado, como «Otra combinación»)
 * para que la hoja siga siendo dos toques cuando nadie pide nada raro, y abierta
 * si el armado ya traía cocciones.
 *
 * Con 1 o 2 presas hay que saber cuáles van antes de elegir cuál cambia de
 * cocción; en un medio o un entero las presas son las de siempre y se elige de
 * una (`piezasDeCoccion`).
 */
export default function CoccionDePlato({ receta, estado }: { receta: RecetaPlatoPos; estado: EstadoDePlato }) {
  const { marcas, setMarcas, armado, coccionAbierta, setCoccionAbierta } = estado;
  const propia = receta.coccion;
  const otras = receta.otrasCocciones ?? [];
  if (!propia || otras.length === 0) return null;

  const base = piezasDeCoccion(marcas.piezas, receta);
  const cambio = textoDeCocciones(armado, receta);
  // Cuántas presas quedan con la cocción del plato: «Lo demás, …» sólo si queda alguna.
  const enCocciones = marcas.cocciones.reduce((s, c) => s + totalDePiezas(c.piezas), 0);
  const quedan = base ? totalDePiezas(base) - enCocciones : 0;
  const nombreOtra = otras.length === 1 ? otras[0].nombre : "otra cocción";

  return (
    <section aria-label="Cocción">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-[13px] font-bold text-texto">Cocción</h3>
        <p className="text-[12px] text-texto-3">Sólo si el cliente pide otra</p>
      </div>

      {!coccionAbierta ? (
        <button
          type="button"
          onClick={() => setCoccionAbierta(true)}
          className="min-h-12 w-full min-w-0 break-words rounded-xl border border-dashed border-borde bg-white px-3 py-1.5 text-[13px] font-semibold text-texto-2 hover:bg-muted"
        >
          {otras.length === 1 ? `Combinar con ${otras[0].nombre} (ej. la contra)` : "Combinar con otra cocción"}
        </button>
      ) : !base ? (
        // Un cuarto sin presa elegida: no hay de qué presas elegir. Gris, sin franja:
        // todavía no hay nada que haya cambiado ni que vaya como siempre.
        <p data-testid="estado-coccion" className="rounded-xl bg-muted px-3 py-2 text-[13px] font-semibold text-texto-3">
          Elegí la presa y después cuál va de {nombreOtra}.
        </p>
      ) : (
        <div className="space-y-3">
          <p
            aria-live="polite"
            data-testid="estado-coccion"
            className={`rounded-xl px-3 py-2 text-[13px] font-semibold ${
              cambio ? "bg-warning-bg text-warning-text" : "bg-primary-50 text-primary-700"
            }`}
          >
            {cambio
              ? `${cambio.charAt(0).toUpperCase()}${cambio.slice(1)}.${quedan > 0 ? ` Lo demás, ${propia.nombre}.` : ""}`
              : `Va todo ${propia.nombre}.`}
          </p>
          {otras.map((o) => {
            const lleva = marcas.cocciones.find((c) => c.insumoId === o.insumoId)?.piezas ?? {};
            return (
              <div key={o.insumoId}>
                <p className="mb-1 text-[12px] font-semibold text-texto-3">¿Cuáles van de {o.nombre}?</p>
                <ul className="divide-y divide-borde-soft overflow-hidden rounded-xl border border-borde">
                  {PIEZAS.filter((k) => (base[k] ?? 0) > 0).map((k) => {
                    const nombre = NOMBRE_PIEZA[k].una;
                    const n = lleva[k] ?? 0;
                    // Lo que queda de esa pieza: lo del plato menos lo que ya llevan TODAS las cocciones.
                    const libres = (base[k] ?? 0) - marcas.cocciones.reduce((s, c) => s + (c.piezas[k] ?? 0), 0);
                    return (
                      <li key={k} className="flex items-center gap-2 py-1 pl-3 pr-1.5">
                        <span className="min-w-0 flex-1 text-sm font-semibold text-texto">
                          {nombre.charAt(0).toUpperCase() + nombre.slice(1)}
                          <span className="ml-1.5 text-xs font-normal text-texto-3">de {base[k]}</span>
                        </span>
                        <div className="flex items-center gap-1 rounded-lg border border-borde">
                          <button
                            type="button"
                            onClick={() => setMarcas((m) => cambiarCoccion(m, receta, o.insumoId, k, -1))}
                            disabled={n === 0}
                            aria-label={`Menos ${nombre} de ${o.nombre}`}
                            className="flex h-12 w-12 items-center justify-center text-texto-2 hover:bg-muted disabled:opacity-30 disabled:hover:bg-transparent"
                          >
                            <Icon name="minus" size={16} />
                          </button>
                          <span className="min-w-6 text-center text-sm font-bold" aria-label={`${nombre} de ${o.nombre}: ${n}`}>
                            {n}
                          </span>
                          <button
                            type="button"
                            onClick={() => setMarcas((m) => cambiarCoccion(m, receta, o.insumoId, k, 1))}
                            disabled={libres <= 0}
                            aria-label={`Más ${nombre} de ${o.nombre}`}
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
            );
          })}
        </div>
      )}
    </section>
  );
}
