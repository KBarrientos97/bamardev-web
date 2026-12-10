import { request } from "../api";
import { normalizar } from "../texto";

/**
 * «Cargar producción» de la pastelería (CONTRATO-produccion-pasteleria-10dic §1.3).
 *
 * Lo de Vitrina y Postres (alfajor, flan, empanadas…) se prepara en el local y
 * sale en tandas: la dueña suma lo que salió y eso es stock, sin pasar por
 * Movimientos (eso es comprar). Cada carga queda con fecha, hora y quién la hizo.
 *
 * Las cantidades son unidades, no plata: no pasan por `Dinero` y «cero» es
 * menos de 0,0005.
 */

const json = (cuerpo: unknown) => JSON.stringify(cuerpo);

/** Más chico que esto es cero: la bitácora de stock guarda hasta 3 decimales. */
export const TOLERANCIA_CANTIDAD = 0.0005;
export const CANTIDAD_MINIMA = 0.001;
export const CANTIDAD_MAXIMA = 9999;

// ── Lo que devuelve el backend ──────────────────────────────────────────────

export interface ArticuloProduccion {
  id: number;
  nombre: string;
  icono: string | null;
  categoria: { id: number; nombre: string } | null;
  unidad: { nombre: string; abreviatura: string } | null;
  /** El del local. Puede ser negativo: ventas hechas sin internet que llegaron después. */
  stock: number;
  cargadoHoy: number;
  vendidoHoy: number;
}

export interface ListadoProduccion {
  almacen: { id: number; nombre: string };
  /** AAAA-MM-DD, el día del negocio: el que sirve para «Hoy» y «Ayer». */
  hoy: string;
  articulos: ArticuloProduccion[];
}

export interface LineaDeCarga {
  productoId: number;
  nombre: string;
  cantidad: number;
  unidad: string | null;
}

export interface CargaProduccion {
  id: number;
  fecha: string;
  estado: "HECHA" | "ANULADA";
  usuario: string;
  nota: string | null;
  anuladaEn: string | null;
  anuladaPor: string | null;
  unidades: number;
  lineas: LineaDeCarga[];
}

export interface ResumenDelDia {
  productoId: number;
  nombre: string;
  categoria: string | null;
  cargado: number;
  vendido: number;
  /** El de ahora, no el de ese día. */
  stock: number;
}

export interface HistorialProduccion {
  desde: string;
  hasta: string;
  cargas: CargaProduccion[];
  resumen: ResumenDelDia[];
}

export interface CandidatoProduccion {
  id: number;
  nombre: string;
  icono: string | null;
  categoria: { id: number; nombre: string } | null;
  /** Ya es de Producción. */
  produccion: boolean;
  stock: number;
}

export interface RespuestaCarga {
  carga: CargaProduccion;
  articulos: ArticuloProduccion[];
}

export interface RespuestaMarcas {
  marcados: number;
  desmarcados: number;
  articulos: CandidatoProduccion[];
}

export interface CuerpoDeCarga {
  clienteRequestId: string;
  sucursalId?: number;
  nota?: string;
  lineas: { productoId: number; cantidad: number }[];
}

// ── El cliente ──────────────────────────────────────────────────────────────

function consulta(params: Record<string, string | number | null | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export const apiProduccion = {
  listar: (sucursalId?: number | null) => request<ListadoProduccion>(`/produccion-propia${consulta({ sucursalId })}`),
  cargar: (cuerpo: CuerpoDeCarga) => request<RespuestaCarga>("/produccion-propia", { method: "POST", body: json(cuerpo) }),
  historial: (p: { desde?: string; hasta?: string; sucursalId?: number | null }) =>
    request<HistorialProduccion>(`/produccion-propia/historial${consulta(p)}`),
  anular: (id: number) => request<RespuestaCarga>(`/produccion-propia/${id}/anular`, { method: "POST" }),
  candidatos: () => request<{ articulos: CandidatoProduccion[] }>("/produccion-propia/candidatos"),
  marcar: (ids: number[]) =>
    request<RespuestaMarcas>("/produccion-propia/articulos", { method: "PUT", body: json({ ids }) }),
};

// ── Lógica pura de la pantalla ──────────────────────────────────────────────

/** Una cantidad escrita: acepta coma o punto. Vacío o ilegible = null. */
export function leerCantidad(texto: string): number | null {
  const t = texto.trim().replace(",", ".");
  if (!t || !/^\d*\.?\d*$/.test(t) || t === ".") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Qué dice lo escrito en una fila: nada (vacío), una cantidad válida o el
 * motivo por el que no se puede guardar. Mismo criterio que el servidor
 * (de 0,001 a 9999 y hasta 3 decimales) para no mandar lo que va a rebotar.
 */
export type LecturaDeFila =
  | { tipo: "vacio" }
  | { tipo: "ok"; cantidad: number }
  | { tipo: "error"; motivo: string };

export function leerFila(texto: string): LecturaDeFila {
  if (!texto.trim()) return { tipo: "vacio" };
  const n = leerCantidad(texto);
  const t = texto.trim().replace(",", ".");
  const decimales = t.includes(".") ? t.split(".")[1].length : 0;
  if (n == null || decimales > 3 || n < CANTIDAD_MINIMA || n > CANTIDAD_MAXIMA)
    return { tipo: "error", motivo: "La cantidad va de 0,001 a 9999." };
  return { tipo: "ok", cantidad: n };
}

/** kg y litros admiten decimales; lo demás se cuenta de a unidades enteras. */
export function admiteDecimales(unidad: { nombre: string; abreviatura: string } | null | undefined): boolean {
  if (!unidad) return false;
  const u = normalizar(`${unidad.abreviatura} ${unidad.nombre}`);
  return /\b(kg|kilo|kilos|kilogramo|kilogramos|l|lt|lts|litro|litros|g|gr|gramo|gramos)\b/.test(u);
}

/** Sin tildes ni mayúsculas, por nombre o por categoría. */
export function filtrarArticulos<T extends { nombre: string; categoria: { nombre: string } | null }>(
  articulos: T[],
  busqueda: string,
): T[] {
  const q = normalizar(busqueda.trim());
  if (!q) return articulos;
  return articulos.filter((a) => normalizar(a.nombre).includes(q) || normalizar(a.categoria?.nombre ?? "").includes(q));
}

export const SIN_CATEGORIA = "Sin categoría";

/** Agrupa por categoría respetando el orden que ya trae el servidor. */
export function agruparPorCategoria<T extends { categoria: { id: number; nombre: string } | null }>(
  articulos: T[],
): { clave: string; nombre: string; articulos: T[] }[] {
  const grupos: { clave: string; nombre: string; articulos: T[] }[] = [];
  for (const a of articulos) {
    const clave = String(a.categoria?.id ?? "sin");
    let g = grupos.find((x) => x.clave === clave);
    if (!g) {
      g = { clave, nombre: a.categoria?.nombre ?? SIN_CATEGORIA, articulos: [] };
      grupos.push(g);
    }
    g.articulos.push(a);
  }
  return grupos;
}

export interface ResumenDeLoEscrito {
  productos: number;
  unidades: number;
  /** Hay algo escrito que el servidor rechazaría. */
  conErrores: boolean;
}

/** Lo escrito por artículo (id → texto) hecho cuenta: cuántos productos y cuántas unidades. */
export function resumirLoEscrito(escritos: Record<number, string>): ResumenDeLoEscrito {
  let productos = 0;
  let unidades = 0;
  let conErrores = false;
  for (const texto of Object.values(escritos)) {
    const l = leerFila(texto);
    if (l.tipo === "ok") {
      productos++;
      unidades += l.cantidad;
    } else if (l.tipo === "error") conErrores = true;
  }
  // Sin arrastrar el ruido de la suma de decimales (0,1 + 0,2).
  return { productos, unidades: Math.round(unidades * 1000) / 1000, conErrores };
}

const numero = (n: number) => new Intl.NumberFormat("es-BO", { maximumFractionDigits: 3 }).format(n);

export const textoCantidad = numero;

/** «3 productos · 25 u.» */
export function textoDeLoEscrito(r: Pick<ResumenDeLoEscrito, "productos" | "unidades">): string {
  return `${r.productos} ${r.productos === 1 ? "producto" : "productos"} · ${numero(r.unidades)} u.`;
}

/** «Listo: se sumaron 25 u. de 3 productos.» */
export function avisoDeCarga(unidades: number, productos: number): string {
  return `Listo: se sumaron ${numero(unidades)} u. de ${productos} ${productos === 1 ? "producto" : "productos"}.`;
}

/** El cuerpo del POST: sólo lo que tiene una cantidad válida, sin repetir artículo. */
export function cuerpoDeCarga(
  clienteRequestId: string,
  escritos: Record<number, string>,
  opciones: { sucursalId?: number | null; nota?: string } = {},
): CuerpoDeCarga {
  const lineas: CuerpoDeCarga["lineas"] = [];
  for (const [id, texto] of Object.entries(escritos)) {
    const l = leerFila(texto);
    if (l.tipo === "ok") lineas.push({ productoId: Number(id), cantidad: l.cantidad });
  }
  const nota = opciones.nota?.trim();
  return {
    clienteRequestId,
    ...(opciones.sucursalId != null ? { sucursalId: opciones.sucursalId } : {}),
    ...(nota ? { nota } : {}),
    lineas,
  };
}

/** «Hay 5», «Agotado» o «Hay −2» (negativo: se vendió más de lo cargado). */
export function textoDeStock(stock: number): { texto: string; tono: "normal" | "agotado" | "negativo" } {
  if (stock < -TOLERANCIA_CANTIDAD) return { texto: `Hay −${numero(Math.abs(stock))}`, tono: "negativo" };
  if (Math.abs(stock) < TOLERANCIA_CANTIDAD) return { texto: "Agotado", tono: "agotado" };
  return { texto: `Hay ${numero(stock)}`, tono: "normal" };
}

/** Los ids que quedan marcados: el conjunto COMPLETO que va en el PUT. */
export function idsMarcados(candidatos: CandidatoProduccion[], marcados: Set<number>): number[] {
  return candidatos.filter((c) => marcados.has(c.id)).map((c) => c.id);
}

/** AAAA-MM-DD menos un día (cuentas en UTC: es una fecha de calendario, no un instante). */
export function diaAnterior(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
