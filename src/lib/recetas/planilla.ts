import type { PartesInsumo } from "../../types";
import { parsearMonto } from "../dinero";
import { costoPlato, sinCosto } from "./calculo";
import type {
  GrupoReceta,
  GuardarRecetaInput,
  InsumoReceta,
  LineaRecetaInput,
  LineaRecetaPlato,
  RecetaPlato,
} from "./tipos";

/**
 * La «Planilla de recetas» (CONTRATO-planilla-recetas, 28-nov): la receta de
 * varios platos a la vez, como la planilla de costos en papel que trae el dueño
 * al abrir un restaurante. Los platos van en columnas (los tamaños de un mismo
 * plato) y los insumos en filas; cada celda dice cuántas porciones de ese
 * insumo lleva ese plato. Vacía: ese plato no lo lleva.
 *
 * Acá vive todo lo que no es dibujar: armar las filas desde las recetas, leer
 * una celda, lo que no deja guardar, qué plato cambió, el cuerpo del `PUT` de
 * cada uno y el «puro» de cada fila. Sin React ni red. Las cuentas de plata son
 * las de `calculo.ts`.
 *
 * Una fila es un insumo en UNA parte de la receta. El mismo insumo puede ser dos
 * filas, una en cada parte, si dos platos lo llevan distinto (en uno se puede
 * quitar y en el otro no). Lo que no puede es estar dos veces en el mismo
 * plato: el backend lo rechaza, y la planilla lo dice antes.
 */

/** Hasta cuántas porciones acepta el backend en un renglón. */
export const MAX_PORCIONES = 1000;
/** Hasta cuántos renglones acepta el backend en una receta. */
export const MAX_RENGLONES = 40;
/** Hasta cuántos platos entran juntos en la planilla. */
export const MAX_PLATOS = 8;

/** Las partes, en el orden de la pantalla de la receta: lo fijo, lo que se puede quitar y las presas. */
export const PARTES: readonly GrupoReceta[] = ["FIJO", "GUARNICION", "PRESA"];

/**
 * Las porciones tecleadas, o null si no valen: más de 0, hasta 1000 y con 3
 * decimales como mucho, con coma o con punto (lo que acepta el backend). Es la
 * lectura del editor de un plato y la de cada celda de la planilla.
 */
export function porcionesValidas(texto: string | null | undefined): number | null {
  const n = parsearMonto(texto);
  if (n == null || !(n > 0) || n > MAX_PORCIONES) return null;
  if (Math.abs(Math.round(n * 1000) - n * 1000) > 1e-6) return null;
  return n;
}

/** Un insumo en una parte de la receta, con lo que lleva de él cada plato. */
export interface FilaPlanilla {
  insumoId: number;
  grupo: GrupoReceta;
  /** Lo escrito en cada plato, por su id: se puede estar tecleando «0,5». Vacío (o sin clave): ese plato no lo lleva. */
  celdas: Record<number, string>;
  /**
   * El «puro» de cada plato (sólo cuenta en la guarnición): en el modelo es de
   * cada plato. Un plato sin clave todavía no tiene el suyo: si empieza a llevar
   * el insumo, toma el de la fila.
   */
  puro: Record<number, boolean>;
  /** Lo que dice el «puro» de la fila mientras ningún plato la lleva. */
  puroFila: boolean;
}

/** Una fila por parte e insumo. */
export function claveFila(f: Pick<FilaPlanilla, "grupo" | "insumoId">): string {
  return `${f.grupo}:${f.insumoId}`;
}

/** El plato lleva ese insumo en esa parte: su celda no está vacía. */
export function lleva(f: FilaPlanilla, platoId: number): boolean {
  return (f.celdas[platoId] ?? "").trim() !== "";
}

/** Los platos que llevan la fila. */
function quienesLlevan(f: FilaPlanilla): number[] {
  return Object.keys(f.celdas)
    .map(Number)
    .filter((id) => lleva(f, id));
}

/** Una fila recién agregada: vacía en todos los platos. */
export function filaNueva(insumoId: number, grupo: GrupoReceta): FilaPlanilla {
  return { insumoId, grupo, celdas: {}, puro: {}, puroFila: false };
}

/**
 * Las filas que salen de las recetas: las del primer plato en su orden, después
 * las que suman los demás. Lo que no está en una receta queda vacío en ese plato.
 */
export function armarFilas(recetas: Pick<RecetaPlato, "platoId" | "lineas">[]): FilaPlanilla[] {
  const filas: FilaPlanilla[] = [];
  const porClave = new Map<string, FilaPlanilla>();
  for (const r of recetas) {
    for (const l of r.lineas) {
      let f = porClave.get(claveFila(l));
      if (!f) {
        f = filaNueva(l.insumoId, l.grupo);
        porClave.set(claveFila(l), f);
        filas.push(f);
      }
      f.celdas[r.platoId] = String(l.porciones);
      f.puro[r.platoId] = l.grupo === "GUARNICION" && l.puro;
    }
  }
  // Mientras ningún plato la lleve, la fila dice lo que decían todos los que la traían.
  for (const f of filas) f.puroFila = puroDeFila(f) === "si";
  return filas;
}

/** En el orden de la pantalla: lo fijo, lo que se puede quitar y las presas; dentro de cada parte, el de las filas. */
export function enOrden(filas: FilaPlanilla[]): FilaPlanilla[] {
  return PARTES.flatMap((g) => filas.filter((f) => f.grupo === g));
}

// ── El «puro» de la fila (§3.3) ─────────────────────────────────────────────

/** Lo que muestra el interruptor de la fila: «sí», «no» o «en algunos». */
export type EstadoPuro = "si" | "no" | "algunos";

/** Si todos los platos que llevan la fila coinciden, eso; si no, «en algunos». Sin ninguno, lo de la fila. */
export function puroDeFila(f: FilaPlanilla): EstadoPuro {
  const llevan = quienesLlevan(f);
  if (!llevan.length) return f.puroFila ? "si" : "no";
  const si = llevan.filter((id) => f.puro[id] === true).length;
  return si === llevan.length ? "si" : si === 0 ? "no" : "algunos";
}

/**
 * Tocar el «puro» de la fila: pasa a sí (o a no, si ya era sí) en TODOS los
 * platos que la llevan. Desde «en algunos», a sí. Los que no la llevan quedan
 * sin el suyo: si después la llevan, toman el de la fila.
 */
export function alternarPuro(f: FilaPlanilla): FilaPlanilla {
  const nuevo = puroDeFila(f) !== "si";
  return { ...f, puro: Object.fromEntries(quienesLlevan(f).map((id) => [id, nuevo])), puroFila: nuevo };
}

/**
 * Escribir en una celda. Una celda nueva (el plato no lo llevaba ni tenía su
 * propio «puro») toma el de la fila; con «en algunos», no. Un plato que ya
 * tenía el suyo lo conserva aunque se borre el número y se vuelva a escribir.
 */
export function escribirCelda(f: FilaPlanilla, platoId: number, texto: string): FilaPlanilla {
  const celdas = { ...f.celdas, [platoId]: texto };
  const empieza = !lleva(f, platoId) && texto.trim() !== "" && !(platoId in f.puro);
  if (!empieza) return { ...f, celdas };
  return { ...f, celdas, puro: { ...f.puro, [platoId]: puroDeFila(f) === "si" } };
}

// ── Lo que se manda (§3.4) ──────────────────────────────────────────────────

/**
 * Los renglones del plato como se mandan: en el orden de la planilla, con el
 * «puro» sólo en la guarnición. Se arman cuando no hay problemas (todas las
 * celdas valen); una que no valiera iría en 0 y el backend la rechazaría.
 */
export function lineasDe(filas: FilaPlanilla[], platoId: number): LineaRecetaInput[] {
  return enOrden(filas)
    .filter((f) => lleva(f, platoId))
    .map((f) => ({
      insumoId: f.insumoId,
      porciones: porcionesValidas(f.celdas[platoId]) ?? 0,
      grupo: f.grupo,
      puro: f.grupo === "GUARNICION" && f.puro[platoId] === true,
    }));
}

/**
 * El cuerpo del `PUT` de un plato: toda su receta, «Con receta». Un plato que
 * NO tenía receta y quedó sin insumos se guarda sin renglones y sin receta.
 */
export function cuerpoDe(filas: FilaPlanilla[], plato: Pick<RecetaPlato, "platoId" | "conReceta">): GuardarRecetaInput {
  const lineas = lineasDe(filas, plato.platoId);
  if (!lineas.length && !plato.conReceta) return { conReceta: false, lineas: [] };
  return { conReceta: true, lineas };
}

/** La receta para compararla: insumo, parte, porciones y «puro», sin importar el orden. */
function firma(lineas: { insumoId: number; grupo: GrupoReceta; porciones: number | string; puro: boolean }[]): string {
  return JSON.stringify(
    lineas
      .map((l) => [l.grupo, l.insumoId, l.porciones, l.grupo === "GUARNICION" && l.puro] as const)
      .sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] < b[0] ? -1 : 1)),
  );
}

/**
 * Si el plato cambió respecto de lo que se trajo (o de lo que devolvió su
 * `PUT`). El orden no cuenta: las filas siguen al primer plato, y el segundo no
 * cambió por eso. Un número que no vale es un cambio (y un problema).
 */
export function cambio(filas: FilaPlanilla[], original: Pick<RecetaPlato, "platoId" | "lineas">): boolean {
  const ahora = filas
    .filter((f) => lleva(f, original.platoId))
    .map((f) => {
      const texto = f.celdas[original.platoId] ?? "";
      return {
        insumoId: f.insumoId,
        grupo: f.grupo,
        porciones: porcionesValidas(texto) ?? texto.trim(),
        puro: f.puro[original.platoId] === true,
      };
    });
  return firma(ahora) !== firma(original.lineas);
}

/** Los platos que cambiaron, en el orden de las columnas: los únicos que se guardan. */
export function cambiados<T extends Pick<RecetaPlato, "platoId" | "lineas">>(filas: FilaPlanilla[], recetas: T[]): T[] {
  return recetas.filter((r) => cambio(filas, r));
}

// ── Lo que no se puede guardar (§3.2) ───────────────────────────────────────

/** Algo que impide guardar, de un plato. La frase la arma `textoProblema` (recetas/textos.ts). */
export type ProblemaPlanilla =
  /** Un número que no vale en una celda. */
  | { tipo: "numero"; platoId: number; insumoId: number; grupo: GrupoReceta }
  /** Un insumo dado de baja (o sin su rinde completo) que sigue con número en el plato. */
  | { tipo: "fuera"; platoId: number; insumoId: number }
  /** El mismo insumo en dos partes del plato. */
  | { tipo: "dosVeces"; platoId: number; insumoId: number }
  /** Dos insumos con presas en el plato. */
  | { tipo: "presas"; platoId: number }
  /** Más renglones de los que acepta el backend. */
  | { tipo: "muchos"; platoId: number }
  /** Un plato que ya era «Con receta» y quedó sin ningún insumo. */
  | { tipo: "sinInsumos"; platoId: number };

/**
 * Lo que no deja guardar, plato por plato y en el orden de las columnas. Se
 * mira en todos los platos de la planilla: un insumo dado de baja en uno que no
 * se tocó también se dice (como en el editor: hay que sacarlo para guardar).
 */
export function problemasDe(
  filas: FilaPlanilla[],
  recetas: Pick<RecetaPlato, "platoId" | "conReceta">[],
  vigente: (insumoId: number) => boolean,
): ProblemaPlanilla[] {
  const problemas: ProblemaPlanilla[] = [];
  const ordenadas = enOrden(filas);
  for (const { platoId, conReceta } of recetas) {
    const suyas = ordenadas.filter((f) => lleva(f, platoId));
    for (const f of suyas) {
      if (porcionesValidas(f.celdas[platoId]) == null) {
        problemas.push({ tipo: "numero", platoId, insumoId: f.insumoId, grupo: f.grupo });
      }
    }
    const ids = suyas.map((f) => f.insumoId);
    const distintos = [...new Set(ids)];
    for (const insumoId of distintos) {
      if (!vigente(insumoId)) problemas.push({ tipo: "fuera", platoId, insumoId });
    }
    for (const insumoId of distintos) {
      if (ids.filter((id) => id === insumoId).length > 1) problemas.push({ tipo: "dosVeces", platoId, insumoId });
    }
    if (suyas.filter((f) => f.grupo === "PRESA").length > 1) problemas.push({ tipo: "presas", platoId });
    if (suyas.length > MAX_RENGLONES) problemas.push({ tipo: "muchos", platoId });
    if (!suyas.length && conReceta) problemas.push({ tipo: "sinInsumos", platoId });
  }
  return problemas;
}

// ── Lo que se sabe de cada insumo y lo que cuesta cada plato ────────────────

/** Un insumo de la planilla: de la lista de insumos o, si ya no está (dado de baja), de la receta que lo trae. */
export interface InsumoDePlanilla {
  nombre: string;
  /** Cómo se llama lo que sirve, en singular («porción» si no se dijo). */
  porcionNombre: string;
  /** Null sin `costos.ver` o sin compras. */
  costoPorcion: number | null;
  /** Está entre los insumos que se pueden usar: vigente y con su rinde completo. */
  vigente: boolean;
  unidad: string | null;
  rindeCantidad: number | null;
  rindePorciones: number | null;
  partes: PartesInsumo | null;
}

/** Los insumos de la planilla por id: los de la lista y los que traen las recetas (con el criterio del editor). */
export function insumosDePlanilla(
  insumos: InsumoReceta[],
  recetas: Pick<RecetaPlato, "lineas">[],
): Map<number, InsumoDePlanilla> {
  const deLista = new Map(insumos.map((i) => [i.id, i]));
  const deReceta = new Map<number, LineaRecetaPlato>();
  for (const r of recetas) for (const l of r.lineas) if (!deReceta.has(l.insumoId)) deReceta.set(l.insumoId, l);
  const ids = new Set([...deLista.keys(), ...deReceta.keys()]);
  return new Map(
    [...ids].map((id): [number, InsumoDePlanilla] => {
      const i = deLista.get(id);
      const l = deReceta.get(id);
      return [
        id,
        {
          nombre: i?.nombre ?? l?.nombre ?? `Insumo ${id}`,
          porcionNombre: (i?.porcionNombre ?? l?.porcionNombre ?? "").trim() || "porción",
          costoPorcion: i ? i.costoPorcion : (l?.costoPorcion ?? null),
          vigente: !!i && i.configurado,
          unidad: i?.unidad ?? l?.unidad ?? null,
          rindeCantidad: i?.rindeCantidad ?? l?.rindeCantidad ?? null,
          rindePorciones: i?.rindePorciones ?? l?.rindePorciones ?? null,
          partes: i?.partes ?? l?.partes ?? null,
        },
      ];
    }),
  );
}

/**
 * Lo que cuesta el plato con lo que tiene escrito: `costoPlato` de sus renglones
 * (lo que no vale cuenta 0, como en el editor) y si algún insumo todavía no
 * tiene costo («Costo incompleto»).
 */
export function cuentaDelPlato(
  filas: FilaPlanilla[],
  platoId: number,
  insumos: Map<number, InsumoDePlanilla>,
): { costo: number; incompleto: boolean } {
  const renglones = filas
    .filter((f) => lleva(f, platoId))
    .map((f) => ({
      nombre: insumos.get(f.insumoId)?.nombre ?? `Insumo ${f.insumoId}`,
      porciones: porcionesValidas(f.celdas[platoId]) ?? 0,
      costoPorcion: insumos.get(f.insumoId)?.costoPorcion ?? null,
    }));
  return { costo: costoPlato(renglones), incompleto: sinCosto(renglones).length > 0 };
}
