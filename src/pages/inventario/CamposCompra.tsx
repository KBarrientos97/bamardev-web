import { Campo, Input, Select } from "../../components/ui";
import {
  FORMA_BASE,
  cuentaDeCompraEnEdicion,
  elegirForma,
  esDeFicha,
  formasDeLinea,
  type CompraEnEdicion,
  type FichaDeCompra,
} from "../../lib/compra";
import { parsearMonto } from "../../lib/dinero";
import { fmtMoney } from "../../lib/format";
import { PALABRAS_BASE, baseDeNombre, cuentaCompra, textoCompraQueEntra } from "../../lib/recetas/unidades";
import type { PartesInsumo } from "../../types";

/** El rinde de un insumo, para decir para cuántas porciones alcanza lo que entra. */
export interface RindeDeLinea {
  cantidad: number | null;
  porciones: number | null;
  nombre: string | null;
  /** Un pollo entero: lo que entra se cuenta justo («8 presas», sin «unas»). */
  partes?: PartesInsumo | null;
}

/**
 * Los campos de una línea de ENTRADA, como los dice la factura: cuánto, en qué
 * viene y cuánto se pagó. La cuenta sale sola (ver `lib/compra`). Son los
 * mismos en «Nuevo movimiento», «Agregar artículo» y «Editar artículo».
 *
 * Siempre cuatro casillas, para que en el teléfono queden de a dos:
 * - un artículo común: cantidad · viene en · costo · total (se escribe uno);
 * - en un bulto: cantidad · viene en · cuánto trae · total;
 * - un insumo que ya dice cómo se compra: cantidad · viene en · total · cada kilo.
 */
export default function CamposCompra({
  compra,
  onCambio,
  unidad,
  ficha,
  rinde,
  etiquetaCosto = "Costo",
  angosto = false,
  autoFocus,
}: {
  compra: CompraEnEdicion;
  onCambio: (cambio: Partial<CompraEnEdicion>) => void;
  /** La unidad del artículo («Unidad», «Kilogramo», «Litro»). */
  unidad: string;
  /** Sólo en un insumo que dice cómo se compra, con las recetas prendidas. */
  ficha?: FichaDeCompra;
  rinde?: RindeDeLinea;
  etiquetaCosto?: string;
  /** La ventana de un solo renglón: siempre dos columnas. */
  angosto?: boolean;
  autoFocus?: boolean;
}) {
  const base = baseDeNombre(unidad);
  const cadaUno = base ? PALABRAS_BASE[base].singular : unidad.toLowerCase() || "unidad";
  const enBase = compra.forma === FORMA_BASE;
  const formas = formasDeLinea(unidad, ficha, enBase ? null : compra.forma);
  // Un bulto que no es el de la ficha: hay que decir cuánto trae.
  const preguntaTrae = !enBase && !esDeFicha(compra.forma, ficha);
  const pideCosto = enBase && !ficha;
  const cuenta = cuentaDeCompraEnEdicion(compra);
  // El que se tecleó se muestra tal cual; el otro, la cuenta.
  const costo = compra.precio === "unitario" ? compra.costo : cuenta.unitario != null ? String(cuenta.unitario) : "";
  const total = compra.precio === "total" ? compra.total : cuenta.total ? String(cuenta.total) : "";

  const queEntra = textoCompraQueEntra(
    cuentaCompra({
      cantidad: parsearMonto(compra.cantidad),
      contenido: enBase ? 1 : (parsearMonto(compra.trae) ?? 0),
      total: cuenta.total,
      rindeCantidad: rinde?.cantidad,
      rindePorciones: rinde?.porciones,
      porcionNombre: rinde?.nombre,
    }),
    base,
    unidad,
    rinde?.nombre,
    rinde?.partes,
  );
  // Con «cuánto trae» no queda casilla para el precio de cada uno: va abajo.
  const resumen =
    ficha || !enBase
      ? [queEntra, preguntaTrae && queEntra && cuenta.unitario != null ? `Cada ${cadaUno}: ${fmtMoney(cuenta.unitario)}.` : ""]
          .filter(Boolean)
          .join(" ")
      : "";

  return (
    <>
      <div className={`mt-2 grid grid-cols-2 items-end gap-2 ${angosto ? "" : "sm:grid-cols-4"}`}>
        <Campo label="Cantidad">
          <Input
            type="number"
            inputMode="decimal"
            step="0.001"
            min="0"
            value={compra.cantidad}
            onChange={(e) => onCambio({ cantidad: e.target.value })}
            autoFocus={autoFocus}
          />
        </Campo>
        <Campo label="Viene en">
          <Select
            value={compra.forma}
            onChange={(e) => {
              const forma = formas.find((f) => f.valor === e.target.value);
              if (forma) onCambio(elegirForma(compra, forma, ficha));
            }}
          >
            {formas.map((f) => (
              <option key={f.valor} value={f.valor}>
                {f.etiqueta}
              </option>
            ))}
          </Select>
        </Campo>
        {preguntaTrae && (
          <Campo
            label={
              base
                ? `${mayuscula(PALABRAS_BASE[base].plural)} por ${compra.forma.toLowerCase()}`
                : `Cada ${compra.forma.toLowerCase()} trae`
            }
          >
            <Input
              type="number"
              inputMode="decimal"
              step="0.001"
              min="0"
              value={compra.trae}
              onChange={(e) => onCambio({ trae: e.target.value })}
            />
          </Campo>
        )}
        {pideCosto && (
          <Campo label={etiquetaCosto}>
            <Input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={costo}
              onChange={(e) => onCambio({ costo: e.target.value, precio: "unitario" })}
            />
          </Campo>
        )}
        <Campo label="Total pagado">
          <Input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={total}
            onChange={(e) => onCambio({ total: e.target.value, precio: "total" })}
          />
        </Campo>
        {ficha && !preguntaTrae && (
          <div className="min-w-0 pb-2.5 text-right">
            <p className="text-[11px] font-semibold uppercase text-texto-4">Cada {cadaUno}</p>
            <p className={`text-sm font-bold ${cuenta.unitario != null ? "text-texto" : "text-texto-4"}`}>
              {cuenta.unitario != null ? fmtMoney(cuenta.unitario) : "—"}
            </p>
          </div>
        )}
      </div>
      {resumen && <p className="mt-1.5 text-[12px] text-texto-3">{resumen}</p>}
    </>
  );
}

function mayuscula(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
