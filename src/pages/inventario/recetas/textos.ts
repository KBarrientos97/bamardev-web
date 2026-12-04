import { fmtCantidad, fmtCosto, fmtMoney } from "../../../lib/format";
import { estaConfigurado, round2, round6 } from "../../../lib/recetas/calculo";
import {
  MAX_CANTIDAD_RENGLON,
  aBase,
  cantidadEnUnidad,
  nombreDeLaUnidad,
  unidadInicial,
} from "../../../lib/recetas/medida";
import type { InsumoMedible, UnidadMedidaRenglon } from "../../../lib/recetas/medida";
import { MAX_PORCIONES, MAX_RENGLONES } from "../../../lib/recetas/planilla";
import type { EstadoPuro, ProblemaPlanilla } from "../../../lib/recetas/planilla";
import type { AvisoPlato, CausaAviso, InsumoQueQueda, LineaRecetaPlato } from "../../../lib/recetas/tipos";
import { PALABRAS_BASE, baseDeNombre, cantidadConUnidad, unosUnas } from "../../../lib/recetas/unidades";
import { normalizar } from "../../../lib/texto";
import type { PartesInsumo } from "../../../types";

/**
 * Las frases de la receta del plato y de «Costos de platos»: plurales, el
 * bulto con su artículo («el quintal», «la bolsa»), lo que se avisa. Viven
 * aparte para que el editor y el tablero digan lo mismo con las mismas
 * palabras. Sin React ni red.
 */

/** «a», «a y b», «a, b y c» (o «ni» para lo que se quitó). */
export function unir(partes: string[], conjuncion = "y"): string {
  if (partes.length <= 1) return partes[0] ?? "";
  return `${partes.slice(0, -1).join(", ")} ${conjuncion} ${partes[partes.length - 1]}`;
}

const SIN_TILDE: Record<string, string> = { á: "a", é: "e", í: "i", ó: "o", ú: "u" };

/** El plural de una palabra de cocina: porción → porciones, presa → presas, bidón → bidones. */
export function plural(palabra: string): string {
  const p = palabra.trim();
  if (!p) return p;
  // Aguda con tilde terminada en n o s: pierde la tilde (porción → porciones).
  const aguda = p.match(/([áéíóú])([ns])$/i);
  if (aguda) return `${p.slice(0, -2)}${SIN_TILDE[aguda[1].toLowerCase()] ?? aguda[1]}${aguda[2]}es`;
  if (/[aeiouáéíóú]$/i.test(p)) return `${p}s`;
  if (/z$/i.test(p)) return `${p.slice(0, -1)}ces`;
  if (/[sx]$/i.test(p)) return p;
  return `${p}es`;
}

/** «1 porción», «2 porciones», «0,5 porciones». */
export function cantidadDe(n: number, palabra: string): string {
  return `${fmtCantidad(n)} ${n === 1 ? palabra : plural(palabra)}`;
}

/** La unidad base del insumo dicha en una frase: «kilo», «litro», «unidad». */
export function nombreDeUnidad(unidad: string | null | undefined): string {
  const u = normalizar(unidad ?? "").trim();
  if (!u) return "unidad";
  if (["kilogramo", "kilogramos", "kilo", "kilos", "kg"].includes(u)) return "kilo";
  if (["litro", "litros", "l", "lt", "lts"].includes(u)) return "litro";
  if (["unidad", "unidades", "u", "und", "unid"].includes(u)) return "unidad";
  if (["gramo", "gramos", "g", "gr"].includes(u)) return "gramo";
  return (unidad ?? "").trim().toLowerCase();
}

/** Con su artículo: «el quintal», «la bolsa», «el bidón», «la unidad». */
export function conArticulo(nombre: string): string {
  const n = nombre.trim().toLowerCase();
  return `${/(a|ad|ion)$/.test(normalizar(n)) ? "la" : "el"} ${n}`;
}

/**
 * Por qué cambió el costo de los platos, por insumo: «Arroz: el quintal pasó de
 * Bs 276,00 a Bs 290,00.» El costo del insumo viaja por unidad base, con hasta
 * seis decimales (6 → 6,304348); si se compra por bulto, se dice lo que cuesta
 * el bulto, que es el número que el dueño conoce, y sale del costo completo:
 * 6,304348 × 46 = Bs 290,00 (a centavos, 6,30 × 46 daba 289,80). Si el costo es
 * el mismo a seis decimales, lo que cambió fue el rinde: de 6,30 a 6,304348 ya
 * es un cambio de costo, aunque no llegue a medio centavo (3-dic). Y si es otro
 * costo pero a la vista da la misma plata (el kilo de 6,30 a 6,304348), se dice
 * eso: «pasó de Bs 6,30 a Bs 6,30» no le dice nada a nadie.
 */
export function textoCausa(c: CausaAviso): string {
  if (round6(c.costoAhora) === round6(c.costoAntes)) return `${c.nombre}: cambió lo que rinde.`;
  const conBulto = !!c.compraUnidad?.trim() && (c.compraContenido ?? 0) > 0;
  const que = conArticulo(conBulto ? c.compraUnidad! : nombreDeUnidad(c.unidad));
  const factor = conBulto ? c.compraContenido! : 1;
  const antes = fmtMoney(round2(c.costoAntes * factor));
  const ahora = fmtMoney(round2(c.costoAhora * factor));
  if (antes === ahora) return `${c.nombre}: ${que} cambió menos de un centavo.`;
  return `${c.nombre}: ${que} pasó de ${antes} a ${ahora}.`;
}

/** «Subió el costo de 3 platos» (o «Bajó», o «Cambió» si hay de las dos). */
export function tituloAviso(platos: Pick<AvisoPlato, "antes" | "ahora">[]): string {
  const suben = platos.filter((p) => p.ahora > p.antes).length;
  const verbo = suben === platos.length ? "Subió" : suben === 0 ? "Bajó" : "Cambió";
  return `${verbo} el costo de ${platos.length} ${platos.length === 1 ? "plato" : "platos"}`;
}

/** «+ Bs 0,91» / «− Bs 0,91». */
export function textoDiferencia(antes: number, ahora: number): string {
  const d = round2(ahora - antes);
  return `${d < 0 ? "−" : "+"} ${fmtMoney(Math.abs(d))}`;
}

/** «Ganás Bs 13,19» / «Perdés Bs 2,00». */
export function textoGanancia(ganancia: number): string {
  return `${ganancia < 0 ? "Perdés" : "Ganás"} ${fmtMoney(Math.abs(ganancia))}`;
}

/** «Alcanza para 120 platos»; null si nada de la receta se cuenta. */
export function textoAlcanza(alcanza: number | null): string | null {
  if (alcanza == null) return null;
  if (alcanza <= 0) return "Ya no alcanza para ningún plato";
  return `Alcanza para ${fmtCantidad(alcanza)} ${alcanza === 1 ? "plato" : "platos"}`;
}

/** Es un insumo que sirve presas (el pollo): va en «Presas», no en lo de siempre. */
export function esDePresas(i: { porcionNombre: string | null; partes: PartesInsumo | null }): boolean {
  return i.partes === "POLLO_8" || normalizar(i.porcionNombre ?? "").trim() === "presa";
}

/**
 * Qué pasa al vender según cuántas presas lleva. Las presas se reparten solas
 * sólo en un pollo entero (`POLLO_8`); el cajero elige la presa sólo si el
 * ajuste «Preguntar la presa al tocar el plato» está prendido, y sólo en los
 * de 1 o 2. Apagado (1-dic), la presa igual se puede marcar desde el pedido.
 */
export function textoPresas(cuantas: number | null, partes: PartesInsumo | null, elegirPresa: boolean): string {
  const pollo = partes === "POLLO_8";
  if (pollo && cuantas === 4) return "Una de cada una: ala, pecho, pierna y contra. No se pregunta al vender.";
  if (pollo && cuantas === 8) return "Las ocho: dos alas, dos pechos, dos piernas y dos contras. No se pregunta al vender.";
  if (pollo && elegirPresa && cuantas === 1) return "Al vender, el cajero toca cuál salió: ala, pecho, pierna o contra.";
  if (pollo && elegirPresa && cuantas === 2)
    return "Al vender: «Ala» es pecho y ala; «Pierna» es pierna y contra. Si el cliente pide otra (contra y ala), el cajero la arma.";
  // Con el ajuste apagado el plato entra con un toque, pero la presa no queda fuera de alcance.
  if (pollo && (cuantas === 1 || cuantas === 2))
    return "No se pregunta al vender: sale de la presa que haya. Si el cliente pide una, el cajero la marca desde el pedido.";
  return "No se pregunta al vender: sale de la presa que haya.";
}

// ── Qué es una porción y cuánto es en el plato (28-nov) ─────────────────────

/** Lo que hace falta de un insumo para decir qué es su porción y cuánto es en el plato. */
export interface PorcionDeInsumo {
  /** La unidad base del insumo: «Kilogramo», «Litro», «Unidad»… */
  unidad?: string | null;
  /** «Con cuánto», en la unidad base. */
  rindeCantidad?: number | null;
  /** «Sirvo cuántas». */
  rindePorciones?: number | null;
  /** Cómo se llama lo que sirve, en singular: «porción», «presa»… */
  porcionNombre?: string | null;
}

/** «1 kilo», «20 litros», «1 unidad», «2 bolsas»: la unidad base dicha con todas sus letras. */
function enUnidadBase(n: number, unidad: string | null | undefined): string {
  const base = baseDeNombre(unidad);
  if (!base) return cantidadDe(n, nombreDeUnidad(unidad));
  return `${fmtCantidad(n)} ${n === 1 ? PALABRAS_BASE[base].singular : PALABRAS_BASE[base].plural}`;
}

/**
 * Qué es una porción del insumo, dicho con su rinde: «1 kilo rinde 12
 * porciones», «20 litros rinden 500 porciones», «1 unidad rinde 8 presas».
 * Null sin el rinde completo (un backend que todavía no lo manda) o si no dice
 * nada nuevo («1 unidad rinde 1 unidad»).
 */
export function queEsLaPorcion(i: PorcionDeInsumo): string | null {
  if (!estaConfigurado(i)) return null;
  const cantidad = enUnidadBase(i.rindeCantidad!, i.unidad);
  const porciones = cantidadDe(i.rindePorciones!, i.porcionNombre!.trim());
  if (normalizar(cantidad) === normalizar(porciones)) return null;
  return `${cantidad} ${i.rindeCantidad === 1 ? "rinde" : "rinden"} ${porciones}`;
}

/** El número a tantos decimales, y si para eso hubo que redondear. */
function aDecimales(valor: number, decimales: number): { n: number; redondeado: boolean } {
  const escalado = valor * 10 ** decimales;
  const entero = Math.round(escalado);
  // El ruido del punto flotante (0,29 × 100 = 28,999999999999996) no es redondear.
  return { n: entero / 10 ** decimales, redondeado: Math.abs(escalado - entero) > 1e-6 };
}

/**
 * Cuánto es, en la unidad del insumo, lo que el plato lleva en porciones:
 * «3 porciones = 250 g», «2 porciones = 80 ml», «2 presas = 0,25 unidades».
 * La cuenta es `porciones × rindeCantidad ÷ rindePorciones`. En kilos o
 * litros, por debajo de 1 va en gramos o mililitros enteros y desde 1 en kg o
 * L con hasta 2 decimales; en unidades (o en otra unidad, con su nombre), con
 * hasta 2 decimales. Si para decirlo hubo que redondear, va «≈» en lugar de
 * «=». Null sin porciones, sin el rinde completo o si no dice nada nuevo («2
 * unidades = 2 unidades»).
 */
export function cuantoEsEnElPlato(porciones: number | null | undefined, i: PorcionDeInsumo): string | null {
  if (porciones == null || !(porciones > 0) || !estaConfigurado(i)) return null;
  const base = baseDeNombre(i.unidad);
  let cuanto: string;
  let redondeado: boolean;
  if (base === "KILO" || base === "LITRO") {
    const chica = base === "KILO" ? "g" : "ml";
    // Multiplicar antes de dividir: 2 × 20 × 1000 ÷ 500 da 80 ml justos.
    const milesimos = aDecimales((porciones * i.rindeCantidad! * 1000) / i.rindePorciones!, 0);
    if (milesimos.n < 1000) {
      // Una pizca que no llega a 1 g no es «0 g».
      cuanto = milesimos.n > 0 ? `${fmtCantidad(milesimos.n, 0)} ${chica}` : `menos de 1 ${chica}`;
      redondeado = milesimos.n > 0 && milesimos.redondeado;
    } else {
      const entera = aDecimales((porciones * i.rindeCantidad!) / i.rindePorciones!, 2);
      cuanto = cantidadConUnidad(entera.n, base);
      redondeado = entera.redondeado;
    }
  } else {
    const r = aDecimales((porciones * i.rindeCantidad!) / i.rindePorciones!, 2);
    const conUnidad = (n: number) =>
      base === "UNIDAD" ? cantidadConUnidad(n, "UNIDAD") : cantidadDe(n, nombreDeUnidad(i.unidad));
    cuanto = r.n > 0 ? conUnidad(r.n) : `menos de ${conUnidad(0.01)}`;
    redondeado = r.n > 0 && r.redondeado;
  }
  const lleva = cantidadDe(porciones, i.porcionNombre!.trim());
  if (!redondeado && normalizar(lleva) === normalizar(cuanto)) return null;
  return `${lleva} ${redondeado ? "≈" : "="} ${cuanto}`;
}

// ── Por porciones o en una cantidad exacta (29-nov) ─────────────────────────

/**
 * «Bs 6,30 el kilo», «Bs 12,00 el litro», «Bs 2,50 la unidad»: lo que cuesta la
 * unidad base del insumo, a centavos aunque venga con seis decimales (`fmtCosto`).
 */
export function textoCostoBase(costoBase: number, unidad: string | null | undefined): string {
  return `${fmtCosto(costoBase)} ${conArticulo(nombreDeUnidad(unidad))}`;
}

/**
 * Cuántas porciones son una cantidad exacta (en la unidad base): «3 porciones»,
 * «1,8 porciones», con hasta 2 decimales y si para decirlo hubo que redondear.
 * Null sin el rinde completo.
 */
export function porcionesDeLaCantidad(cantidadBase: number, i: PorcionDeInsumo): { texto: string; aprox: boolean } | null {
  if (!(cantidadBase > 0) || !estaConfigurado(i)) return null;
  const nombre = i.porcionNombre!.trim();
  // Multiplicar antes de dividir, como en `cuantoEsEnElPlato`.
  const r = aDecimales((cantidadBase * i.rindePorciones!) / i.rindeCantidad!, 2);
  if (r.n > 0) return { texto: cantidadDe(r.n, nombre), aprox: r.redondeado };
  // Una pizca que no llega a 0,01 porciones no es «0 porciones».
  return { texto: `menos de ${cantidadDe(0.01, nombre)}`, aprox: false };
}

/**
 * Debajo del nombre, en un renglón por cantidad: lo escrito y cuántas
 * porciones son, «250 g = 3 porciones» o «83 g ≈ 1 porción» (el «≈» sólo si
 * se redondeó). `numero` está en `unidad` (gramos, kg, ml…). Null sin rinde o si
 * no dice nada nuevo («2 unidades = 2 unidades»).
 */
export function cuantoEnPorciones(
  numero: number | null | undefined,
  unidad: UnidadMedidaRenglon,
  i: PorcionDeInsumo,
): string | null {
  if (numero == null || !(numero > 0) || unidad === "PORCION") return null;
  const base = aBase(numero, unidad, i);
  const porciones = base != null ? porcionesDeLaCantidad(base, i) : null;
  if (!porciones) return null;
  const escrito = cantidadEnUnidad(numero, unidad, i);
  if (!porciones.aprox && normalizar(escrito) === normalizar(porciones.texto)) return null;
  return `${escrito} ${porciones.aprox ? "≈" : "="} ${porciones.texto}`;
}

/**
 * En el «Resumen del plato», un renglón por cantidad: lo escrito y, entre
 * paréntesis, cuántas porciones son: «250 g (3 porciones)», «83 g (≈ 1
 * porción)». Sin rinde, sólo lo escrito («250 g»).
 */
export function textoCantidadEnResumen(numero: number, unidad: UnidadMedidaRenglon, i: PorcionDeInsumo): string {
  const escrito = cantidadEnUnidad(numero, unidad, i);
  const base = unidad === "PORCION" ? null : aBase(numero, unidad, i);
  const porciones = base != null ? porcionesDeLaCantidad(base, i) : null;
  if (!porciones || (!porciones.aprox && normalizar(escrito) === normalizar(porciones.texto))) return escrito;
  return `${escrito} (${porciones.aprox ? "≈ " : ""}${porciones.texto})`;
}

/** Debajo del nombre, mientras falta el número: «Poné cuántas porciones», «Poné cuántos gramos»… */
export function textoPoneCuanto(unidad: UnidadMedidaRenglon, i: InsumoMedible): string {
  if (unidad === "PORCION") return "Poné cuántas porciones";
  const base = baseDeNombre(i.unidad);
  if (unidad === "CHICA") return base === "LITRO" ? "Poné cuántos mililitros" : "Poné cuántos gramos";
  if (base === "KILO") return "Poné cuántos kilos";
  if (base === "LITRO") return "Poné cuántos litros";
  if (base === "UNIDAD") return "Poné cuántas unidades";
  return "Poné cuánto lleva";
}

/**
 * Qué vale en una unidad exacta: «más de 0 y en gramos enteros» (1 g es lo
 * más chico que se guarda) o «más de 0 y hasta 100.000 kg, con 3 decimales
 * como mucho».
 */
export function reglaDeCantidad(unidad: "CHICA" | "BASE", i: InsumoMedible): string {
  if (unidad === "CHICA") return `más de 0 y en ${baseDeNombre(i.unidad) === "LITRO" ? "mililitros" : "gramos"} enteros`;
  return `más de 0 y hasta ${cantidadEnUnidad(MAX_CANTIDAD_RENGLON, "BASE", i)}, con 3 decimales como mucho`;
}

/** Lo que no deja guardar un renglón por cantidad que no vale: «Revisá la cantidad de «Sal»: tiene que ser…». */
export function textoCantidadMal(nombre: string, unidad: "CHICA" | "BASE", i: InsumoMedible): string {
  return `Revisá la cantidad de «${nombre}»: tiene que ser ${reglaDeCantidad(unidad, i)}.`;
}

/**
 * La pastilla gris de un insumo sin rinde en «Agregar un insumo»: entra medido
 * en su unidad exacta, «En gramos», «En ml», «En unidades».
 */
export function textoEnSuUnidad(i: InsumoMedible): string {
  return `En ${nombreDeLaUnidad(unidadInicial({ ...i, configurado: false }), i)}`;
}

/**
 * El aviso de un renglón que el plato lleva suelto y también dentro de un
 * preparado que el plato lleva (CONTRATO-produccion-mermas §3.6): «Aceite ya va
 * en la receta de Pollo broaster. Si lo dejás también acá, se descuenta dos
 * veces.» Avisa, no frena: puede ser a propósito. Con dos o más, «en las
 * recetas de Pollo broaster y Llajua».
 */
export function textoDosVeces(insumo: string, preparados: string[]): string {
  const donde = preparados.length > 1 ? "en las recetas de" : "en la receta de";
  return `${insumo} ya va ${donde} ${unir(preparados)}. Si lo dejás también acá, se descuenta dos veces.`;
}

/**
 * Lo que dice a la derecha el encabezado de cada parte de la receta: «3
 * insumos · Bs 2,34». La plata, sólo para quien ve costos; si ninguno de esos
 * insumos tiene costo todavía, «sin costo» (un «Bs 0,00» se leería como que no
 * cuesta nada). Null si la parte está vacía.
 */
export function textoParte(cantidad: number, costo: number | null, veCostos: boolean): string | null {
  if (cantidad <= 0) return null;
  const insumos = cantidadDe(cantidad, "insumo");
  if (!veCostos) return insumos;
  return `${insumos} · ${costo != null ? fmtMoney(costo) : "sin costo"}`;
}

/** La ayuda del «puro», una sola vez debajo de lo que se puede quitar: doble porción o la misma, según el ajuste. */
export function ayudaPuro(puroDoble: boolean): string {
  return `«Pura papa»: va sólo la papa y descuenta ${puroDoble ? "doble porción" : "la misma porción"}.`;
}

/**
 * Lo que no tiene costo en una receta, partido en lo que se compra y lo que se
 * prepara (3-dic): un preparado no se compra, su costo sale de su receta, y
 * mandarlo a «Registrar la compra» no lo arreglaba. Los nombres que no son de
 * un preparado van como insumos.
 */
export function faltanCostoPorTipo(
  nombres: readonly string[],
  preparados: ReadonlySet<string>,
): { insumos: string[]; preparados: string[] } {
  return {
    insumos: nombres.filter((n) => !preparados.has(n)),
    preparados: nombres.filter((n) => preparados.has(n)),
  };
}

/**
 * Un preparado sin costo: «Costo incompleto: Pollo a la brasa todavía no tiene
 * costo, porque sale de su receta: armala en Producción (y registrá la compra de
 * lo que lleva).» Con dos o más, en plural.
 */
export function textoPreparadoSinCosto(nombres: readonly string[]): string {
  const uno = nombres.length === 1;
  return uno
    ? `Costo incompleto: ${unir([...nombres])} todavía no tiene costo, porque sale de su receta: armala en Producción (y registrá la compra de lo que lleva).`
    : `Costo incompleto: ${unir([...nombres])} todavía no tienen costo, porque sale de sus recetas: armalas en Producción (y registrá la compra de lo que llevan).`;
}

/** Debajo del nombre de un insumo que ya no se puede usar (dado de baja o sin su rinde completo). */
export const SACALO = "Ya no está entre tus insumos listos para recetas: sacalo para guardar.";

/** Lo que no deja guardar una receta con un insumo que ya no se puede usar (el editor y la planilla). */
export function textoFueraDeLosInsumos(nombre: string): string {
  return `«${nombre}» ya no está entre tus insumos listos para recetas: sacalo de la receta para guardar.`;
}

// ── La planilla de recetas: varios platos juntos (28-nov) ───────────────────

/**
 * Lo que no deja guardar la planilla, con el nombre del plato (y del insumo, si
 * es de uno). En una fila por cantidad, `regla` dice qué vale ahí
 * (`reglaDeCantidad`).
 */
export function textoProblema(p: ProblemaPlanilla, plato: string, insumo = "", regla?: string): string {
  switch (p.tipo) {
    case "numero":
      if (p.unidad) return `${plato}: la cantidad de ${insumo} tiene que ser ${regla ?? "más de 0"}.`;
      return `${plato}: ${p.grupo === "PRESA" ? "las presas" : "las porciones"} de ${insumo} tienen que ser más de 0 y hasta ${MAX_PORCIONES}.`;
    case "fuera":
      return `${plato}: ${textoFueraDeLosInsumos(insumo)}`;
    case "dosVeces":
      return `${plato}: ${insumo} está dos veces. Dejalo en una sola parte.`;
    case "presas":
      return `${plato}: las presas van en un solo insumo.`;
    case "muchos":
      return `${plato}: una receta lleva hasta ${MAX_RENGLONES} insumos.`;
    case "sinInsumos":
      return `${plato} se quedó sin insumos. Para sacarle la receta, abrí el plato y tocá «Volver a Elaborado».`;
  }
}

/** El interruptor del «puro» de una fila: lo de todos los platos que la llevan, o «en algunos». */
export function textoPuroDeFila(estado: EstadoPuro): string {
  return `Se puede pedir «puro»: ${estado === "si" ? "sí" : estado === "no" ? "no" : "en algunos"}`;
}

/** «Guardar 3 recetas», «Guardar 1 receta»; sin cambios, «Guardar». */
export function textoGuardarRecetas(cuantas: number): string {
  return cuantas > 0 ? `Guardar ${cantidadDe(cuantas, "receta")}` : "Guardar";
}

/** Si alguno no se pudo guardar: «Se guardaron 2 de 3. Revisá el que quedó marcado.» */
export function textoGuardadoParcial(guardadas: number, total: number): string {
  const revisa = total - guardadas === 1 ? "Revisá el que quedó marcado." : "Revisá los que quedaron marcados.";
  if (guardadas <= 0) return `${total === 1 ? "No se pudo guardar." : "No se guardó ninguna."} ${revisa}`;
  return `${guardadas === 1 ? "Se guardó" : "Se guardaron"} ${guardadas} de ${total}. ${revisa}`;
}

/** El aviso de «Costos de platos» al terminar la planilla: «Receta de X guardada.» / «Recetas guardadas: A, B.» */
export function textoRecetasGuardadas(nombres: string[]): string {
  if (nombres.length === 1) return `Receta de ${nombres[0]} guardada.`;
  return `Recetas guardadas: ${nombres.join(", ")}.`;
}

/**
 * La receta en una línea, para el bloque «Receta» de Artículos: «Lleva siempre
 * Aceite y Bandeja · Guarnición: Arroz, Papa y Plátano · 2 presas de Pollo».
 */
export function resumenReceta(lineas: Pick<LineaRecetaPlato, "nombre" | "grupo" | "porciones">[]): string {
  const de = (g: LineaRecetaPlato["grupo"]) => lineas.filter((l) => l.grupo === g).map((l) => l.nombre);
  const partes: string[] = [];
  const fijo = de("FIJO");
  if (fijo.length) partes.push(`Lleva siempre ${unir(fijo)}`);
  const guarnicion = de("GUARNICION");
  if (guarnicion.length) partes.push(`Guarnición: ${unir(guarnicion)}`);
  const presa = lineas.find((l) => l.grupo === "PRESA");
  if (presa) partes.push(`${cantidadDe(presa.porciones, "presa")} de ${presa.nombre}`);
  const llevar = de("LLEVAR");
  if (llevar.length) partes.push(`Para llevar: ${unir(llevar)}`);
  return partes.length ? partes.join(" · ") : "Todavía no lleva ningún insumo.";
}

/**
 * Cuánto queda de un insumo: «Quedan 30 unidades, 240 presas.» (lo que se
 * cuenta) o «Deberían quedar 46 kilos, unas 552 porciones.» (lo que se
 * estima). Las porciones van enteras: media porción no se sirve.
 */
export function textoQueQueda(i: InsumoQueQueda): string {
  const unidad = nombreDeUnidad(i.unidad);
  if (i.stock < 0) {
    return `${i.seCuenta ? "Faltan" : "Deberían faltar"} ${cantidadDe(-i.stock, unidad)}: se vendió más de lo que entró.`;
  }
  if (i.stock === 0) return i.seCuenta ? "No queda nada." : "No debería quedar nada.";
  let cola = "";
  if (i.porciones != null && i.porciones >= 0 && i.porcionNombre?.trim()) {
    const porciones = Math.floor(i.porciones + 1e-9);
    // «Quedan 12 unidades, 12 unidades» no dice nada nuevo.
    const repite = normalizar(i.porcionNombre).trim() === unidad && Math.abs(porciones - i.stock) < 1e-9;
    if (!repite) cola = `, ${i.seCuenta ? "" : `${unosUnas(i.porcionNombre)} `}${cantidadDe(porciones, i.porcionNombre.trim())}`;
  }
  return `${i.seCuenta ? "Quedan" : "Deberían quedar"} ${cantidadDe(i.stock, unidad)}${cola}.`;
}
