import { useState } from "react";
import { Boton, Input, Modal } from "../../components/ui";
import {
  admitePresa,
  ajustarCocciones,
  armadoDeMarcas,
  marcasDelArmado,
  mismasPiezas,
  totalDePiezas,
  type MarcasHoja,
} from "../../lib/recetas/armado";
import type { Grupo } from "../../lib/recetas/porPlato";
import { fmtMoney } from "../../lib/format";
import { MAX_NOTA_LINEA } from "../../lib/notasRapidas";
import type { Armado, Producto, RecetaPlatoPos } from "../../types";
import EditorDePlato from "./EditorDePlato";
import { useEstadoDePlato, type PiezasMarcadas } from "./useEstadoDePlato";
import HojaPorPlato from "./HojaPorPlato";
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
 * guarnición sale completa y sólo se marca lo que cambió. En un alta de un plato
 * sin presa (con «Al tocar un plato» en «presa y guarnición») la hoja trae su
 * botón «Agregar al pedido».
 *
 * Al editar una línea del carrito (CONTRATO-pos-rapido §5.4) se hace todo ahí:
 * la presa, la guarnición y la nota para la cocina con sus atajos. La presa se
 * ofrece siempre que el plato la tenga, también con «Al tocar un plato» en
 * «entra directo», y es opcional: sin marcar el plato sale «de la que haya»,
 * como cuando entra directo. Tocar una presa sólo la marca (la marcada otra
 * vez la quita) y todo se guarda con «Guardar cambios».
 *
 * Con una línea de 2 o más platos la hoja es otra, `HojaPorPlato` («plato por
 * plato», pedido de Kevin, 9-dic): reemplazó a «¿Cuántos van así?», que obligaba
 * a abrir la hoja una vez por cada combinación y a llevar la cuenta de cuál
 * línea era cuál.
 *
 * Nunca frena una venta: no dice «Agotado» ni apaga nada por el stock de un
 * insumo (puede quedar en negativo).
 */
export default function HojaReceta(props: {
  producto: Producto;
  receta: RecetaPlatoPos;
  /** «Pura papa» descuenta doble porción: el botón lo dice («Papa × 2»). */
  puroDoble: boolean;
  /** El armado de la línea que se edita (vacío si no tenía); sin esto, un alta. */
  inicial?: Armado;
  /** Al editar: los atajos del negocio para la nota (Configuración › Punto de venta). */
  notasRapidas?: readonly string[];
  /** Al editar: la nota que ya tenía la línea, o lo que el cajero estaba escribiendo en ella. */
  notaInicial?: string;
  /**
   * Al editar: cuántas unidades tiene la línea. Con 2 o más la hoja es la de
   * plato por plato y `onConfirmarPlatos` reemplaza a `onConfirmar`.
   */
  cantidad?: number;
  /** Al editar: cuántas de esas unidades son de mesa (el resto se lleva); la hoja lo conserva por plato. */
  enMesa?: number;
  /**
   * Lo marcado; `undefined` = el plato de siempre. Al editar, también la nota
   * (recortada; vacía = sin nota). En un alta no hay nota: no llega.
   */
  onConfirmar: (armado: Armado | undefined, nota?: string) => void;
  /** Plato por plato: los platos ya agrupados por armado y la nota de la línea. */
  onConfirmarPlatos?: (grupos: Grupo[], nota: string) => void;
  onClose: () => void;
}) {
  const platos = props.inicial !== undefined ? Math.floor(props.cantidad ?? 1) : 1;
  if (platos >= 2 && props.onConfirmarPlatos) {
    return (
      <HojaPorPlato
        producto={props.producto}
        receta={props.receta}
        puroDoble={props.puroDoble}
        inicial={props.inicial}
        cantidad={platos}
        enMesa={props.enMesa ?? 0}
        notasRapidas={props.notasRapidas}
        notaInicial={props.notaInicial}
        onConfirmar={props.onConfirmarPlatos}
        onClose={props.onClose}
      />
    );
  }
  return <HojaDeUnPlato {...props} />;
}

function HojaDeUnPlato({
  producto,
  receta,
  puroDoble,
  inicial,
  notasRapidas = [],
  notaInicial = "",
  onConfirmar,
  onClose,
}: Parameters<typeof HojaReceta>[0]) {
  const editando = inicial !== undefined;
  // Si la hoja se abrió, la presa va siempre que el plato la tenga: en un alta
  // de un plato sin presa (la hoja de «presa y guarnición») sólo hay guarnición.
  const conPresa = admitePresa(receta);
  const estado = useEstadoDePlato(receta, conPresa, (() => {
    const m: MarcasHoja = marcasDelArmado(inicial, receta);
    // Con la presa a la vista, sólo una que calce con el plato. Sin ella (un
    // plato que no es el pollo en 8 de 1 o 2 presas, o cuya receta cambió), la
    // de la línea se conserva tal cual.
    return conPresa && m.piezas && totalDePiezas(m.piezas) !== receta.presas ? ajustarCocciones({ ...m, piezas: null }, receta) : m;
  })());
  const { marcas, setMarcas, otra, setOtra, armadas, presaMarcada, armado, coccionAbierta } = estado;
  const [nota, setNota] = useState(notaInicial);

  // En el alta la presa es lo que agrega el plato. Al editar es opcional, pero
  // «Otra combinación» a medias («1 de 2») no se guarda: o ninguna, o todas.
  const listo = !conPresa || (otra ? armadas === receta.presas || (editando && armadas === 0) : editando || !!marcas.piezas);
  // En un alta con presa no hay botón: tocar la presa ya agrega. Al editar, con
  // otra combinación o sin presa que elegir, sí. También con la cocción abierta:
  // tocar la presa tiene que dejar tiempo de decir cuál va de la otra cocción
  // (pedido de Kevin, 10-dic) y recién entonces se agrega.
  const conBoton = editando || !conPresa || otra || coccionAbierta;
  // El monto nunca se parte en dos renglones («Bs» arriba y «28,00» abajo).
  const precio = fmtMoney(producto.precio).replace(" ", ESPACIO_DURO);

  const confirmar = () => {
    if (!listo) return;
    if (editando) onConfirmar(armado, nota.trim());
    else onConfirmar(armado);
  };
  const tocarPresa = (piezas: PiezasMarcadas) => {
    if (editando || coccionAbierta) {
      // La marcada otra vez se quita: la presa va sólo si el cliente pidió una.
      // Las cocciones se ajustan a la presa nueva (la contra a la brasa de una
      // presa que ya no es contra se cae sola).
      setMarcas((m) =>
        ajustarCocciones({ ...m, piezas: presaMarcada && mismasPiezas(m.piezas, piezas) ? null : piezas }, receta),
      );
      setOtra(false);
    } else {
      onConfirmar(armadoDeMarcas({ ...marcas, piezas }, receta));
    }
  };

  return (
    <Modal
      abierto
      titulo={producto.nombre}
      subtitulo={`${precio} · ${conPresa && !editando && !coccionAbierta ? "tocá la presa y se agrega" : "marcá lo que cambió"}`}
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
              <Boton icono="check" onClick={confirmar} disabled={!listo} className="min-h-12">
                {editando ? "Guardar cambios" : "Agregar al pedido"}
              </Boton>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        <EditorDePlato
          receta={receta}
          estado={estado}
          conPresa={conPresa}
          editando={editando}
          puroDoble={puroDoble}
          onTocarPresa={tocarPresa}
        />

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
