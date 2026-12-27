import { fmtCantidad } from "../format";
import type { ProductoTraspaso, SucursalesTraspaso } from "./apiTraspasos";

/** Lo que se va a mandar: cuánto de cada producto. */
export type Cantidades = Readonly<Record<number, number>>;

export type FiltroTraspaso = "faltan" | "todos";

/** Sin tildes ni mayúsculas: «Shampoo» se encuentra escribiendo «shampóo». */
const normalizar = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** A 3 decimales, como el stock: 0,1 + 0,2 no es 0,30000000000000004. */
const redondear = (n: number) => Math.round(n * 1000) / 1000;

/**
 * La cantidad que se puede pedir: nunca negativa y, si se controla el stock,
 * hasta lo que hay en la sucursal de donde sale.
 */
export function acotar(cantidad: number, stockOrigen: number, controlaStock: boolean): number {
  if (!Number.isFinite(cantidad) || cantidad <= 0) return 0;
  const tope = controlaStock ? Math.max(stockOrigen, 0) : Infinity;
  return redondear(Math.min(cantidad, tope));
}

/** Pone la cantidad de un producto; en 0 sale de la lista. */
export function conCantidad(actuales: Cantidades, id: number, cantidad: number): Cantidades {
  const nuevas = { ...actuales };
  if (cantidad > 0) nuevas[id] = cantidad;
  else delete nuevas[id];
  return nuevas;
}

/** ¿Falta allá y hay acá para mandar? Es lo primero que se muestra. */
export function sePuedeReponer(p: ProductoTraspaso, controlaStock: boolean): boolean {
  return p.falta && (p.stockOrigen > 0 || !controlaStock);
}

/**
 * Lo que se ve: el filtro, el texto buscado (nombre, categoría o código) y
 * arriba lo que se puede mandar. Lo ya elegido no desaparece al cambiar de
 * filtro: se vería el total de abajo sin saber de qué es.
 */
export function productosALaVista(
  productos: readonly ProductoTraspaso[],
  p: { filtro: FiltroTraspaso; texto: string; cantidades: Cantidades; controlaStock: boolean },
): ProductoTraspaso[] {
  const texto = normalizar(p.texto.trim());
  const hayAca = (x: ProductoTraspaso) => (x.stockOrigen > 0 || !p.controlaStock ? 0 : 1);
  return productos
    .filter((x) => {
      if (texto) {
        return [x.nombre, x.categoria ?? "", x.codBarra ?? ""].some((t) => normalizar(t).includes(texto));
      }
      return p.filtro === "todos" || sePuedeReponer(x, p.controlaStock) || p.cantidades[x.id] > 0;
    })
    .sort((a, b) => hayAca(a) - hayAca(b));
}

/** «3 productos · 7 unidades», para la barra de abajo. */
export function resumenElegido(cantidades: Cantidades): { productos: number; texto: string } {
  const valores = Object.values(cantidades);
  const total = redondear(valores.reduce((s, n) => s + n, 0));
  const productos = valores.length;
  return {
    productos,
    texto: `${productos} ${productos === 1 ? "producto" : "productos"} · ${fmtCantidad(total)} en total`,
  };
}

/**
 * Las dos puntas con las que arranca la pantalla: sale de la mía (o de la
 * principal) y va a la otra, si hay una sola. Con más de dos sucursales el
 * destino se elige: mandar mercadería al local equivocado se nota tarde.
 */
export function puntasIniciales(s: SucursalesTraspaso): { origenId: number | null; destinoId: number | null } {
  const origenId = s.origenFijo ?? s.sucursales.find((x) => x.esPrincipal)?.id ?? s.sucursales[0]?.id ?? null;
  const otras = s.sucursales.filter((x) => x.id !== origenId);
  return { origenId, destinoId: otras.length === 1 ? otras[0].id : null };
}

/** «2 Unidad» no se dice: la unidad va en minúscula y sin el plural forzado. */
export function conUnidad(cantidad: number, unidad: string | null): string {
  const u = unidad?.trim().toLowerCase() ?? "";
  if (!u) return fmtCantidad(cantidad);
  if (u === "unidad" || u === "unidades") return `${fmtCantidad(cantidad)} ${cantidad === 1 ? "unidad" : "unidades"}`;
  return `${fmtCantidad(cantidad)} ${u}`;
}
