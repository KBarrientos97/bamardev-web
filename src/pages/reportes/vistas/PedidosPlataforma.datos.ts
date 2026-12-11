import { fmtCantidad, fmtMoney } from "../../../lib/format";
import {
  NOMBRE_PLATAFORMA,
  descuentoDelPedido,
  observacionesDelPedido,
  subtotalDelPedido,
  type PedidoPlataforma,
  type Plataforma,
  type PeriodoLiquidacion,
  type ReportePedidosPlataforma,
} from "../../../lib/pedidosPlataforma/tipos";
import { agruparHijas } from "../../../lib/agregados/hijas";
import { paraArchivo } from "../contexto";
import { aDia } from "../periodo";

/**
 * Las cuentas chicas del reporte de Yango y PedidosYa. Los períodos NO se
 * calculan acá: los arma el backend en hora de Bolivia (`periodos.ts`, con las
 * reglas de §6 del plan) y esta pantalla sólo los muestra. Lo único que se
 * hace con una fecha es ponerle nombre de día.
 */

/** «vie 20/11» desde un yyyy-MM-dd (el día que paga la app, un día del desglose). */
export function diaCorto(ymd: string): string {
  const d = aDia(ymd);
  const dia = d.toLocaleDateString("es-BO", { weekday: "short" }).replace(".", "");
  const num = d.toLocaleDateString("es-BO", { day: "2-digit", month: "2-digit" });
  return `${dia} ${num}`;
}

/**
 * El último día del período, con las palabras de la etiqueta que armó el
 * backend («lun 16 al jue 19 de nov» → «jue 19»). Se lee de ahí y no de
 * `hasta`: ése es exclusivo, y restarle un día sería calcular el período acá.
 */
export function ultimoDiaDeLaEtiqueta(etiqueta: string): string | null {
  const m = / al ([^\s\d]+\.?\s+\d{1,2})\b/i.exec(etiqueta);
  return m ? m[1] : null;
}

/** «En curso: cierra el jue 19, paga el vie 20/11». Un período cerrado dice sólo cuándo paga. */
export function textoDelPeriodo(p: PeriodoLiquidacion): string {
  const paga = `paga el ${diaCorto(p.pagaEl)}`;
  if (!p.enCurso) return `Pago: ${diaCorto(p.pagaEl)}`;
  const cierra = ultimoDiaDeLaEtiqueta(p.etiqueta);
  return cierra ? `En curso: cierra el ${cierra}, ${paga}` : `En curso: ${paga}`;
}

/** «2× Arroz con leche L, 1× Gaseosa»: las líneas de un pedido en una sola. */
export function resumenDeLineas(p: Pick<PedidoPlataforma, "detalles">): string {
  return p.detalles.map((d) => `${fmtCantidad(d.cantidad)}× ${d.nombre}`).join(", ");
}

/** Lo que dice la fila de un anulado: cuándo y por qué. */
export function textoAnulado(p: Pick<PedidoPlataforma, "motivoAnulacion">): string {
  return p.motivoAnulacion ? `Anulado: ${p.motivoAnulacion}` : "Anulado";
}

/** «1 anulado · Bs 35,00 no suma» (null si no hubo). */
export function textoAnulados(a: { cantidad: number; total: number }): string | null {
  if (a.cantidad <= 0) return null;
  return `${a.cantidad} ${a.cantidad === 1 ? "anulado" : "anulados"} · ${fmtMoney(a.total)} no ${a.cantidad === 1 ? "suma" : "suman"}`;
}

/**
 * Lo que las apps descontaron en el período (CONTRATO-PRECIO-PLATAFORMA,
 * 19-nov): el «Total» ya es neto y esto dice cuánto se restó. Un backend viejo
 * no lo manda: 0, como si no hubiera habido.
 */
export function descuentosDelReporte(r: Pick<ReportePedidosPlataforma, "descuentos">): number {
  const d = Number(r.descuentos ?? 0);
  return Number.isFinite(d) && d > 0 ? Math.round(d * 100) / 100 : 0;
}

/** «Descuentos: Bs 3,00» debajo del Total (null si no hubo). */
export function textoDescuentos(r: Pick<ReportePedidosPlataforma, "descuentos">): string | null {
  const d = descuentosDelReporte(r);
  return d > 0 ? `Descuentos: ${fmtMoney(d)}` : null;
}

/** «Descuento Bs 1,00» en la fila de un pedido (null si no tuvo). */
export function textoDescuentoDelPedido(p: Pick<PedidoPlataforma, "descuento">): string | null {
  const d = descuentoDelPedido(p);
  return d > 0 ? `Descuento ${fmtMoney(d)}` : null;
}

/** «Obs.: sin ají» en la fila de un pedido (null si no tiene). */
export function textoObservacionesDelPedido(p: Pick<PedidoPlataforma, "observaciones">): string | null {
  const o = observacionesDelPedido(p);
  return o ? `Obs.: ${o}` : null;
}

// ── Pedido por pedido (Kevin, 8-dic: cada pedido del día, detallado, y el PDF) ──

/** Los días y las horas del reporte son los del negocio, no los del equipo que mira. */
const ZONA = "America/La_Paz";

/** El día (yyyy-MM-dd) en que se tomó el pedido, en hora de Bolivia: el mismo corte que «Por día». */
export function diaDelPedido(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("en-CA", { timeZone: ZONA });
}

/** «7:12 p. m.» en hora de Bolivia. */
export function horaDelPedido(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("es-BO", { hour: "numeric", minute: "2-digit", timeZone: ZONA });
}

/** «N° 2351234567», o «Pedido #12» si no cargaron el de la app. */
export function tituloDelPedido(p: Pick<PedidoPlataforma, "id" | "codigoExterno">): string {
  return p.codigoExterno ? `N° ${p.codigoExterno}` : `Pedido #${p.id}`;
}

/** Del más viejo al más nuevo (a igual hora, el que se cargó antes). No muta el arreglo. */
export function enOrdenCronologico<T extends Pick<PedidoPlataforma, "id" | "fecha">>(pedidos: T[]): T[] {
  return [...pedidos].sort((a, b) => {
    const d = new Date(a.fecha).getTime() - new Date(b.fecha).getTime();
    return d !== 0 && !Number.isNaN(d) ? d : a.id - b.id;
  });
}

const centavos = (n: number) => Math.round(n * 100) / 100;

export interface LineaVista {
  nombre: string;
  cantidad: number;
  /** Precio de UNA unidad, al precio de la app. */
  precio: number;
  subtotal: number;
  /** Topping cobrado que cuelga de otra línea: va sangrado, con «+ ». */
  agregado: boolean;
}

/**
 * Lo que llevó el pedido, listo para dibujar: cada vaso con sus toppings
 * cobrados debajo. Los toppings incluidos (Bs 0, van dentro del precio) no se
 * muestran: serían renglones en cero que se leen como un error (igual que en
 * «Productos vendidos»).
 */
export function lineasDelPedido(p: Pick<PedidoPlataforma, "detalles">): LineaVista[] {
  const salida: LineaVista[] = [];
  const vista = (d: PedidoPlataforma["detalles"][number], agregado: boolean): LineaVista => ({
    nombre: d.nombre,
    cantidad: d.cantidad,
    precio: d.precio,
    subtotal: d.subtotal,
    agregado,
  });
  for (const { linea, hijas } of agruparHijas(p.detalles)) {
    if (linea.incluido) continue;
    salida.push(vista(linea, false));
    for (const h of hijas) if (!h.incluido) salida.push(vista(h, true));
  }
  return salida;
}

/** «2 × Bs 32,00». */
export function textoCantidadPorPrecio(l: Pick<LineaVista, "cantidad" | "precio">): string {
  return `${fmtCantidad(l.cantidad)} × ${fmtMoney(l.precio)}`;
}

export interface DiaDePedidos {
  /** yyyy-MM-dd */
  fecha: string;
  /** Pedidos vivos del día (los anulados se ven, pero no cuentan). */
  cantidad: number;
  /** Neto de los vivos: lo que paga la app ese día. */
  total: number;
  /** Todos, anulados incluidos, del más viejo al más nuevo. */
  pedidos: PedidoPlataforma[];
}

/**
 * Los pedidos agrupados por día, del más viejo al más nuevo, sólo los días que
 * tienen alguno (Kevin, 8-dic: «Por día» ya muestra los días en cero; acá
 * cada día es una tarjeta con sus pedidos). Un día con sólo un anulado igual
 * aparece, con 0 pedidos, para que el anulado no desaparezca de la lista.
 */
export function pedidosPorDia(pedidos: PedidoPlataforma[]): DiaDePedidos[] {
  const dias = new Map<string, DiaDePedidos>();
  for (const p of enOrdenCronologico(pedidos)) {
    const fecha = diaDelPedido(p.fecha);
    let dia = dias.get(fecha);
    if (!dia) {
      dia = { fecha, cantidad: 0, total: 0, pedidos: [] };
      dias.set(fecha, dia);
    }
    dia.pedidos.push(p);
    if (!p.anuladoEn) {
      dia.cantidad += 1;
      dia.total = centavos(dia.total + p.total);
    }
  }
  return [...dias.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/** Las sumas del pie del impreso: sólo los pedidos vivos. */
export function sumasDelPeriodo(pedidos: PedidoPlataforma[]): { subtotal: number; descuento: number; total: number } {
  let subtotal = 0;
  let descuento = 0;
  let total = 0;
  for (const p of pedidos) {
    if (p.anuladoEn) continue;
    subtotal += subtotalDelPedido(p);
    descuento += descuentoDelPedido(p);
    total += p.total;
  }
  return { subtotal: centavos(subtotal), descuento: centavos(descuento), total: centavos(total) };
}

/**
 * «pedidos-pedidosya-2026-11-19-al-2026-11-25.pdf»: las fechas del período en
 * el nombre, para que dos descargas no se confundan (igual que Android,
 * `PeriodosPlataforma.nombreDelPdf`). `hasta` es exclusivo: el último día es el
 * de un instante antes. Si no parsean, el índice del período.
 */
export function nombreDelPdf(
  plataforma: Plataforma,
  periodo: Pick<PeriodoLiquidacion, "desde" | "hasta" | "indice">,
): string {
  const base = `pedidos-${paraArchivo(NOMBRE_PLATAFORMA[plataforma])}`;
  const desde = new Date(periodo.desde);
  const hasta = new Date(new Date(periodo.hasta).getTime() - 1);
  if (Number.isNaN(desde.getTime()) || Number.isNaN(hasta.getTime())) return `${base}-periodo${periodo.indice}.pdf`;
  const dia = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: ZONA });
  return `${base}-${dia(desde)}-al-${dia(hasta)}.pdf`;
}
