import { fmtPlata } from "../../../lib/format";
import {
  plataConSigno,
  textoComprasYGastos,
  textoDeLoQueEntro,
  textoSalioEnPlata,
  textoVentas,
} from "../../../lib/diaADia/diaADia";
import type { CifrasDia } from "../../../lib/diaADia/tipos";

/**
 * Las tres cifras de un día: «Entró» (lo vendido), «Salió» (compras y gastos) y
 * «Te queda» (en verde con 0 o más, en rojo si salió más de lo que entró). La
 * usan «Día a día» y el tablero del restaurante.
 *
 * En el teléfono van en una sola tarjeta, una cifra por renglón (la etiqueta a
 * la izquierda y la plata a la derecha, sin cortarse a 360 px); desde 640 px,
 * en tres columnas.
 */
export function CifrasDelDia({
  dia,
  conteo,
}: {
  dia: CifrasDia;
  /** Cuántas compras y gastos fueron («3 compras y 2 gastos»). Sin el dato, se dice la plata de cada lado. */
  conteo?: { compras: number; gastos: number } | null;
}) {
  const pieQueda = textoDeLoQueEntro(dia.queda, dia.ventas);
  return (
    <div className="card grid divide-y divide-borde-soft sm:grid-cols-3 sm:divide-x sm:divide-y-0">
      <Cifra etiqueta="Entró" valor={fmtPlata(dia.ventas)} pie={textoVentas(dia.cantidadVentas)} />
      <Cifra
        etiqueta="Salió"
        valor={fmtPlata(dia.salio)}
        pie={conteo ? textoComprasYGastos(conteo.compras, conteo.gastos) : textoSalioEnPlata(dia)}
      />
      <Cifra
        etiqueta="Te queda"
        valor={plataConSigno(dia.queda)}
        tono={Math.round(dia.queda * 100) < 0 ? "rojo" : "verde"}
        pie={pieQueda ?? undefined}
      />
    </div>
  );
}

/**
 * Una cifra. En el teléfono: etiqueta y plata en un renglón, el pie debajo; en
 * columnas, una debajo de la otra. Es el mismo orden en los dos: el pie pasa a
 * su renglón con `basis-full`.
 */
function Cifra({
  etiqueta,
  valor,
  pie,
  tono,
}: {
  etiqueta: string;
  valor: string;
  pie?: string;
  tono?: "verde" | "rojo";
}) {
  const color = tono === "rojo" ? "text-danger-text" : tono === "verde" ? "text-primary-700" : "text-texto";
  return (
    <div role="group" aria-label={etiqueta} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 px-4 py-3 sm:block sm:py-4">
      <p className="text-[12px] font-semibold uppercase tracking-wide text-texto-4">{etiqueta}</p>
      <p className={`whitespace-nowrap text-lg font-bold tabular-nums leading-snug sm:mt-1 lg:text-xl ${color}`}>{valor}</p>
      {pie && <p className="basis-full text-xs text-texto-3 sm:mt-0.5">{pie}</p>}
    </div>
  );
}
