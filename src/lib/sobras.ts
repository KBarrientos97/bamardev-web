import { fmtCantidad } from "./format";

/**
 * Comida que sobró (1-ene-2027): lo cocido que quedó en el turno.
 *
 * Una pollería que vende todo «elaborado» no lleva stock de sus platos, así que
 * no puede dar de merma las presas que quedaron: en su sistema anterior los
 * cajeros las anotaban como una venta en Bs 0. Acá el cajero las anota al cerrar
 * su caja y el encargado desde Supervisión. Es sólo un registro: no es una
 * venta, no toca la plata ni el stock.
 *
 * En las pantallas se dice «Comida que sobró» y nunca «sobrante»: en el cierre,
 * «Sobrante» ya es la plata de más del arqueo.
 */

/** Los mismos topes que el backend (`sobras.ts`). */
export const MAX_SOBRAS = 30;
export const MAX_NOMBRE_SOBRA = 40;
const MAX_CANTIDAD = 9999;

/** Con qué arranca la lista al prenderlo: el dueño saca y agrega lo suyo. */
export const SOBRAS_SUGERIDAS: readonly string[] = [
  "Pierna",
  "Contra",
  "Ala",
  "Pecho",
  "Arroz (porción)",
  "Papa (porción)",
];

export interface ConfigSobras {
  activo: boolean;
  lista: string[];
}

export interface RenglonSobra {
  nombre: string;
  cantidad: number;
}

export interface SobrasAnotadas {
  /** Con los que quedaron en 0: «no sobró» es un dato. */
  items: RenglonSobra[];
  por: string | null;
  /** Milisegundos. */
  en: number;
}

export interface SobrasDeCaja {
  /** Qué se pregunta. */
  lista: string[];
  /** null = nadie lo anotó todavía, que no es «no sobró nada». */
  anotado: SobrasAnotadas | null;
}

/** «Pierna» y «pierna» son la misma cosa. */
export const mismaSobra = (a: string, b: string): boolean =>
  a.trim().toLocaleLowerCase("es") === b.trim().toLocaleLowerCase("es");

/** Los renglones donde sobró algo. */
export const loQueSobro = (items: readonly RenglonSobra[]): RenglonSobra[] => items.filter((i) => i.cantidad > 0);

/** «3 Pierna · 1,5 Arroz (porción)», o «No sobró nada». */
export function textoSobras(items: readonly RenglonSobra[]): string {
  const hubo = loQueSobro(items);
  if (hubo.length === 0) return "No sobró nada";
  return hubo.map((i) => `${fmtCantidad(i.cantidad, 2)} ${i.nombre}`).join(" · ");
}

/** Lo tecleado como cantidad: vacío es 0 (no sobró) y lo que no se entiende, null. */
export function leerCantidadSobra(texto: string): number | null {
  const limpio = texto.trim().replace(",", ".");
  if (limpio === "") return 0;
  if (!/^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(limpio)) return null;
  const n = Number(limpio);
  return n <= MAX_CANTIDAD ? n : null;
}

/** Una fila de la ventana de anotar. */
export interface FilaSobra {
  nombre: string;
  /** La cantidad como se ve en el campo; vacío = 0. */
  texto: string;
  /** La agregó quien anota con «Otra cosa»: el nombre también se escribe. */
  libre: boolean;
}

/**
 * Las filas con que abre la ventana: la lista del negocio, en su orden, con lo
 * ya anotado puesto; y al final lo que se anotó y no está en la lista (una
 * «otra cosa», o algo que el dueño sacó después): guardar reemplaza todo lo del
 * turno, y sin esa fila se perdería sin avisar.
 */
export function filasDeSobras(sobras: SobrasDeCaja): FilaSobra[] {
  const anotado = sobras.anotado?.items ?? [];
  const texto = (n: number | undefined) => (n ? fmtCantidad(n, 2).replace(/\./g, "") : "");
  return [
    ...sobras.lista.map((nombre) => ({
      nombre,
      texto: texto(anotado.find((i) => mismaSobra(i.nombre, nombre))?.cantidad),
      libre: false,
    })),
    ...anotado
      .filter((i) => !sobras.lista.some((n) => mismaSobra(n, i.nombre)))
      .map((i) => ({ nombre: i.nombre, texto: texto(i.cantidad), libre: false })),
  ];
}

/**
 * Lo que se manda, o por qué no se puede. Una «otra cosa» que quedó vacía se
 * ignora; con cantidad y sin nombre, se pide el nombre.
 */
export function renglonesAGuardar(filas: readonly FilaSobra[]): { items: RenglonSobra[] } | { error: string } {
  const items: RenglonSobra[] = [];
  for (const f of filas) {
    const nombre = f.nombre.trim();
    const cantidad = leerCantidadSobra(f.texto);
    if (cantidad == null) return { error: `Revisá cuánto sobró de ${nombre || "la última fila"}.` };
    if (!nombre) {
      if (cantidad > 0) return { error: "Escribí qué es lo que sobró." };
      continue;
    }
    if (items.some((i) => mismaSobra(i.nombre, nombre))) return { error: `«${nombre}» está dos veces.` };
    items.push({ nombre, cantidad });
  }
  return { items };
}
