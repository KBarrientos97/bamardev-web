import type { AlTocarPlato } from "../configPos";
import type { Armado, CoccionDeArmado, CoccionPos, GuarnicionPos, PiezaPollo, Producto, RecetaPlatoPos } from "../../types";

/**
 * El armado de un plato con receta en el punto de venta (CONTRATO-recetas-plato
 * §4.1 y §4.2): qué presa eligió el cliente, qué quitó de la guarnición y cuál
 * pidió «puro», y cómo se dice eso en el carrito, el recibo y la comanda.
 *
 * `textoDelArmado` es la MISMA regla con la que el backend arma `armadoTexto`,
 * letra por letra: el carrito y el ticket de la cola sin señal dicen lo mismo
 * que después dice el recibo que manda el servidor.
 *
 * Nada de esto frena una venta: el armado es lo que se descuenta de los
 * insumos, y el stock de un insumo puede quedar en negativo.
 */

/** Las presas en el orden de la hoja y de la firma de la línea. */
export const PIEZAS: readonly PiezaPollo[] = ["ala", "pecho", "pierna", "contra"];

/** El orden en que se escriben (§4.1): «Pecho y ala», «Pierna y contra». */
const ORDEN_DEL_TEXTO: readonly PiezaPollo[] = ["pecho", "ala", "pierna", "contra"];

/** Cómo se llama cada presa, una y varias. */
export const NOMBRE_PIEZA: Record<PiezaPollo, { una: string; varias: string }> = {
  ala: { una: "ala", varias: "alas" },
  pecho: { una: "pecho", varias: "pechos" },
  pierna: { una: "pierna", varias: "piernas" },
  contra: { una: "contra", varias: "contras" },
};

/** Hasta cuántas de una misma presa acepta el backend. */
const MAX_PIEZA = 8;

/** Hasta cuántas cocciones distintas lleva un armado (CONTRATO-coccion-presas §2). */
const MAX_COCCIONES = 4;

/**
 * Desde estos platos para abajo, «N disp.» va en ámbar (§4.2). Hasta el 1-dic
 * decidía también si se decía; ahora se dice siempre (`disponiblesDelPlato`) y
 * esto sólo pone el color (`quedanPocosPlatos`).
 */
export const POCOS_PLATOS = 20;

type Piezas = Partial<Record<PiezaPollo, number>>;

const entero = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

/** Un número que puede venir como texto (un decimal de la base); NaN si no se entiende. */
function numero(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "") return Number(v);
  return Number.NaN;
}

const minuscula = (t: string) => t.trim().toLowerCase();
const conMayuscula = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

/** «a», «a y b», «a, b y c» (o con «ni»: «arroz, papa ni fideo»). */
export function unir(partes: readonly string[], y: "y" | "ni"): string {
  if (partes.length <= 1) return partes[0] ?? "";
  return `${partes.slice(0, -1).join(", ")} ${y} ${partes[partes.length - 1]}`;
}

/** Cuántas presas suman. */
export function totalDePiezas(piezas: Piezas | null | undefined): number {
  return PIEZAS.reduce((s, k) => s + (piezas?.[k] ?? 0), 0);
}

/** Si dos juegos de presas son el mismo (las que faltan valen 0). */
export function mismasPiezas(a: Piezas | null | undefined, b: Piezas | null | undefined): boolean {
  return PIEZAS.every((k) => (a?.[k] ?? 0) === (b?.[k] ?? 0));
}

/** Las presas de una cocción: sólo las conocidas, enteras y de 1 a 8 (los 0 no cuentan). */
function piezasLimpias(crudo: unknown): Piezas {
  const fuente = crudo && typeof crudo === "object" ? (crudo as Record<string, unknown>) : {};
  const piezas: Piezas = {};
  for (const k of PIEZAS) {
    const n = fuente[k];
    if (entero(n) && n > 0 && n <= MAX_PIEZA) piezas[k] = n;
  }
  return piezas;
}

/**
 * Las cocciones del armado como las lee el backend (CONTRATO-coccion-presas
 * §2): un array de `{ insumoId, piezas }`; el mismo `insumoId` repetido se suma;
 * una sin presas, afuera; ordenadas por `insumoId`, hasta 4. Si alguna pieza se
 * pasa (la suma de las cocciones > lo que lleva el plato) o no hay presas,
 * TODAS afuera: recortar a medias vendería otra cosa que lo que el cajero vio,
 * así que ante la duda el plato sale entero con su pollo.
 */
function leerCocciones(crudo: unknown, piezas: Piezas): CoccionDeArmado[] | undefined {
  if (!Array.isArray(crudo) || totalDePiezas(piezas) === 0) return undefined;
  const porInsumo = new Map<number, Piezas>();
  for (const x of crudo as unknown[]) {
    if (!x || typeof x !== "object") continue;
    const c = x as Record<string, unknown>;
    if (!entero(c.insumoId) || c.insumoId <= 0) continue;
    const propias = piezasLimpias(c.piezas);
    if (totalDePiezas(propias) === 0) continue;
    const suma: Piezas = porInsumo.get(c.insumoId) ?? {};
    for (const k of PIEZAS) if (propias[k]) suma[k] = (suma[k] ?? 0) + (propias[k] as number);
    porInsumo.set(c.insumoId, suma);
  }
  const lista = [...porInsumo.entries()]
    .sort((a, b) => a[0] - b[0])
    .slice(0, MAX_COCCIONES)
    .map(([insumoId, p]) => ({ insumoId, piezas: p }));
  if (lista.length === 0) return undefined;
  const sePasa = PIEZAS.some((k) => lista.reduce((s, c) => s + (c.piezas[k] ?? 0), 0) > (piezas[k] ?? 0));
  return sePasa ? undefined : lista;
}

/**
 * El armado limpio: sólo las presas que van (de 1 a 8), lo quitado sin repetir
 * y en orden, el «puro» y las cocciones. `undefined` si no queda nada: el plato
 * de siempre. Lo que llega de afuera (la venta guardada en la pestaña) pasa por
 * acá.
 */
export function normalizarArmado(crudo: unknown): Armado | undefined {
  if (!crudo || typeof crudo !== "object") return undefined;
  const a = crudo as Record<string, unknown>;
  const piezas = piezasLimpias(a.piezas);
  const puro = entero(a.puro) && a.puro > 0 ? a.puro : undefined;
  const sin = Array.isArray(a.sin)
    ? [...new Set(a.sin.filter((x): x is number => entero(x) && x > 0 && x !== puro))].sort((x, y) => x - y)
    : [];
  const out: Armado = {};
  if (Object.keys(piezas).length > 0) out.piezas = piezas;
  if (sin.length > 0) out.sin = sin;
  if (puro !== undefined) out.puro = puro;
  const coccionadas = leerCocciones(a.cocciones, piezas);
  if (coccionadas) out.cocciones = coccionadas;
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Una firma estable del armado, para la clave de la línea del carrito
 * (§4.2): las presas en orden fijo, una parte por cocción
 * (`c<insumoId>-<ala>.<pecho>.<pierna>.<contra>`), lo quitado ordenado y el
 * «puro». Vacía sin armado: la línea de siempre. Sin las cocciones, la contra a
 * la brasa y la contra broaster serían la MISMA línea del carrito y se
 * sumarían, y el pollo descontado sería el de una sola de las dos.
 */
export function firmaDeArmado(armado: Armado | undefined): string {
  const a = normalizarArmado(armado);
  if (!a) return "";
  const partes: string[] = [];
  if (a.piezas) partes.push(`p${PIEZAS.map((k) => a.piezas?.[k] ?? 0).join(".")}`);
  for (const c of a.cocciones ?? []) partes.push(`c${c.insumoId}-${PIEZAS.map((k) => c.piezas[k] ?? 0).join(".")}`);
  if (a.sin) partes.push(`s${a.sin.join(".")}`);
  if (a.puro !== undefined) partes.push(`u${a.puro}`);
  return partes.join("/");
}

/**
 * La receta del plato como la usa el punto de venta, o null: el plato no es
 * «Con receta», o el backend no la mandó (las recetas apagadas, un backend
 * viejo). Se queda sólo con lo que sirve. Quien la usa para dibujar ya miró que
 * las recetas estén prendidas (`recetasActivas`).
 */
export function recetaDelPlato(p: Pick<Producto, "conReceta" | "receta"> | null | undefined): RecetaPlatoPos | null {
  const r = p?.conReceta === true ? (p.receta as unknown) : undefined;
  if (!r || typeof r !== "object") return null;
  const c = r as Record<string, unknown>;
  const guarnicion = (Array.isArray(c.guarnicion) ? (c.guarnicion as unknown[]) : []).flatMap((x): GuarnicionPos[] => {
    if (!x || typeof x !== "object") return [];
    const g = x as Record<string, unknown>;
    const nombre = typeof g.nombre === "string" ? g.nombre.trim() : "";
    return entero(g.insumoId) && nombre ? [{ insumoId: g.insumoId, nombre, puro: g.puro === true }] : [];
  });
  const presas = numero(c.presas);
  const alcanza = c.alcanza == null ? Number.NaN : numero(c.alcanza);
  const coccion = leerCoccion(c.coccion);
  // La propia y los repetidos afuera: «cambiar a la misma cocción» no existe.
  const otrasCocciones: CoccionPos[] = [];
  for (const x of Array.isArray(c.otrasCocciones) ? (c.otrasCocciones as unknown[]) : []) {
    const o = leerCoccion(x);
    if (o && o.insumoId !== coccion?.insumoId && !otrasCocciones.some((y) => y.insumoId === o.insumoId)) otrasCocciones.push(o);
  }
  return {
    presas: Number.isFinite(presas) && presas > 0 ? presas : 0,
    partes: c.partes === "POLLO_8" ? "POLLO_8" : null,
    guarnicion,
    alcanza: Number.isFinite(alcanza) ? alcanza : null,
    coccion,
    otrasCocciones,
  };
}

/** Una cocción que manda el backend, o null si viene rota (un backend viejo no manda ninguna). */
function leerCoccion(x: unknown): CoccionPos | null {
  if (!x || typeof x !== "object") return null;
  const c = x as Record<string, unknown>;
  const nombre = typeof c.nombre === "string" ? c.nombre.trim() : "";
  return entero(c.insumoId) && c.insumoId > 0 && nombre ? { insumoId: c.insumoId, nombre } : null;
}

/**
 * Si el plato tiene presa para marcar: el pollo en 8, con 1 o 2 presas. No mira
 * ningún ajuste (CONTRATO-pos-rapido §1): con el de Configuración apagado la
 * presa no se pregunta al tocar el plato, pero se marca igual a pedido, desde
 * el botón de la línea del pedido.
 */
export function admitePresa(receta: RecetaPlatoPos | null | undefined): boolean {
  return !!receta && receta.partes === "POLLO_8" && (receta.presas === 1 || receta.presas === 2);
}

/**
 * Si el plato deja pasar presas a otra cocción (CONTRATO-coccion-presas §1,
 * pedido de Kevin, 10-dic: «una pierna broaster y la contra brasa»): es el pollo
 * en 8, hay otra cocción en el negocio y se sabe qué presas son, que son 1 o 2
 * (el cajero elige cuál presa) o un múltiplo de 4 (medio, entero: las de
 * siempre, repartidas parejo). Con otro número no se ofrece: no hay una forma
 * clara de decir cuáles.
 */
export function admiteCoccion(receta: RecetaPlatoPos | null | undefined): boolean {
  if (!receta || receta.partes !== "POLLO_8" || !receta.coccion || !(receta.otrasCocciones?.length ?? 0)) return false;
  return receta.presas === 1 || receta.presas === 2 || (receta.presas > 0 && receta.presas % 4 === 0);
}

/**
 * Las presas sobre las que se elige la cocción: las marcadas si suman las del
 * plato; si no, en un medio o un entero el reparto parejo de siempre (no se
 * cambia de qué presas va: Kevin no lo pidió); si no, null (un cuarto sin
 * presa elegida: primero la presa, después cuál va de otra cocción).
 */
export function piezasDeCoccion(
  piezas: Piezas | null | undefined,
  receta: RecetaPlatoPos | null | undefined,
): Piezas | null {
  if (!receta || receta.presas <= 0) return null;
  if (piezas && totalDePiezas(piezas) === receta.presas) return piezas;
  if (receta.presas % 4 !== 0) return null;
  const cada = receta.presas / 4;
  return { ala: cada, pecho: cada, pierna: cada, contra: cada };
}

/**
 * Si tocar el plato abre su hoja antes de agregarlo (Configuración › Punto de
 * venta › «Al tocar un plato», CONTRATO-plato-por-plato §3.2): DIRECTO nunca
 * (un toque y entra); PRESA sólo si el plato tiene presa que preguntar (lo que
 * antes era «Preguntar la presa»); HOJA en todo plato con algo para marcar, sea
 * la presa o la guarnición. Es lo que decide el alta; al editar una línea del
 * pedido la hoja se abre siempre que haya algo que marcar (`tieneQueElegir`).
 */
export function abreLaHoja(receta: RecetaPlatoPos | null | undefined, modo: AlTocarPlato): boolean {
  if (modo === "HOJA") return tieneQueElegir(receta);
  if (modo === "PRESA") return admitePresa(receta);
  return false;
}

/**
 * Si en el carrito hay algo para marcar del plato: la guarnición, o la presa.
 * Desde el 1-dic no depende del ajuste: apagado, la presa se marca sólo cuando
 * el cliente pide una, y eso se hace desde la línea.
 */
export function tieneQueElegir(receta: RecetaPlatoPos | null | undefined): boolean {
  return !!receta && (receta.guarnicion.length > 0 || admitePresa(receta) || admiteCoccion(receta));
}

/**
 * Lo que dice el botón de la línea del pedido: lo que abre (CONTRATO-pos-rapido
 * §1). Decía «Cambiar» y el dueño no sabía qué cambiaba. null = no hay nada que
 * marcar en ese plato y la línea no lleva botón.
 */
export function rotuloDeArmar(receta: RecetaPlatoPos | null | undefined): string | null {
  if (!receta) return null;
  // El medio no elige presa pero sí cocción: su botón también dice «Presa».
  const presa = admitePresa(receta) || admiteCoccion(receta);
  const guarnicion = receta.guarnicion.length > 0;
  if (presa && guarnicion) return "Presa y guarnición";
  if (presa) return "Presa";
  if (guarnicion) return "Guarnición";
  return null;
}

/**
 * «N disp.» en la tarjeta del plato: cuántos platos salen con lo que se cuenta
 * (§4.2). Siempre que se sepa (CONTRATO-pos-rapido §1); antes, sólo con 20 o
 * menos, y el entero decía «19 disp.» mientras el cuarto del mismo pollo no
 * decía nada. Nunca «Agotado» ni nada que frene: un plato que no alcanza dice
 * «0 disp.» y se vende igual. null = nada se cuenta: no se dice nada.
 */
export function disponiblesDelPlato(receta: RecetaPlatoPos | null | undefined): number | null {
  if (!receta || receta.alcanza == null) return null;
  return Math.max(0, Math.floor(receta.alcanza));
}

/** Si son pocos platos: «N disp.» va en ámbar; si no, en el verde suave del stock que sobra. */
export function quedanPocosPlatos(n: number): boolean {
  return n <= POCOS_PLATOS;
}

// ── El texto (§4.1) ─────────────────────────────────────────────────────────

/** Las presas del armado si calzan con el plato (el pollo en 8 y suman sus presas); si no, el backend las ignora. */
function piezasQueCalzan(a: Armado | undefined, receta: RecetaPlatoPos | null | undefined): Piezas | null {
  if (!a?.piezas || !receta || receta.partes !== "POLLO_8") return null;
  return totalDePiezas(a.piezas) === receta.presas ? a.piezas : null;
}

/**
 * «Pecho y ala», «Pierna y contra», «Ala y contra», «2 piernas»: las presas en
 * el orden pecho, ala, pierna, contra. Las de siempre repartidas parejo (medio
 * pollo, uno entero) no dicen nada. null = nada que decir.
 */
export function textoDePiezas(armado: Armado | undefined, receta: RecetaPlatoPos | null | undefined): string | null {
  const piezas = piezasQueCalzan(normalizarArmado(armado), receta);
  if (!piezas) return null;
  const total = totalDePiezas(piezas);
  if (total % 4 === 0 && PIEZAS.every((k) => (piezas[k] ?? 0) === total / 4)) return null;
  return conMayuscula(frasePiezas(piezas)) || null;
}

/** «pecho y ala», «2 piernas y 2 contras»: las presas en minúscula, en el orden pecho, ala, pierna, contra. */
function frasePiezas(piezas: Piezas): string {
  const partes = ORDEN_DEL_TEXTO.flatMap((k) => {
    const n = piezas[k] ?? 0;
    if (n <= 0) return [];
    return [n === 1 ? NOMBRE_PIEZA[k].una : `${n} ${NOMBRE_PIEZA[k].varias}`];
  });
  return unir(partes, "y");
}

/**
 * «Pollo Brasa: contra» (CONTRATO-coccion-presas §3): cada cocción con sus
 * presas, en orden de `insumoId`, con el nombre del insumo tal cual. Si una
 * cocción no es de las que el plato ofrece (su propio pollo, un insumo que no es
 * otra cocción), no se dice NINGUNA: el backend las saca todas del armado en ese
 * caso (`armadoQueVale`), y el carrito tiene que decir lo mismo que el recibo.
 * Varias van unidas con « · ». null = ninguna.
 */
export function textoDeCocciones(armado: Armado | undefined, receta: RecetaPlatoPos | null | undefined): string | null {
  const a = normalizarArmado(armado);
  if (!a?.cocciones || !piezasQueCalzan(a, receta)) return null;
  const otras = new Map((receta?.otrasCocciones ?? []).map((o) => [o.insumoId, o.nombre.trim()]));
  if (a.cocciones.some((c) => !otras.has(c.insumoId))) return null;
  return a.cocciones.map((c) => `${otras.get(c.insumoId)}: ${frasePiezas(c.piezas)}`).join(" · ");
}

/** «Pura papa», «Puro arroz»: «Pura» si el nombre termina en «a». */
export function nombrePuro(nombre: string): string {
  const n = minuscula(nombre);
  return `${n.endsWith("a") ? "Pura" : "Puro"} ${n}`;
}

/**
 * «Sin fideo», «Sin arroz ni fideo», «Sin arroz, papa ni fideo», «Pura papa»,
 * «Pura papa, sin plátano»: con «puro», las otras que pueden ir puro ya salen
 * solas y sólo se dice lo demás que se quitó. En el orden de la receta. null =
 * va completa.
 */
export function textoDeGuarnicion(armado: Armado | undefined, receta: RecetaPlatoPos | null | undefined): string | null {
  const a = normalizarArmado(armado);
  if (!a || !receta) return null;
  const puro = a.puro !== undefined ? receta.guarnicion.find((g) => g.insumoId === a.puro && g.puro) : undefined;
  const sin = new Set(a.sin ?? []);
  const quitadas = receta.guarnicion.filter((g) => sin.has(g.insumoId) && g !== puro && !(puro && g.puro));
  const partes: string[] = [];
  if (puro) partes.push(nombrePuro(puro.nombre));
  if (quitadas.length > 0) partes.push(`${puro ? "sin" : "Sin"} ${unir(quitadas.map((g) => minuscula(g.nombre)), "ni")}`);
  return partes.length > 0 ? partes.join(", ") : null;
}

/**
 * El `armadoTexto` de la línea (§4.1): las presas, cada cocción y la guarnición
 * unidas con « · » («Pierna y contra · Pollo Brasa: contra · Sin fideo»). null si
 * el plato va como siempre.
 */
export function textoDelArmado(armado: Armado | undefined, receta: RecetaPlatoPos | null | undefined): string | null {
  const partes = [textoDePiezas(armado, receta), textoDeCocciones(armado, receta), textoDeGuarnicion(armado, receta)].filter(
    (t): t is string => !!t,
  );
  return partes.length > 0 ? partes.join(" · ") : null;
}

/** «Va completa: arroz, papa y plátano.»: la franja verde de la hoja. */
export function textoVaCompleta(receta: RecetaPlatoPos): string {
  return `Va completa: ${unir(receta.guarnicion.map((g) => minuscula(g.nombre)), "y")}.`;
}

// ── La hoja de la presa (§4.2) ──────────────────────────────────────────────

/** Una presa para tocar en la hoja. */
export interface OpcionPresa {
  nombre: string;
  /** Lo que lleva, si no lo dice el nombre («pecho y ala»). */
  detalle?: string;
  piezas: Piezas;
}

/**
 * Las presas de la hoja: con 1, las cuatro (2×2); con 2, «Ala» (pecho y ala) y
 * «Pierna» (pierna y contra). Lo demás, en «Otra combinación».
 */
export function opcionesDePresa(presas: number): OpcionPresa[] {
  if (presas === 1) {
    return [
      { nombre: "Ala", piezas: { ala: 1 } },
      { nombre: "Pecho", piezas: { pecho: 1 } },
      { nombre: "Pierna", piezas: { pierna: 1 } },
      { nombre: "Contra", piezas: { contra: 1 } },
    ];
  }
  if (presas === 2) {
    return [
      { nombre: "Ala", detalle: "pecho y ala", piezas: { ala: 1, pecho: 1 } },
      { nombre: "Pierna", detalle: "pierna y contra", piezas: { pierna: 1, contra: 1 } },
    ];
  }
  return [];
}

/** Lo marcado en la hoja. */
export interface MarcasHoja {
  /** Las guarniciones que no van; con «puro», también las otras que pueden ir puro. */
  fuera: number[];
  puro: number | null;
  piezas: Piezas | null;
  /** Las presas que van con otra cocción (vacío = todo con la del plato). */
  cocciones: { insumoId: number; piezas: Piezas }[];
}

const puedeIrPuro = (receta: RecetaPlatoPos, id: number | null | undefined) =>
  id != null && receta.guarnicion.some((g) => g.insumoId === id && g.puro);

/** La hoja de una línea que ya tenía su armado (o ninguno: va completa, sin presa elegida). */
export function marcasDelArmado(armado: Armado | undefined, receta: RecetaPlatoPos): MarcasHoja {
  const a = normalizarArmado(armado);
  const puro = puedeIrPuro(receta, a?.puro) ? (a?.puro ?? null) : null;
  const sin = new Set(a?.sin ?? []);
  const fuera = receta.guarnicion
    .filter((g) => g.insumoId !== puro && (sin.has(g.insumoId) || (puro !== null && g.puro)))
    .map((g) => g.insumoId);
  return {
    fuera,
    puro,
    piezas: a?.piezas ?? null,
    cocciones: (a?.cocciones ?? []).map((c) => ({ insumoId: c.insumoId, piezas: { ...c.piezas } })),
  };
}

/**
 * Lo que queda de las cocciones marcadas cuando la presa cambia: sólo las otras
 * cocciones del plato y sólo lo que cabe en las presas que van (la suma de las
 * cocciones de una pieza nunca pasa de lo que lleva el plato). Sin saber qué
 * presas van (un cuarto sin presa), ninguna. Es lo que evita dejar la hoja
 * «a medias»: la contra a la brasa de un plato que ya no lleva contra se cae sola.
 */
function coccionesQueCaben(m: MarcasHoja, receta: RecetaPlatoPos): MarcasHoja["cocciones"] {
  const base = admiteCoccion(receta) ? piezasDeCoccion(m.piezas, receta) : null;
  if (!base) return [];
  const resto: Piezas = { ...base };
  const lista: MarcasHoja["cocciones"] = [];
  for (const c of m.cocciones) {
    if (!receta.otrasCocciones?.some((o) => o.insumoId === c.insumoId)) continue;
    const piezas: Piezas = {};
    for (const k of PIEZAS) {
      const n = Math.min(c.piezas[k] ?? 0, resto[k] ?? 0);
      if (n > 0) {
        piezas[k] = n;
        resto[k] = (resto[k] ?? 0) - n;
      }
    }
    if (totalDePiezas(piezas) > 0) lista.push({ insumoId: c.insumoId, piezas });
  }
  return lista;
}

/** Después de cambiar la presa: recorta las cocciones a lo que ya no entra (o las vacía). */
export function ajustarCocciones(m: MarcasHoja, receta: RecetaPlatoPos): MarcasHoja {
  const lista = coccionesQueCaben(m, receta);
  return lista.length === m.cocciones.length && lista.every((c, i) => c.insumoId === m.cocciones[i].insumoId && mismasPiezas(c.piezas, m.cocciones[i].piezas))
    ? m
    : { ...m, cocciones: lista };
}

/**
 * Suma o resta una presa de `pieza` a la cocción `insumoId`, entre 0 y lo que
 * queda de esa pieza (lo que lleva el plato menos lo que ya llevan las otras
 * cocciones). Sin saber qué presas van, no hace nada.
 */
export function cambiarCoccion(
  m: MarcasHoja,
  receta: RecetaPlatoPos,
  insumoId: number,
  pieza: PiezaPollo,
  delta: number,
): MarcasHoja {
  const base = piezasDeCoccion(m.piezas, receta);
  if (!base) return m;
  const deOtras = m.cocciones.filter((c) => c.insumoId !== insumoId).reduce((s, c) => s + (c.piezas[pieza] ?? 0), 0);
  const actual = m.cocciones.find((c) => c.insumoId === insumoId)?.piezas ?? {};
  const n = Math.min(Math.max(0, (actual[pieza] ?? 0) + delta), Math.max(0, (base[pieza] ?? 0) - deOtras));
  const piezas: Piezas = { ...actual };
  if (n > 0) piezas[pieza] = n;
  else delete piezas[pieza];
  const resto = m.cocciones.filter((c) => c.insumoId !== insumoId);
  const cocciones = totalDePiezas(piezas) > 0 ? [...resto, { insumoId, piezas }] : resto;
  return { ...m, cocciones: cocciones.sort((a, b) => a.insumoId - b.insumoId) };
}

/**
 * Lo marcado, como viaja: lo quitado sin las que ya salen por el «puro» (el
 * backend las saca solo), en orden. `undefined` si va todo como siempre.
 */
export function armadoDeMarcas(m: MarcasHoja, receta: RecetaPlatoPos): Armado | undefined {
  const puro = puedeIrPuro(receta, m.puro) ? (m.puro ?? undefined) : undefined;
  const fuera = new Set(m.fuera);
  const sin = receta.guarnicion
    .filter((g) => fuera.has(g.insumoId) && !(puro !== undefined && g.puro))
    .map((g) => g.insumoId);
  const cocciones = coccionesQueCaben(m, receta);
  // Con cocciones, las presas van SIEMPRE explícitas (en un medio, el reparto
  // parejo): el backend necesita saber de cuáles se descuenta cada pollo.
  // Sin ellas, un medio o un entero con el reparto parejo no manda presas: si
  // no, esta línea tendría otra firma que el mismo plato sin tocar y el carrito
  // partiría en dos líneas iguales.
  const base = cocciones.length > 0 ? piezasDeCoccion(m.piezas, receta) : m.piezas;
  const parejo =
    cocciones.length === 0 &&
    !!base &&
    receta.presas > 0 &&
    receta.presas % 4 === 0 &&
    totalDePiezas(base) === receta.presas &&
    PIEZAS.every((k) => (base[k] ?? 0) === receta.presas / 4);
  return normalizarArmado({ piezas: parejo ? undefined : (base ?? undefined), sin, puro, cocciones });
}

/**
 * Tocar una guarnición: la saca o la vuelve a poner. Sacar la que iba «puro»
 * deja de ser «puro»; volver a poner una que podía ir puro también.
 */
export function alternarGuarnicion(m: MarcasHoja, g: GuarnicionPos): MarcasHoja {
  const fuera = new Set(m.fuera);
  let puro = m.puro;
  if (fuera.has(g.insumoId)) {
    fuera.delete(g.insumoId);
    if (g.puro) puro = null;
  } else {
    fuera.add(g.insumoId);
    if (puro === g.insumoId) puro = null;
  }
  return { ...m, fuera: [...fuera], puro };
}

/**
 * El atajo «Pura papa»: saca las otras que pueden ir puro. Tocar el que ya está
 * vuelve a la guarnición completa.
 */
export function elegirPuro(m: MarcasHoja, g: GuarnicionPos, receta: RecetaPlatoPos): MarcasHoja {
  if (m.puro === g.insumoId) return { ...m, fuera: [], puro: null };
  return {
    ...m,
    fuera: receta.guarnicion.filter((o) => o.puro && o.insumoId !== g.insumoId).map((o) => o.insumoId),
    puro: g.insumoId,
  };
}
