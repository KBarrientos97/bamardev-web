import { aCentavos, esPositivo } from "../dinero";
import { fmtCantidad, fmtMoney } from "../format";
import { round3 } from "../recetas/calculo";
import type { Armado, Producto } from "../../types";
import type { CajaAbierta, ComidaInput, LineaComida } from "./tipos";

/**
 * Las cuentas de «Comida del personal» (CONTRATO-comida-personal §1 y §2, 10-dic):
 * qué se puede cargar, lo que viaja, el costo aproximado de antes de guardar y
 * cómo se dice cada comida. Sin React ni red.
 *
 * Pedido de Kevin: «el personal saca 1 económico, 1 cuarto, una gaseosa… no va
 * a estar armando cada vez aceite, papa, arroz». Por eso se elige del MENÚ (lo
 * que vende el punto de venta) y el servidor descuenta la receta como una
 * venta de mesa. El costo de acá es sólo una aproximación para quien carga (el
 * de la ficha × cantidad); el real, con lo que de verdad descontó (un «sin
 * arroz» cuesta menos), lo calcula el servidor.
 */

/** «¿Para quién?»: lo que acepta el backend. */
export const MAX_PARA = 80;
/** La nota: lo que acepta el backend. */
export const MAX_NOTA = 200;
/** Lo más que acepta el backend por renglón. */
export const MAX_CANTIDAD = 999;
/** Renglones por comida. */
export const MAX_LINEAS = 50;

/**
 * ¿Se puede cargar como comida del personal? Platos con receta, bebidas
 * (almacenables) y servicios sin receta; no los combos, ni los insumos, ni los
 * toppings que no se venden sueltos, ni los paquetes. Es la regla del backend
 * («Eso no se puede cargar acá»): acá sólo se esconde lo que igual rebotaría.
 */
export function esDelMenu(p: Producto): boolean {
  if (!p.habilitado || p.disponible === false) return false;
  if (p.tipoProducto === "COMPUESTO") return false;
  if (p.soloAgregado || p.esPaquete) return false;
  // Un insumo no se vende: si el catálogo lo trajera, no es del menú.
  if ((p as { esInsumo?: boolean }).esInsumo) return false;
  return true;
}

/** Un renglón de lo que se está cargando. La `clave` es de la pantalla: dos renglones del mismo plato con distinto armado conviven. */
export interface LineaCargada {
  clave: string;
  producto: Producto;
  cantidad: number;
  armado?: Armado;
  /** «sin arroz · pierna», ya dicho (lo arma quien tiene la receta). */
  armadoTexto: string | null;
}

/** La cantidad que se escribió, a milésimas y dentro de lo que acepta el backend; null si no vale. */
export function cantidadValida(n: number): number | null {
  const c = round3(n);
  return c > 0 && c <= MAX_CANTIDAD ? c : null;
}

/** Lo que viaja en `lineas`: producto, cantidad y, si lo hubo, el armado (sin `armado` el plato va como siempre). */
export function lineasParaEnviar(lineas: LineaCargada[]): ComidaInput["lineas"] {
  return lineas.map((l) => ({
    productoId: l.producto.id,
    cantidad: round3(l.cantidad),
    ...(l.armado && Object.keys(l.armado).length > 0 ? { armado: l.armado } : {}),
  }));
}

/**
 * El cuerpo de `POST /comida-personal`. «¿Para quién?» y la nota, recortados y
 * sólo si traen algo (vacío = no se manda: el backend los guarda en null).
 * `cajaId` sólo si se eligió una (con una sola abierta, el servidor la toma).
 */
export function cuerpoDeComida(p: {
  clave: string;
  sucursalId?: number | null;
  cajaId?: number | null;
  para: string;
  nota: string;
  lineas: LineaCargada[];
}): ComidaInput {
  const para = p.para.trim();
  const nota = p.nota.trim();
  return {
    clienteRequestId: p.clave,
    ...(p.sucursalId != null ? { sucursalId: p.sucursalId } : {}),
    ...(p.cajaId != null ? { cajaId: p.cajaId } : {}),
    ...(para ? { para } : {}),
    ...(nota ? { nota } : {}),
    lineas: lineasParaEnviar(p.lineas),
  };
}

/**
 * Lo que costaría, a ojo: el costo de la ficha × la cantidad de cada renglón.
 * Null si no hay costo que mostrar (sin `costos.ver` el catálogo viene sin él,
 * o ningún plato tiene costo cargado): un «Bs 0,00» se leería como que la
 * comida no cuesta nada.
 */
export function costoAproximado(lineas: Pick<LineaCargada, "producto" | "cantidad">[]): number | null {
  const total = aCentavos(lineas.reduce((a, l) => a + l.cantidad * (l.producto.costo || 0), 0));
  return esPositivo(total) ? total : null;
}

/** ¿Se puede guardar? Hace falta al menos un renglón, y ninguno pasado de lo que acepta el servidor. */
export function sePuedeGuardar(p: { lineas: Pick<LineaCargada, "cantidad">[]; esperando?: boolean }): boolean {
  if (p.esperando) return false;
  if (p.lineas.length === 0 || p.lineas.length > MAX_LINEAS) return false;
  return p.lineas.every((l) => cantidadValida(l.cantidad) != null);
}

/** Suma uno renglón a lo cargado: el mismo plato con el mismo armado suma cantidad, no repite el renglón. */
export function agregarLinea(
  lineas: LineaCargada[],
  nueva: Omit<LineaCargada, "clave" | "cantidad"> & { cantidad?: number },
  clave: string,
): LineaCargada[] {
  const firma = JSON.stringify(nueva.armado ?? null);
  const i = lineas.findIndex((l) => l.producto.id === nueva.producto.id && JSON.stringify(l.armado ?? null) === firma);
  const cantidad = nueva.cantidad ?? 1;
  if (i < 0) return [...lineas, { ...nueva, clave, cantidad }];
  return lineas.map((l, j) => (j === i ? { ...l, cantidad: Math.min(MAX_CANTIDAD, round3(l.cantidad + cantidad)) } : l));
}

/**
 * A qué turno va, según las cajas abiertas del local (§2): con 2 o más se
 * pregunta (`elegir`); con una se dice a cuál; sin ninguna queda sin turno. Con
 * el dedo, la elección arranca sin marcar: es un dato que se carga.
 */
export type TurnoDeLaComida =
  | { tipo: "elegir"; cajas: CajaAbierta[] }
  | { tipo: "una"; caja: CajaAbierta; texto: string }
  | { tipo: "ninguna"; texto: string };

export function turnoDeLaComida(cajas: CajaAbierta[]): TurnoDeLaComida {
  if (cajas.length >= 2) return { tipo: "elegir", cajas };
  if (cajas.length === 1) return { tipo: "una", caja: cajas[0], texto: `Va al turno de ${cajas[0].cajero}` };
  return { tipo: "ninguna", texto: "No hay caja abierta: queda sin turno" };
}

/** ¿Falta elegir el turno? Con 2 o más cajas abiertas el servidor rebota («Elegí a qué turno va»). */
export function faltaElegirTurno(cajas: CajaAbierta[], cajaId: number | null): boolean {
  return cajas.length >= 2 && (cajaId == null || !cajas.some((c) => c.id === cajaId));
}

/** «2 × Broaster económico (sin arroz) · 1 × Coca-Cola 2 L»: lo que comieron, en una línea. */
export function textoDeLineas(lineas: Pick<LineaComida, "nombre" | "cantidad" | "armadoTexto">[]): string {
  return lineas
    .map((l) => `${fmtCantidad(l.cantidad)} × ${l.nombre}${l.armadoTexto ? ` (${l.armadoTexto})` : ""}`)
    .join(" · ");
}

/** «Costo aproximado Bs 18,00»: lo que se ve antes de guardar (sólo con `costos.ver`). */
export function textoCostoAproximado(costo: number): string {
  return `Costo aproximado ${fmtMoney(costo)}`;
}

/** El aviso al guardar. */
export const TEXTO_LISTO_COMIDA = "Listo: la comida del personal se descontó del stock.";

/** Lo que pregunta «Anular». */
export const PREGUNTA_ANULAR_COMIDA = "¿Anular esta comida? Todo vuelve al stock.";

/** «Para quién» + el motivo de anular: lo más que acepta el backend. */
export const MAX_MOTIVO_ANULACION = 200;

/** Un identificador por intento de guardado, con forma de uuid (el backend lo valida así). */
export function nuevaClaveDeComida(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  // Sin contexto seguro (http en la red local): un uuid v4 armado a mano; no necesita ser criptográfico.
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}
