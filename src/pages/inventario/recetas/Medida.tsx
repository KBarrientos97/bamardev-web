import { useRef } from "react";
import { Icon } from "../../../components/Icon";
import { Input } from "../../../components/ui";
import { parsearMonto } from "../../../lib/dinero";
import {
  cambiarDeUnidad,
  nombreDeLaUnidad,
  unPasoMas,
  unPasoMenos,
  unidadesParaElegir,
} from "../../../lib/recetas/medida";
import type { InsumoMedible, Recuerdo, UnidadMedidaRenglon } from "../../../lib/recetas/medida";

/**
 * Cuánto lleva (o cuánto se usa, o cuánto se perdió) de un insumo: el número,
 * la unidad en que está escrito y los botones menos / más (CONTRATO-produccion-
 * mermas §2.3, 29-nov). Lo usan los renglones de la receta de un plato, los de
 * la receta de un preparado y la merma.
 *
 * La unidad sale del insumo (`unidadesDe`): sus porciones si tiene rinde
 * («platos», «presas»), gramos y kg (o ml y litros) si va en kilos (o litros), y
 * su unidad base. Cambiarla CONVIERTE lo escrito, no lo borra (3 platos ↔
 * 250 g), y al volver sin tocar el número vuelve lo que se escribió. Con una
 * sola unidad posible no hay selector: va el nombre de la unidad.
 *
 * Es un control «controlado»: lo escrito y la unidad los guarda quien lo usa.
 * El número es el `Input type="number"` de la app (texto con teclado numérico,
 * la coma pasa a punto) y nunca toma el foco solo. En 360 px entra en una fila:
 * dos botones de 44 px, el número y un selector chico.
 */

/** Lo que se mide: un insumo (o un preparado, o un artículo) con su nombre. */
export type Medible = InsumoMedible & { nombre: string };

/** Lo que distingue un insumo de otro para las cuentas: si cambia, el recuerdo de las conversiones no sirve. */
const firmaDe = (i: InsumoMedible) =>
  [i.unidad ?? "", i.rindeCantidad ?? "", i.rindePorciones ?? "", i.porcionNombre ?? ""].join("|");

export function Medida({
  insumo,
  valor,
  unidad,
  onChange,
  unidades,
  etiqueta,
  invalido,
}: {
  insumo: Medible;
  /** Lo escrito, en `unidad` (con punto decimal: el `Input` de la app cambia la coma). */
  valor: string;
  unidad: UnidadMedidaRenglon;
  /** Lo nuevo y en qué unidad. Al cambiar de unidad ya llega convertido. */
  onChange: (valor: string, unidad: UnidadMedidaRenglon) => void;
  /** Las unidades que se ofrecen; sin esto, las del insumo (`unidadesDe`). La de ahora se ofrece siempre. */
  unidades?: readonly UnidadMedidaRenglon[];
  /** El nombre del número para el lector de pantalla; sin esto, «Cuánto {insumo}». */
  etiqueta?: string;
  /** Lo escrito no vale: el número se marca en rojo. */
  invalido?: boolean;
}) {
  const recuerdo = useRef<{ firma: string; recuerdo: Recuerdo } | null>(null);
  const n = parsearMonto(valor);
  const menos = unPasoMenos(n, unidad);
  const mas = unPasoMas(n, unidad);

  function cambiarUnidad(nueva: UnidadMedidaRenglon) {
    if (nueva === unidad) return;
    const firma = firmaDe(insumo);
    const previo = recuerdo.current?.firma === firma ? recuerdo.current.recuerdo : null;
    const cambio = cambiarDeUnidad(valor, unidad, nueva, insumo, previo);
    recuerdo.current = { firma, recuerdo: cambio.recuerdo };
    onChange(cambio.texto, nueva);
  }

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        aria-label={`Menos ${insumo.nombre}`}
        disabled={menos == null}
        onClick={() => menos != null && onChange(String(menos), unidad)}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-borde bg-white text-texto hover:bg-muted disabled:opacity-40"
      >
        <Icon name="minus" size={18} />
      </button>
      <div className="w-16 shrink-0">
        <Input
          type="number"
          aria-label={etiqueta ?? `Cuánto ${insumo.nombre}`}
          aria-invalid={invalido || undefined}
          value={valor}
          onChange={(e) => onChange(e.target.value, unidad)}
          className="min-h-11 px-1! text-center font-bold aria-[invalid=true]:border-danger aria-[invalid=true]:text-danger-text"
        />
      </div>
      <SelectorUnidad insumo={insumo} unidad={unidad} unidades={unidades} onCambiar={cambiarUnidad} />
      <button
        type="button"
        aria-label={`Más ${insumo.nombre}`}
        disabled={mas == null}
        onClick={() => mas != null && onChange(String(mas), unidad)}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-boton text-white hover:bg-primary-boton-hover disabled:opacity-40"
      >
        <Icon name="plus" size={18} />
      </button>
    </div>
  );
}

/**
 * El selector chico de la unidad («platos», «gramos», «kg»), con el nombre
 * «Unidad de {insumo}». Con una sola unidad posible, sólo su nombre. `prefijo`
 * va delante de cada opción («en platos», «en gramos»: la planilla). No cambia
 * lo escrito: avisa la unidad nueva y quien lo usa convierte.
 */
export function SelectorUnidad({
  insumo,
  unidad,
  unidades,
  onCambiar,
  prefijo = "",
  className = "",
}: {
  insumo: Medible;
  unidad: UnidadMedidaRenglon;
  unidades?: readonly UnidadMedidaRenglon[];
  onCambiar: (unidad: UnidadMedidaRenglon) => void;
  prefijo?: string;
  /** Para el ancho: la planilla lo pone a lo ancho de su columna. */
  className?: string;
}) {
  const opciones = unidadesParaElegir(insumo, unidad, unidades);
  const texto = (u: UnidadMedidaRenglon) => `${prefijo}${nombreDeLaUnidad(u, insumo)}`;
  if (opciones.length <= 1) {
    return (
      <span className={`shrink-0 whitespace-nowrap px-1 text-[13px] font-semibold text-texto-2 ${className}`}>
        {texto(unidad)}
      </span>
    );
  }
  return (
    <div className={`relative shrink-0 ${className}`}>
      <select
        aria-label={`Unidad de ${insumo.nombre}`}
        value={unidad}
        onChange={(e) => onCambiar(e.target.value as UnidadMedidaRenglon)}
        className="min-h-11 w-full cursor-pointer appearance-none whitespace-nowrap rounded-xl border border-borde bg-white py-2 pl-2.5 pr-7 text-[13px] font-semibold text-texto-2 outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary-100"
      >
        {opciones.map((u) => (
          <option key={u} value={u}>
            {texto(u)}
          </option>
        ))}
      </select>
      {/* La flecha del sistema de íconos, como el `Select` de la app; no se lleva el toque. */}
      <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center">
        <Icon name="chevronDown" size={14} color="#94A3B8" />
      </span>
    </div>
  );
}
