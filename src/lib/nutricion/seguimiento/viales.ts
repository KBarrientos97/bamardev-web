import { fmtNumero, hoyIso, leerNumero, redondear } from "../calculo";
import { errorDeNumero, MAX_VIALES, valorLimitado } from "./formulario";
import { fmtDosis, normalizar } from "./formato";
import type { EstadoVial, MovimientoVial, MovimientoVialInput, Tratamiento, TipoMovimientoVial, UnidadDosis, VialAbierto, VialesActual, VialesTratamiento } from "./tipos";

/**
 * Los viales del paciente y cuánto le queda (CONTRATO-nutricion-viales-17dic §3.1):
 * UN lugar para los textos, los tonos, la regla de descuento y la vista previa de
 * la hoja «Semana». Lo que queda de verdad lo calcula el servidor (§2.2) y llega
 * en `Tratamiento.viales`; lo de acá sólo lo dice en palabras y adelanta lo que
 * pasaría con la dosis que se está escribiendo, sin guardarla.
 *
 * Los textos con un tramo en negrita lo marcan con `**…**` (lo dibuja
 * `Viales.tsx`); un lector de pantalla los lee con `sinNegritas`. Los espacios
 * entre un número y su unidad son duros: «12,5 mg» no se parte en dos renglones.
 */

/** Tolerancia del servidor (§1): un abierto con menos de esto cuenta como terminado. */
export const EPS = 0.005;

export { MAX_VIALES };

const NB = "\u00A0";

const unaVez = (n: number, uno: string, varios: string) => `${n}${NB}${n === 1 ? uno : varios}`;
/** «1 vial», «3 viales». */
const viales = (n: number) => unaVez(n, "vial", "viales");
const mgDe = (n: number) => `${fmtNumero(n, 2)}${NB}mg`;

/** El texto sin las marcas de negrita. */
export const sinNegritas = (texto: string) => texto.replace(/\*\*/g, "");

/** El vial de referencia: de cuántos mg es y, si se sabe, en cuántos ml. */
export interface LoteVial {
  vialMg: number;
  vialMl: number | null;
}

// ── Lo que queda ────────────────────────────────────────────────────────────

/** El estado (cerrados + abierto) de lo que manda el servidor para un producto. */
export function estadoDe(v: { cerrados: number; abierto: Pick<VialAbierto, "quedaMg"> | null; totalMg: number }): EstadoVial {
  const abierto = v.abierto && v.abierto.quedaMg > EPS ? v.abierto.quedaMg : null;
  return { cerrados: v.cerrados, abiertoMg: abierto, totalMg: v.totalMg };
}

/** El vial con el que se descuenta ahora: el abierto o, si no hay, el del próximo cerrado. */
export function loteDe(a: Pick<VialesActual, "abierto" | "vialMg" | "vialMl">): LoteVial | null {
  if (a.abierto) return { vialMg: a.abierto.vialMg, vialMl: a.abierto.vialMl };
  return a.vialMg != null ? { vialMg: a.vialMg, vialMl: a.vialMl } : null;
}

/** «3 viales + 12,5 mg» · «1 vial + 12,5 mg» · «3 viales» · «12,5 mg» · «Sin viales». */
export function textoViales(e: EstadoVial): string {
  if (e.totalMg <= EPS) return "Sin viales";
  const abierto = e.abiertoMg != null && e.abiertoMg > EPS ? mgDe(e.abiertoMg) : null;
  if (e.cerrados > 0 && abierto) return `${viales(e.cerrados)} + ${abierto}`;
  if (e.cerrados > 0) return viales(e.cerrados);
  return abierto ?? "Sin viales";
}

/** «sin viales», «3 viales + 12,5 mg»: para seguir una frase. */
const enMinuscula = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/**
 * Lo que le queda, en dos frases (§3.1). `queda` con lo que hay y `alcance` con
 * para cuántas dosis le sirve (null si no se sabe, o si ya no tiene nada).
 *
 * `dosis` es la dosis actual COMO SE ANOTÓ («8 UI»): el alcance se dice en
 * ella. En mg decía «24 dosis más de 2,4 mg» al lado de la tarjeta «8 UI ·
 * 2,5 mg» (2,5 es el escalón; 8 UI de un vial de 15 mg en 0,5 ml son 2,4 mg),
 * y dos números distintos para la misma dosis se leen como un error. Sin
 * ella, los mg que descuenta.
 */
export function frasesViales(a: VialesActual, dosis: string | null = null): { queda: string; alcance: string | null } {
  if (a.totalMg <= EPS) return { queda: "No le quedan viales.", alcance: null };
  const cerrados = a.cerrados > 0 ? `**${unaVez(a.cerrados, "vial cerrado", "viales cerrados")}**` : null;
  const abierto = a.abierto && a.abierto.quedaMg > EPS ? a.abierto : null;
  const ui = abierto?.quedaUi != null ? ` (${fmtNumero(abierto.quedaUi, 1)}${NB}UI)` : "";
  const enElAbierto = abierto ? `**${mgDe(abierto.quedaMg)}** en el abierto${ui}` : null;
  const queda = cerrados && enElAbierto ? `Le quedan ${cerrados} y ${enElAbierto}.` : `Le quedan ${cerrados ?? enElAbierto}.`;
  const n = a.alcanzaDosis;
  const alcance =
    n == null
      ? null
      : n <= 0
        ? "No le alcanza para la próxima dosis."
        : n === 1
          ? "Le queda **la última dosis**."
          : `Le alcanza para **${unaVez(n, "dosis", "dosis")}** más${dosis ? ` de ${dosis}` : a.dosisMg != null ? ` de ${mgDe(a.dosisMg)}` : ""}.`;
  return { queda, alcance };
}

/** `sin`: no le queda nada (o se aplicó sin viales cargados) · `poco`: le alcanza para una dosis o menos · `normal`. */
export type TonoViales = "sin" | "poco" | "normal";

export function tonoViales(a: Pick<VialesActual, "totalMg" | "faltanteMg" | "alcanzaDosis">): TonoViales {
  if (a.totalMg <= EPS || a.faltanteMg > 0) return "sin";
  if (a.alcanzaDosis != null && a.alcanzaDosis <= 1) return "poco";
  return "normal";
}

/**
 * Lo que ve el PACIENTE en «Consultar mi ficha» (§3.6): sin plata ni historial,
 * en segunda persona. Cuando ya no tiene nada, una sola frase.
 */
export function frasesPaciente(a: VialesActual): { queda: string; alcance: string | null } {
  if (a.totalMg <= EPS) return { queda: "Ya no te quedan viales: avisá en el consultorio.", alcance: null };
  const cerrados = a.cerrados > 0 ? `**${unaVez(a.cerrados, "vial cerrado", "viales cerrados")}**` : null;
  const abierto = a.abierto && a.abierto.quedaMg > EPS ? `**${mgDe(a.abierto.quedaMg)}**` : null;
  const queda =
    cerrados && abierto
      ? `Te quedan ${cerrados} y ${abierto} en el que estás usando.`
      : cerrados
        ? `Te quedan ${cerrados}.`
        : `Te quedan ${abierto} en el que estás usando.`;
  const n = a.alcanzaDosis;
  // Con algo en el vial pero sin alcanzar para la próxima, «ya no te quedan viales» sería mentira.
  const alcance =
    n == null
      ? null
      : n <= 0
        ? "No te alcanza para la próxima dosis: avisá en el consultorio."
        : n === 1
          ? "Te queda la última dosis: avisá en el consultorio."
          : `Te alcanza para unas **${unaVez(n, "dosis", "dosis")}** más.`;
  return { queda, alcance };
}

/** Los avisos del estado (§3.3 vista 1): lo que falta, lo que no se pudo descontar, lo de otros productos y lo comprado. */
export function avisosViales(v: VialesTratamiento): string[] {
  const avisos: string[] = [];
  const a = v.actual;
  if (a && a.faltanteMg > EPS) avisos.push(`Se aplicaron ${mgDe(a.faltanteMg)} sin viales cargados: anotá la compra o corregí lo que queda.`);
  if (a && a.sinCalcular > 0) {
    avisos.push(
      a.sinCalcular === 1
        ? "1 dosis no se pudo descontar porque el vial no dice cuántos mg trae."
        : `${a.sinCalcular} dosis no se pudieron descontar porque el vial no dice cuántos mg trae.`,
    );
  }
  for (const o of v.otros) {
    if (o.totalMg > EPS) avisos.push(`Además tiene ${enMinuscula(textoViales(estadoDe(o)))} de ${o.producto}.`);
  }
  if (a && a.comprados > 0) avisos.push(`Compró ${viales(a.comprados)} en total.`);
  return avisos;
}

/** La dosis actual del tratamiento como se anotó («8 UI»), para `frasesViales`; null sin dosis. */
export function dosisAnotadaDe(t: { resumen: { dosisActual: { dosis: number; unidadDosis: UnidadDosis } | null } }): string | null {
  const d = t.resumen.dosisActual;
  return d ? fmtDosis(d.dosis, d.unidadDosis) : null;
}

/** Lo que dice el que mira la pastilla con un lector de pantalla. */
export function fraseCompleta(a: VialesActual, dosis: string | null = null): string {
  const f = frasesViales(a, dosis);
  return sinNegritas([f.queda, f.alcance].filter(Boolean).join(" "));
}

// ── Cuánto sale del vial con cada dosis ─────────────────────────────────────

/**
 * Cuántos mg salen del vial con una dosis (§1): lo que se saca de verdad es
 * VOLUMEN, así que si el vial tiene ml y la dosis también, mg = ml de la dosis ×
 * (mg ÷ ml del vial). Con 8 UI (0,08 ml) de un vial de 15 mg en 0,5 ml son 2,4
 * mg, no los 2,5 «de escalón»: lo que queda en el vial es lo que se sacó. Sin ml
 * en alguno de los dos, los mg de la dosis; sin ninguno, null («sin calcular»).
 */
export function mgParaDescontar(dosisMg: number | null | undefined, dosisMl: number | null | undefined, lote: LoteVial): number | null {
  if (lote.vialMl != null && lote.vialMl > 0 && dosisMl != null && lote.vialMg > 0) return redondear((dosisMl * lote.vialMg) / lote.vialMl, 2);
  return dosisMg != null ? redondear(dosisMg, 2) : null;
}

export interface VistaPrevia {
  despues: EstadoVial;
  /** Para esta dosis hay que abrir un vial. */
  abre: boolean;
  /** Y el que estaba abierto (había uno) se termina: se pasa a otro. */
  terminaElAbierto: boolean;
  /** Los mg que no hay de dónde sacar (0 = alcanza). */
  faltaMg: number;
}

/**
 * Lo que quedaría después de una dosis de `mg`, partiendo de `antes` con viales
 * de `lote.vialMg`: se vacía el abierto y, si no alcanza, se abre el siguiente
 * cerrado. Sólo adelanta la cuenta en la hoja «Semana»; el número de verdad lo
 * da el servidor al guardar (§2.2: la misma cuenta).
 */
export function previsualizar(antes: Pick<EstadoVial, "cerrados" | "abiertoMg">, lote: Pick<LoteVial, "vialMg">, mg: number): VistaPrevia {
  let cerrados = antes.cerrados;
  const habiaAbierto = antes.abiertoMg != null && antes.abiertoMg > EPS;
  let abierto: number | null = habiaAbierto ? antes.abiertoMg : null;
  let falta = redondear(mg, 2);
  let abre = false;
  while (falta > EPS) {
    if (abierto == null) {
      if (cerrados <= 0) break;
      cerrados -= 1;
      abierto = lote.vialMg;
      abre = true;
    }
    const toma = Math.min(falta, abierto);
    abierto = redondear(abierto - toma, 2);
    falta = redondear(falta - toma, 2);
    if (abierto <= EPS) abierto = null;
  }
  return {
    despues: { cerrados, abiertoMg: abierto, totalMg: redondear(cerrados * lote.vialMg + (abierto ?? 0), 2) },
    abre,
    terminaElAbierto: abre && habiaAbierto,
    faltaMg: falta > EPS ? falta : 0,
  };
}

/** Un renglón del aviso de la hoja «Semana»: `destacado` = lo que la doctora tiene que saber para ir a buscar el vial. */
export interface LineaSemana {
  tono: "normal" | "destacado" | "peligro";
  texto: string;
}

/**
 * §3.5: «Le quedan 3 viales + 12,5 mg → con esta dosis: 3 viales + 10 mg»; si la
 * dosis abre otro vial, lo dice aparte y resaltado; si no alcanza, también.
 * `mg` null = todavía sin dosis (o una que no se puede pasar a mg): sólo lo que
 * queda. `corrigiendo`: la semana ya estaba guardada, `antes` es lo que había
 * ANTES de ella.
 */
export function lineasDeLaSemana(antes: EstadoVial, lote: LoteVial | null, mg: number | null, corrigiendo: boolean): LineaSemana[] {
  const sin = antes.totalMg <= EPS;
  const base = sin
    ? corrigiendo
      ? "Antes de esta dosis no tenía viales"
      : "No le quedan viales"
    : `${corrigiendo ? "Antes de esta dosis tenía" : "Le quedan"} ${enMinuscula(textoViales(antes))}`;
  if (mg == null || !(mg > 0) || !lote) return [{ tono: "normal", texto: `${base}.` }];
  const p = previsualizar(antes, lote, mg);
  if (p.faltaMg > 0) {
    return [
      { tono: "normal", texto: `${base}.` },
      { tono: "peligro", texto: `No le alcanza: faltan ${mgDe(p.faltaMg)}. Anotá la compra.` },
    ];
  }
  if (p.abre) {
    return [
      { tono: "normal", texto: `${base}.` },
      {
        tono: "destacado",
        texto: `${p.terminaElAbierto ? "Con esta dosis se termina el abierto y se abre otro" : "Con esta dosis se abre un vial"} → quedan ${enMinuscula(textoViales(p.despues))}`,
      },
    ];
  }
  return [{ tono: "normal", texto: `${base} → con esta dosis: ${enMinuscula(textoViales(p.despues))}` }];
}

/** Los ml de un abierto con `mg`, pasados a UI de jeringa (para «= 25 UI» al contar), o null sin ml en el vial. */
export function uiDelAbierto(mg: number, lote: LoteVial | null, uiPorMl: number): number | null {
  if (!lote || lote.vialMl == null || !(lote.vialMl > 0) || !(lote.vialMg > 0)) return null;
  return redondear(((mg * lote.vialMl) / lote.vialMg) * uiPorMl, 1);
}

// ── El historial ────────────────────────────────────────────────────────────

/** «Compró 4 viales de 15 mg en 0,5 ml» · «Contó 2 cerrados y 7,5 mg en el abierto». */
export function textoMovimiento(m: Pick<MovimientoVial, "tipo" | "cantidad" | "vialMg" | "vialMl" | "abiertoMg">): string {
  if (m.tipo === "COMPRA") {
    const ml = m.vialMl != null ? ` en ${fmtNumero(m.vialMl, 2)}${NB}ml` : "";
    return `Compró ${viales(m.cantidad)} de ${mgDe(m.vialMg)}${ml}`;
  }
  const cerrados = m.cantidad > 0 ? unaVez(m.cantidad, "cerrado", "cerrados") : null;
  const abierto = m.abiertoMg != null && m.abiertoMg > EPS ? `${mgDe(m.abiertoMg)} en el abierto` : null;
  if (cerrados && abierto) return `Contó ${cerrados} y ${abierto}`;
  if (cerrados) return `Contó ${cerrados} y ninguno abierto`;
  if (abierto) return `Contó ${abierto}`;
  return "Contó que no le quedan viales";
}

// ── El formulario de una compra o un conteo (§3.3 vistas 2 y 3) ─────────────

/** Lo escrito (todo texto, como está en los campos). Producto y vial vacíos = los del tratamiento. */
export interface FormMovimientoVial {
  tipo: TipoMovimientoVial;
  fecha: string;
  producto: string;
  vialMg: string;
  vialMl: string;
  /** «¿Cuántos compró?» / «Viales cerrados»: "" hasta que se elige (el 0 de un conteo es una elección). */
  cantidad: string;
  /** Los mg del abierto (sólo en un conteo): "" hasta que se escribe o se toca «No hay ninguno abierto». */
  abiertoMg: string;
  nota: string;
}

/** Todo vacío (salvo la fecha, hoy): ningún botón marcado y ningún campo con valor. */
export function movimientoVacio(tipo: TipoMovimientoVial, hoy = hoyIso()): FormMovimientoVial {
  return { tipo, fecha: hoy, producto: "", vialMg: "", vialMl: "", cantidad: "", abiertoMg: "", nota: "" };
}

/** Un movimiento ya guardado, para corregirlo: viene con lo que tiene. */
export function movimientoDesde(m: MovimientoVial): FormMovimientoVial {
  return {
    tipo: m.tipo,
    fecha: m.fecha,
    producto: m.producto,
    vialMg: fmtNumero(m.vialMg, 2),
    vialMl: m.vialMl != null ? fmtNumero(m.vialMl, 2) : "",
    cantidad: String(m.cantidad),
    abiertoMg: m.abiertoMg != null ? fmtNumero(m.abiertoMg, 2) : "",
    nota: m.nota ?? "",
  };
}

/** Un número entero escrito, o null (vacío, con decimales o con letras). */
export function enteroDe(texto: string): number | null {
  const n = leerNumero(texto);
  return n != null && Number.isInteger(n) ? n : null;
}

type DelTratamiento = Pick<Tratamiento, "nombre" | "presentacion">;

/** ¿Es el mismo producto (sin distinguir mayúsculas ni tildes)? */
export const mismoProducto = (a: string, b: string) => normalizar(a) === normalizar(b);

/** El producto de este movimiento: el escrito o, vacío, el actual del tratamiento. */
export const productoDe = (f: Pick<FormMovimientoVial, "producto">, t: DelTratamiento) => f.producto.trim() || t.nombre;

/**
 * El vial de este movimiento: el escrito (los mg, y los ml si los hay) o, sin
 * mg escritos, el del tratamiento, SÓLO si el producto es el suyo (el vial de
 * Tirzepatida no sirve para Glow). null = hay que escribirlo.
 */
export function vialDelMovimiento(f: Pick<FormMovimientoVial, "producto" | "vialMg" | "vialMl">, t: DelTratamiento): { mg: number; ml: number | null } | null {
  const mg = valorLimitado("vialMg", f.vialMg);
  if (mg != null) return { mg, ml: valorLimitado("vialMl", f.vialMl) };
  if (f.vialMg.trim()) return null;
  return t.presentacion && mismoProducto(productoDe(f, t), t.nombre) ? { mg: t.presentacion.mg, ml: t.presentacion.ml } : null;
}

export type ErroresMovimiento = Partial<Record<"cantidad" | "vialMg" | "vialMl" | "abiertoMg" | "fecha", string | null>>;

/** Lo que está mal en lo escrito (null en lo que está bien). */
export function erroresDeMovimiento(f: FormMovimientoVial, t: DelTratamiento, hoy = hoyIso()): ErroresMovimiento {
  const vial = vialDelMovimiento(f, t);
  const compra = f.tipo === "COMPRA";
  const n = enteroDe(f.cantidad);
  const minimo = compra ? 1 : 0;
  const cantidad = !f.cantidad.trim()
    ? compra
      ? "Elegí cuántos viales compró."
      : "Elegí cuántos viales cerrados tiene."
    : n == null
      ? "Escribí un número entero"
      : n < minimo || n > MAX_VIALES
        ? `Entre ${minimo} y ${MAX_VIALES}`
        : null;

  let abiertoMg: string | null = null;
  if (!compra) {
    abiertoMg = !f.abiertoMg.trim() ? "Escribí cuántos mg quedan en el abierto, o tocá «No hay ninguno abierto»." : errorDeNumero("abiertoMg", f.abiertoMg);
    const mg = valorLimitado("abiertoMg", f.abiertoMg);
    if (!abiertoMg && mg != null && vial && mg > vial.mg + EPS) abiertoMg = `No puede ser más que lo que trae el vial (${mgDe(vial.mg)}).`;
  }

  return {
    cantidad,
    vialMg: f.vialMg.trim() ? errorDeNumero("vialMg", f.vialMg) : vial ? null : "Poné de cuántos mg es cada vial.",
    vialMl: errorDeNumero("vialMl", f.vialMl),
    abiertoMg,
    fecha: !f.fecha ? "Elegí la fecha" : f.fecha > hoy ? "La fecha no puede ser futura." : null,
  };
}

/**
 * Lo que viaja. Al ANOTAR, producto y vial sólo si se escribieron: sin ellos el
 * servidor usa los del tratamiento (§2.3). Al CORREGIR viaja todo, y un vial sin
 * ml manda `vialMl: null` (es lo que lo quita).
 */
export function movimientoAInput(f: FormMovimientoVial, t: DelTratamiento, corrigiendo: boolean): MovimientoVialInput {
  const producto = f.producto.trim();
  const vial = vialDelMovimiento(f, t);
  const nota = f.nota.trim();
  const escribioVial = !!f.vialMg.trim();
  const ml = vial?.ml ?? null;
  return {
    ...(corrigiendo ? {} : { tipo: f.tipo }),
    fecha: f.fecha,
    ...(corrigiendo || producto ? { productoNombre: producto || t.nombre } : {}),
    ...(vial && (corrigiendo || escribioVial) ? { vialMg: vial.mg } : {}),
    ...(vial && (corrigiendo ? true : escribioVial && ml != null) ? { vialMl: ml } : {}),
    cantidad: enteroDe(f.cantidad) ?? 0,
    ...(f.tipo === "CONTEO" ? { abiertoMg: valorLimitado("abiertoMg", f.abiertoMg) ?? 0 } : {}),
    nota: nota || null,
  };
}

/** ¿Cambió algo respecto de lo guardado? (corregir sin tocar nada no llama al servidor). */
export function movimientoCambio(antes: FormMovimientoVial, ahora: FormMovimientoVial, t: DelTratamiento): boolean {
  return JSON.stringify(movimientoAInput(antes, t, true)) !== JSON.stringify(movimientoAInput(ahora, t, true));
}

/** Aviso al guardar (§3.3): «Se anotaron 4 viales.» · «Lo que le queda quedó corregido.». */
export function avisoDeMovimiento(f: Pick<FormMovimientoVial, "tipo" | "cantidad">, corrigiendo: boolean): string {
  if (f.tipo === "CONTEO") return "Lo que le queda quedó corregido.";
  const n = enteroDe(f.cantidad) ?? 0;
  if (corrigiendo) return "La compra quedó corregida.";
  return n === 1 ? "Se anotó 1 vial." : `Se anotaron ${n} viales.`;
}

/** Los productos con que se puede anotar: los del catálogo, el actual y los que ya tienen movimientos, sin repetir. */
export function productosParaViales(catalogo: string[], t: Pick<Tratamiento, "nombre" | "viales">, extra = ""): string[] {
  const vistos = new Set<string>();
  const lista: string[] = [];
  for (const n of [...catalogo, t.nombre, ...(t.viales?.movimientos ?? []).map((m) => m.producto), extra]) {
    const k = normalizar(n);
    if (!k || vistos.has(k)) continue;
    vistos.add(k);
    lista.push(n.trim());
  }
  return lista;
}

