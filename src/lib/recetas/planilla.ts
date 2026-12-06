import type { PartesInsumo } from "../../types";
import { costoParaLlevar, costoPlato, estaConfigurado, sinCosto, soloEmpaques, vaPorCantidad } from "./calculo";
import {
  MAX_PORCIONES,
  cambiarDeUnidad,
  cantidadValida,
  deBase,
  medidaDeTexto,
  porcionesValidas,
  unidadParaMostrar,
} from "./medida";
import type { InsumoMedible, Recuerdo, UnidadMedidaRenglon } from "./medida";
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
 * plato: el backend lo rechaza, y la planilla lo dice antes. La excepción
 * (5-dic): puede ir en el plato y además en «Sólo para llevar» (un sachet
 * siempre y otro más al llevarlo).
 *
 * Desde el 29-nov (CONTRATO-produccion-mermas §2.3) cada fila tiene su unidad,
 * que vale para todas sus celdas: porciones del insumo, como siempre, o una
 * unidad exacta (gramos, kg, ml, litros, unidades); cambiarla convierte las
 * celdas. Los platos que llevan un insumo por porciones y los que lo llevan por
 * cantidad van en filas distintas del mismo insumo.
 */

// Las porciones de una celda se leen como en el editor de un plato: viven en
// `medida.ts` y se siguen ofreciendo desde acá.
export { MAX_PORCIONES, porcionesValidas };
/** Hasta cuántos renglones acepta el backend en una receta. */
export const MAX_RENGLONES = 40;
/** Hasta cuántos platos entran juntos en la planilla. */
export const MAX_PLATOS = 8;

/**
 * Las partes, en el orden de la pantalla de la receta: lo fijo, lo que se puede
 * quitar, las presas y lo que va sólo para llevar.
 */
export const PARTES: readonly GrupoReceta[] = ["FIJO", "GUARNICION", "PRESA", "LLEVAR"];

/** Un insumo en una parte de la receta, con lo que lleva de él cada plato. */
export interface FilaPlanilla {
  /**
   * Quién es la fila, para dibujarla y cambiarla: la parte y el insumo (y
   * «cantidad», la del mismo insumo por cantidad). No cambia con la unidad.
   */
  clave: string;
  insumoId: number;
  grupo: GrupoReceta;
  /** En qué están escritas todas sus celdas: porciones del insumo o una unidad exacta. Las presas, en porciones. */
  unidad: UnidadMedidaRenglon;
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
  /** Lo escrito en cada unidad, por plato: al volver a una unidad sin tocar el número, vuelve lo que se escribió. */
  recuerdos?: Record<number, Recuerdo>;
}

/** La fila va en una unidad exacta: sus celdas se mandan en `cantidad`. */
const porCantidad = (f: Pick<FilaPlanilla, "unidad">) => f.unidad !== "PORCION";

/** Una fila por parte e insumo (y otra, si hace falta, del mismo insumo por cantidad). */
export function claveFila(f: Pick<FilaPlanilla, "clave">): string {
  return f.clave;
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

/**
 * Una fila recién agregada: vacía en todos los platos, en la unidad con que
 * entra el insumo (por porciones si tiene rinde; si no, en su unidad exacta).
 */
export function filaNueva(insumoId: number, grupo: GrupoReceta, unidad: UnidadMedidaRenglon = "PORCION"): FilaPlanilla {
  return { clave: `${grupo}:${insumoId}`, insumoId, grupo, unidad, celdas: {}, puro: {}, puroFila: false };
}

/**
 * Las filas que salen de las recetas: las del primer plato en su orden, después
 * las que suman los demás. Lo que no está en una receta queda vacío en ese plato.
 *
 * Un insumo que unos platos llevan por porciones y otros por cantidad son dos
 * filas. La fila por cantidad va en gramos (o mililitros) si todos los platos
 * llevan menos de un kilo (o de un litro); si no, en la unidad base.
 */
export function armarFilas(recetas: Pick<RecetaPlato, "platoId" | "lineas">[]): FilaPlanilla[] {
  const filas: FilaPlanilla[] = [];
  const porClave = new Map<string, FilaPlanilla>();
  /** Lo que lleva cada plato de una fila por cantidad, en la base, y el insumo (para elegir su unidad al final). */
  const enBase = new Map<FilaPlanilla, { insumo: InsumoMedible; cantidades: [number, number][] }>();
  for (const r of recetas) {
    for (const l of r.lineas) {
      const exacta = vaPorCantidad(l);
      const clave = `${l.grupo}:${l.insumoId}${exacta ? ":cantidad" : ""}`;
      let f = porClave.get(clave);
      if (!f) {
        f = { ...filaNueva(l.insumoId, l.grupo, exacta ? "BASE" : "PORCION"), clave };
        porClave.set(clave, f);
        filas.push(f);
      }
      if (exacta) {
        const fila = enBase.get(f) ?? { insumo: l, cantidades: [] };
        fila.cantidades.push([r.platoId, l.cantidad!]);
        enBase.set(f, fila);
      } else {
        f.celdas[r.platoId] = String(l.porciones ?? "");
      }
      f.puro[r.platoId] = l.grupo === "GUARNICION" && l.puro;
    }
  }
  for (const [f, { insumo, cantidades }] of enBase) {
    f.unidad = unidadParaMostrar(Math.min(...cantidades.map(([, c]) => c)), insumo);
    for (const [platoId, c] of cantidades) f.celdas[platoId] = String(deBase(c, f.unidad, insumo));
  }
  // Mientras ningún plato la lleve, la fila dice lo que decían todos los que la traían.
  for (const f of filas) f.puroFila = puroDeFila(f) === "si";
  return filas;
}

/**
 * Cambiar la unidad de la fila: CONVIERTE todas sus celdas (3 platos ↔ 250 g),
 * con el recuerdo de cada plato para volver sin perder (1 plato → 83 g → 1
 * plato). Lo vacío queda vacío.
 */
export function cambiarUnidadDeFila(f: FilaPlanilla, unidad: UnidadMedidaRenglon, insumo: InsumoMedible): FilaPlanilla {
  if (unidad === f.unidad) return f;
  const celdas: Record<number, string> = {};
  const recuerdos: Record<number, Recuerdo> = {};
  for (const [id, texto] of Object.entries(f.celdas)) {
    const platoId = Number(id);
    const cambio = cambiarDeUnidad(texto, f.unidad, unidad, insumo, f.recuerdos?.[platoId]);
    celdas[platoId] = cambio.texto;
    recuerdos[platoId] = cambio.recuerdo;
  }
  return { ...f, unidad, celdas, recuerdos };
}

/** En el orden de la pantalla: lo fijo, lo que se puede quitar, las presas y lo de llevar; dentro de cada parte, el de las filas. */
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
 * «puro» sólo en la guarnición, y `porciones` o `cantidad` (en la unidad base)
 * según la unidad de la fila. Se arman cuando no hay problemas (todas las
 * celdas valen); una que no valiera iría en 0 y el backend la rechazaría.
 */
export function lineasDe(filas: FilaPlanilla[], platoId: number): LineaRecetaInput[] {
  return enOrden(filas)
    .filter((f) => lleva(f, platoId))
    .map((f) => ({
      insumoId: f.insumoId,
      ...(medidaDeTexto(f.celdas[platoId], f.unidad) ?? (porCantidad(f) ? { cantidad: 0 } : { porciones: 0 })),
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

/** Cómo va un renglón para compararlo: en porciones («P») o en cantidad («C», en la base), con el número (o lo escrito, si no vale). */
type MedidaFirma = readonly ["P" | "C", number | string];

/** La receta para compararla: insumo, parte, medida y «puro», sin importar el orden. */
function firma(lineas: { insumoId: number; grupo: GrupoReceta; medida: MedidaFirma; puro: boolean }[]): string {
  return JSON.stringify(
    lineas.map((l) => JSON.stringify([l.grupo, l.insumoId, ...l.medida, l.grupo === "GUARNICION" && l.puro])).sort(),
  );
}

/**
 * Si el plato cambió respecto de lo que se trajo (o de lo que devolvió su
 * `PUT`). El orden no cuenta: las filas siguen al primer plato, y el segundo no
 * cambió por eso. Un número que no vale es un cambio (y un problema). Pasar la
 * fila de gramos a kilos no cambia nada; de porciones a gramos, sí (se manda
 * otra cosa).
 */
export function cambio(filas: FilaPlanilla[], original: Pick<RecetaPlato, "platoId" | "lineas">): boolean {
  const ahora = filas
    .filter((f) => lleva(f, original.platoId))
    .map((f) => {
      const texto = f.celdas[original.platoId] ?? "";
      const medida: MedidaFirma = porCantidad(f)
        ? ["C", cantidadValida(texto, f.unidad) ?? `${f.unidad}:${texto.trim()}`]
        : ["P", porcionesValidas(texto) ?? texto.trim()];
      return { insumoId: f.insumoId, grupo: f.grupo, medida, puro: f.puro[original.platoId] === true };
    });
  const antes = original.lineas.map((l) => ({
    insumoId: l.insumoId,
    grupo: l.grupo,
    medida: (vaPorCantidad(l) ? ["C", l.cantidad!] : ["P", l.porciones ?? ""]) as MedidaFirma,
    puro: l.puro,
  }));
  return firma(ahora) !== firma(antes);
}

/** Los platos que cambiaron, en el orden de las columnas: los únicos que se guardan. */
export function cambiados<T extends Pick<RecetaPlato, "platoId" | "lineas">>(filas: FilaPlanilla[], recetas: T[]): T[] {
  return recetas.filter((r) => cambio(filas, r));
}

// ── Lo que no se puede guardar (§3.2) ───────────────────────────────────────

/** Algo que impide guardar, de un plato. La frase la arma `textoProblema` (recetas/textos.ts). */
export type ProblemaPlanilla =
  /**
   * Un número que no vale en una celda. `unidad`, sólo en una fila por cantidad
   * (gramos, kg…): la frase dice qué vale ahí.
   */
  | { tipo: "numero"; platoId: number; insumoId: number; grupo: GrupoReceta; unidad?: "CHICA" | "BASE" }
  /** Un insumo dado de baja (o, por porciones, sin su rinde completo) que sigue con número en el plato. */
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
 *
 * `vigente` dice si un insumo se puede usar: `porCantidad` es que el plato lo
 * lleva sólo en filas por cantidad (le alcanza con estar entre los insumos);
 * por porciones, además, tiene que tener su rinde completo.
 */
export function problemasDe(
  filas: FilaPlanilla[],
  recetas: Pick<RecetaPlato, "platoId" | "conReceta">[],
  vigente: (insumoId: number, porCantidad: boolean) => boolean,
): ProblemaPlanilla[] {
  const problemas: ProblemaPlanilla[] = [];
  const ordenadas = enOrden(filas);
  for (const { platoId, conReceta } of recetas) {
    const suyas = ordenadas.filter((f) => lleva(f, platoId));
    for (const f of suyas) {
      if (f.unidad === "PORCION") {
        if (porcionesValidas(f.celdas[platoId]) == null) {
          problemas.push({ tipo: "numero", platoId, insumoId: f.insumoId, grupo: f.grupo });
        }
      } else if (cantidadValida(f.celdas[platoId], f.unidad) == null) {
        problemas.push({ tipo: "numero", platoId, insumoId: f.insumoId, grupo: f.grupo, unidad: f.unidad });
      }
    }
    const distintos = [...new Set(suyas.map((f) => f.insumoId))];
    for (const insumoId of distintos) {
      const soloPorCantidad = suyas.every((f) => f.insumoId !== insumoId || porCantidad(f));
      if (!vigente(insumoId, soloPorCantidad)) problemas.push({ tipo: "fuera", platoId, insumoId });
    }
    for (const insumoId of distintos) {
      const veces = (llevar: boolean) =>
        suyas.filter((f) => f.insumoId === insumoId && (f.grupo === "LLEVAR") === llevar).length;
      if (veces(false) > 1 || veces(true) > 1) problemas.push({ tipo: "dosVeces", platoId, insumoId });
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
  /** Lo que cuesta su unidad base (un renglón por cantidad). Null sin `costos.ver` o sin compras. */
  costoBase: number | null;
  /** Está entre los insumos que se pueden usar por porciones: vigente y con su rinde completo. */
  vigente: boolean;
  /** Está entre los insumos vigentes: se puede usar por cantidad aunque no tenga rinde. */
  enLista: boolean;
  /** Tiene su rinde completo: se puede escribir en porciones. */
  configurado: boolean;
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
      const rindeCantidad = i?.rindeCantidad ?? l?.rindeCantidad ?? null;
      const rindePorciones = i?.rindePorciones ?? l?.rindePorciones ?? null;
      return [
        id,
        {
          nombre: i?.nombre ?? l?.nombre ?? `Insumo ${id}`,
          porcionNombre: (i?.porcionNombre ?? l?.porcionNombre ?? "").trim() || "porción",
          costoPorcion: i ? i.costoPorcion : (l?.costoPorcion ?? null),
          costoBase: i ? (i.costoBase ?? null) : (l?.costoBase ?? null),
          vigente: !!i && i.configurado,
          enLista: !!i,
          configurado: i ? i.configurado : estaConfigurado({ rindeCantidad, rindePorciones, porcionNombre: l?.porcionNombre }),
          unidad: i?.unidad ?? l?.unidad ?? null,
          rindeCantidad,
          rindePorciones,
          partes: i?.partes ?? l?.partes ?? null,
        },
      ];
    }),
  );
}

/**
 * Lo que cuesta el plato con lo que tiene escrito: `costoPlato` de sus renglones
 * (lo que no vale cuenta 0, como en el editor) y si algún insumo todavía no
 * tiene costo («Costo incompleto»). Una fila por cantidad cuesta lo de su
 * unidad base por la cantidad. Un plato que sólo lleva empaques cuesta lo que
 * dice su ficha (`costoFicha`).
 */
export function cuentaDelPlato(
  filas: FilaPlanilla[],
  platoId: number,
  insumos: Map<number, InsumoDePlanilla>,
  costoFicha?: number | null,
): { costo: number; incompleto: boolean } {
  const renglones = renglonesDelPlato(filas, platoId, insumos);
  // El total es el del plato en mesa: `costoPlato` deja afuera los renglones de «Sólo para llevar».
  const aMano = costoFicha != null && soloEmpaques(renglones);
  return { costo: aMano ? costoFicha : costoPlato(renglones), incompleto: sinCosto(renglones).length > 0 };
}

/**
 * Lo que suman los empaques de «Sólo para llevar» del plato (el «+ Bs» de la
 * fila «Para llevar» de la planilla). Null si el plato no lleva ninguno.
 */
export function costoLlevarDelPlato(
  filas: FilaPlanilla[],
  platoId: number,
  insumos: Map<number, InsumoDePlanilla>,
): number | null {
  return costoParaLlevar(renglonesDelPlato(filas, platoId, insumos));
}

/** Los renglones del plato para las cuentas de plata: lo que no vale cuenta 0, como en el editor. */
function renglonesDelPlato(filas: FilaPlanilla[], platoId: number, insumos: Map<number, InsumoDePlanilla>) {
  return filas
    .filter((f) => lleva(f, platoId))
    .map((f) => {
      const i = insumos.get(f.insumoId);
      const texto = f.celdas[platoId];
      return {
        nombre: i?.nombre ?? `Insumo ${f.insumoId}`,
        grupo: f.grupo,
        porciones: porCantidad(f) ? null : (porcionesValidas(texto) ?? 0),
        cantidad: porCantidad(f) ? (cantidadValida(texto, f.unidad) ?? 0) : null,
        costoPorcion: i?.costoPorcion ?? null,
        costoBase: i?.costoBase ?? null,
      };
    });
}
