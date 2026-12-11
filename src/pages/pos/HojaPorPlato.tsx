import { useState } from "react";
import { Icon } from "../../components/Icon";
import { Boton, Input, Modal } from "../../components/ui";
import { fmtMoney } from "../../lib/format";
import { MAX_NOTA_LINEA } from "../../lib/notasRapidas";
import {
  admiteCoccion,
  admitePresa,
  ajustarCocciones,
  armadoDeMarcas,
  mismasPiezas,
  opcionesDePresa,
  textoDelArmado,
  type MarcasHoja,
} from "../../lib/recetas/armado";
import {
  alternarGuarnicionATodos,
  alternarGuarnicionEn,
  fueraEnTodos,
  marcarPresa,
  marcarPresaATodos,
  platoListo,
  platosDeLaLinea,
  presaDeTodos,
  repartir,
  type Grupo,
  type PlatoDeLinea,
} from "../../lib/recetas/porPlato";
import type { Armado, GuarnicionPos, Producto, RecetaPlatoPos } from "../../types";
import EditorDePlato from "./EditorDePlato";
import { useEstadoDePlato, type PiezasMarcadas } from "./useEstadoDePlato";
import NotasRapidas from "./NotasRapidas";

/** El espacio que no se parte: «Bs 28,00» queda en un renglón. */
const ESPACIO_DURO = String.fromCharCode(0xa0);

/**
 * La hoja «plato por plato» (CONTRATO-plato-por-plato §2, pedido de Kevin,
 * 9-dic): al editar una línea de 2 o más platos, un renglón por plato con su
 * presa y su guarnición a la vista. Se marca cada plato con un toque, sin
 * contar, y al guardar el carrito arma una línea por cada combinación distinta
 * (`repartir`). Reemplaza a «¿Cuántos van así?», con el que 4 cuartos
 * «2 pierna, 1 sin arroz, 1 sin papa» pedían abrir la hoja tres veces y llevar
 * la cuenta de cuál línea era cuál: ahí se equivocaba el cajero.
 *
 * - «Todos» (desde 3 platos; con 2 no ahorra nada y suma un renglón) marca lo
 *   mismo en todos de un toque.
 * - La nota es UNA por línea: dos platos con el mismo armado son la misma
 *   línea del carrito y una nota por plato no tendría dónde ir.
 * - Mesa/Llevar no se toca: cada plato conserva lo que era y, si la línea es
 *   mixta, el renglón dice cuál es cuál (sólo lectura).
 * - «Más» abre, en la MISMA hoja (nunca dos hojas apiladas), el editor de un
 *   plato con lo que los botones del renglón no dan: «Otra combinación» de
 *   presas, los atajos de «puro» y la «Cocción» (presas a otro pollo, desde el
 *   10-dic; el renglón dice el resultado, «Pollo Brasa: contra»).
 *
 * Nunca frena una venta ni mira el stock.
 */
export default function HojaPorPlato({
  producto,
  receta,
  puroDoble,
  inicial,
  cantidad,
  enMesa,
  notasRapidas = [],
  notaInicial = "",
  onConfirmar,
  onClose,
}: {
  producto: Producto;
  receta: RecetaPlatoPos;
  puroDoble: boolean;
  inicial?: Armado;
  cantidad: number;
  enMesa: number;
  notasRapidas?: readonly string[];
  notaInicial?: string;
  onConfirmar: (grupos: Grupo[], nota: string) => void;
  onClose: () => void;
}) {
  const conPresa = admitePresa(receta);
  const conGuarnicion = receta.guarnicion.length > 0;
  const [platos, setPlatos] = useState<PlatoDeLinea[]>(() => platosDeLaLinea(inicial, receta, cantidad, enMesa));
  const [nota, setNota] = useState(notaInicial);
  /** El plato cuyo detalle («Más») está abierto, o null: la lista de platos. */
  const [detalle, setDetalle] = useState<number | null>(null);
  const ed = useEstadoDePlato(receta, conPresa, platos[0].marcas);

  const n = platos.length;
  // Una línea toda mesa o toda llevar no lleva etiqueta: sería ruido.
  const mixta = platos.some((p) => p.mesa) && platos.some((p) => !p.mesa);
  const puros = receta.guarnicion.filter((g) => g.puro);
  // El medio no elige presa pero sí cocción: su «Más» lleva a la sección «Cocción».
  const conMas = (conPresa && receta.presas === 2) || puros.length > 1 || admiteCoccion(receta);
  const listos = platos.every((p) => platoListo(p.marcas, receta));
  const precio = fmtMoney(producto.precio).replace(" ", ESPACIO_DURO);

  const guardar = () => {
    if (!listos) return;
    onConfirmar(repartir(platos, receta), nota.trim());
  };

  if (detalle !== null) {
    const i = detalle;
    // «Otra combinación» a medias («1 de 2») no se pasa al plato: o ninguna, o todas.
    const detalleListo = !conPresa || !ed.otra || ed.armadas === receta.presas || ed.armadas === 0;
    return (
      <Modal
        abierto
        titulo={`${producto.nombre} · Plato ${i + 1}`}
        onClose={onClose}
        ancho="max-w-3xl"
        cerrarAlClicAfuera={false}
        acciones={
          <div className="flex w-full justify-end gap-3">
            <Boton variante="ghost" onClick={() => setDetalle(null)} className="min-h-12">
              Volver
            </Boton>
            <Boton
              icono="check"
              disabled={!detalleListo}
              className="min-h-12"
              onClick={() => {
                setPlatos((ps) => ps.map((p, j) => (j === i ? { ...p, marcas: ed.marcas } : p)));
                setDetalle(null);
              }}
            >
              Listo
            </Boton>
          </div>
        }
      >
        <EditorDePlato
          receta={receta}
          estado={ed}
          conPresa={conPresa}
          editando
          puroDoble={puroDoble}
          onTocarPresa={(piezas: PiezasMarcadas) => {
            // Como en la hoja de un plato: la marcada otra vez se quita.
            ed.setMarcas((m) =>
              ajustarCocciones({ ...m, piezas: ed.presaMarcada && mismasPiezas(m.piezas, piezas) ? null : piezas }, receta),
            );
            ed.setOtra(false);
          }}
        />
      </Modal>
    );
  }

  const ayuda = !conPresa
    ? "Tocá en cada plato lo que NO lleva de la guarnición."
    : !conGuarnicion
      ? "Tocá la presa de cada plato."
      : "Tocá la presa de cada plato y, de la guarnición, lo que NO lleva.";

  return (
    <Modal
      abierto
      titulo={producto.nombre}
      subtitulo={`${precio} c/u · marcá cada plato`}
      onClose={onClose}
      ancho="max-w-3xl"
      cerrarAlClicAfuera={false}
      acciones={
        <div className="flex w-full flex-wrap items-center justify-end gap-3">
          <div className="mr-auto">
            <p className="text-[11px] font-bold uppercase tracking-wide text-texto-4">Total</p>
            <p className="whitespace-nowrap text-xl font-extrabold text-texto" data-testid="total-hoja">
              {fmtMoney(producto.precio * n)}
            </p>
          </div>
          <div className="flex gap-3">
            <Boton variante="ghost" onClick={onClose} className="min-h-12">
              Cancelar
            </Boton>
            <Boton icono="check" onClick={guardar} disabled={!listos} className="min-h-12">
              {`Guardar los ${n} platos`}
            </Boton>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-[13px] text-texto-3">{ayuda}</p>

        <div className="space-y-2">
          {/* Los títulos de columna, una sola vez, en pantalla grande. En el
              teléfono los títulos chicos van dentro del primer bloque. */}
          <div className={`hidden gap-3 px-2.5 text-[11px] font-bold uppercase tracking-wide text-texto-4 sm:grid ${plantilla(conPresa, conGuarnicion)}`}>
            <span aria-hidden="true" />
            {conPresa && <span>Presa</span>}
            {conGuarnicion && <span>Guarnición</span>}
          </div>

          {n >= 3 && (
            <FilaPlato
              rotulo="Todos"
              receta={receta}
              puroDoble={false}
              primero
              suave
              presaMarcada={(piezas) => mismasPiezas(presaDeTodos(platos), piezas) && presaDeTodos(platos) !== null}
              alPresa={(piezas) => setPlatos((ps) => marcarPresaATodos(ps, piezas, receta))}
              puesta={(g) => !fueraEnTodos(platos, g)}
              alGuarnicion={(g) => setPlatos((ps) => alternarGuarnicionATodos(ps, g))}
            />
          )}
          {platos.map((p, i) => (
            <FilaPlato
              key={i}
              rotulo={`Plato ${i + 1}`}
              etiqueta={mixta ? (p.mesa ? "Mesa" : "Llevar") : undefined}
              receta={receta}
              puroDoble={puroDoble}
              primero={n < 3 && i === 0}
              marcas={p.marcas}
              texto={textoDelArmado(armadoDeMarcas(p.marcas, receta), receta)}
              presaMarcada={(piezas) => !!p.marcas.piezas && mismasPiezas(p.marcas.piezas, piezas)}
              alPresa={(piezas) => setPlatos((ps) => marcarPresa(ps, i, piezas, receta))}
              puesta={(g) => !p.marcas.fuera.includes(g.insumoId)}
              alGuarnicion={(g) => setPlatos((ps) => alternarGuarnicionEn(ps, i, g))}
              alMas={
                conMas
                  ? () => {
                      ed.cargar(p.marcas);
                      setDetalle(i);
                    }
                  : undefined
              }
            />
          ))}
        </div>

        {/* La nota de la línea (la misma de siempre), una para todos los platos.
            Sin foco solo: con el dedo, el teclado taparía los renglones. */}
        <section aria-label="Nota para la cocina">
          <h3 className="mb-2 text-[13px] font-bold text-texto">Nota para la cocina</h3>
          <div className="space-y-2">
            <NotasRapidas notas={notasRapidas} nota={nota} onCambiar={setNota} tamano="hoja" />
            <Input
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") guardar();
              }}
              placeholder="Ej. sin cebolla"
              aria-label="Nota para la cocina"
              maxLength={MAX_NOTA_LINEA}
              className="min-h-12 text-[13px]"
            />
          </div>
        </section>
      </div>
    </Modal>
  );
}

/** Las columnas de pantalla grande: nombre | presa | guarnición | «Más» (sin las que el plato no tiene). */
function plantilla(conPresa: boolean, conGuarnicion: boolean): string {
  return conPresa && conGuarnicion
    ? "sm:grid-cols-[7.5rem_minmax(15rem,1fr)_minmax(0,1.6fr)_2.75rem]"
    : "sm:grid-cols-[7.5rem_minmax(0,1fr)_2.75rem]";
}

/**
 * Un renglón: un plato, o «Todos». Pantalla grande (`sm:`): una fila con sus
 * columnas. Teléfono: un bloque (arriba el nombre, la etiqueta y «Más»; debajo
 * las presas y debajo la guarnición). Cada botón dice de qué plato es.
 */
function FilaPlato({
  rotulo,
  etiqueta,
  receta,
  puroDoble,
  primero,
  suave,
  marcas,
  texto,
  presaMarcada,
  alPresa,
  puesta,
  alGuarnicion,
  alMas,
}: {
  rotulo: string;
  /** «Mesa» o «Llevar», sólo en una línea mixta. */
  etiqueta?: string;
  receta: RecetaPlatoPos;
  puroDoble: boolean;
  /** Lleva los títulos chicos «PRESA» / «GUARNICIÓN» del teléfono. */
  primero?: boolean;
  /** El renglón «Todos»: fondo gris suave. */
  suave?: boolean;
  marcas?: MarcasHoja;
  texto?: string | null;
  presaMarcada: (piezas: PiezasMarcadas) => boolean;
  alPresa: (piezas: PiezasMarcadas) => void;
  puesta: (g: GuarnicionPos) => boolean;
  alGuarnicion: (g: GuarnicionPos) => void;
  alMas?: () => void;
}) {
  const conPresa = admitePresa(receta);
  const conGuarnicion = receta.guarnicion.length > 0;
  const ambas = conPresa && conGuarnicion;
  const opciones = conPresa ? opcionesDePresa(receta.presas) : [];
  const colUnica = "sm:col-start-2";
  const colMas = ambas ? "sm:col-start-4" : "sm:col-start-3";
  return (
    <div
      role="group"
      aria-label={rotulo}
      className={`grid gap-2 rounded-xl border border-borde-soft p-2.5 sm:items-center sm:gap-x-3 sm:gap-y-1 ${plantilla(conPresa, conGuarnicion)} ${
        suave ? "bg-muted" : "bg-white"
      }`}
    >
      <div className="flex items-center justify-between gap-2 sm:contents">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:col-start-1 sm:row-start-1">
          <span className="text-sm font-bold text-texto">{rotulo}</span>
          {etiqueta && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-texto-2">{etiqueta}</span>
          )}
        </div>
        {alMas && (
          <button
            type="button"
            onClick={alMas}
            aria-label={`Más opciones del ${rotulo.charAt(0).toLowerCase()}${rotulo.slice(1)}`}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-borde bg-white text-texto-2 hover:bg-muted sm:row-start-1 ${colMas}`}
          >
            <Icon name="more" size={18} />
          </button>
        )}
      </div>

      {conPresa && (
        <div className={`min-w-0 sm:row-start-1 ${colUnica}`}>
          {primero && <p className="mb-1 text-[11px] font-bold tracking-wide text-texto-4 sm:hidden">PRESA</p>}
          <div className={`grid gap-1.5 ${receta.presas === 1 ? "grid-cols-2 min-[360px]:grid-cols-4" : "grid-cols-2"}`}>
            {opciones.map((o) => {
              const marcada = presaMarcada(o.piezas);
              return (
                <button
                  key={o.nombre}
                  type="button"
                  aria-pressed={marcada}
                  aria-label={`${rotulo}: ${o.detalle ? `${o.nombre} (${o.detalle})` : o.nombre}`}
                  onClick={() => alPresa(o.piezas)}
                  className={`min-h-11 min-w-0 whitespace-nowrap rounded-xl border-2 px-1 text-sm font-semibold text-texto transition-colors ${
                    marcada ? "border-primary bg-primary-50" : "border-borde bg-white hover:bg-muted"
                  }`}
                >
                  {o.nombre}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {conGuarnicion && (
        <div className={`min-w-0 sm:row-start-1 ${conPresa ? "sm:col-start-3" : colUnica}`}>
          {primero && <p className="mb-1 text-[11px] font-bold tracking-wide text-texto-4 sm:hidden">GUARNICIÓN</p>}
          <div className="flex flex-wrap gap-1.5">
            {receta.guarnicion.map((g) => {
              const puestaYa = puesta(g);
              return (
                <button
                  key={g.insumoId}
                  type="button"
                  aria-pressed={puestaYa}
                  aria-label={`${rotulo}: ${g.nombre}`}
                  onClick={() => alGuarnicion(g)}
                  className={`min-h-11 grow whitespace-nowrap rounded-xl border-2 px-3 text-sm font-semibold transition-colors ${
                    puestaYa ? "border-primary bg-primary-50 text-texto" : "border-borde bg-white text-texto-4 line-through"
                  }`}
                >
                  {g.nombre}
                  {puroDoble && marcas?.puro === g.insumoId ? " × 2" : ""}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {texto && (
        <p
          className={`text-[12px] font-semibold text-warning-text sm:row-start-2 ${conPresa && conGuarnicion ? "sm:col-span-2" : ""} ${colUnica}`}
        >
          {texto}
        </p>
      )}
    </div>
  );
}
