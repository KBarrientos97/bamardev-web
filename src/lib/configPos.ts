import type { SesionNegocio } from "../types";
import { tienePermiso } from "./permisos";
import { normalizar } from "./texto";

/**
 * Cómo se ve y cómo cobra el punto de venta (Configuración › Punto de venta,
 * 16-nov). El dueño vio otra caja que deja elegir esto y lo pidió TODO
 * configurable, sin tocar lo de hoy: los valores de fábrica dejan el POS
 * exactamente como estaba.
 *
 * Viaja en la sesión (`negocio.pos`, en el login y en `/licencia/estado`, igual
 * que `usaAgregados`) y se cambia con `PATCH /pos/config`. Una sesión guardada
 * antes, o un backend que todavía no lo manda, no lo trae: ahí vale lo de
 * fábrica. Todo el POS lo lee por `configPosDe` y no del campo crudo, así un
 * dato raro (un valor que el backend sumó después, un `null`) nunca deja la
 * caja a medio dibujar.
 *
 * Desde el 18-nov hay dos capas (CONTRATO-pos-por-cajero R1–R4): la del
 * negocio, que fija el dueño, y encima lo PROPIO de cada cajero (`MiConfigPos`,
 * `PATCH /pos/config/mia`). La sesión ya trae la mezcla de las dos —la
 * configuración efectiva de quien entró—, así que el POS la sigue leyendo igual
 * que antes y un cajero que nunca tocó nada ve lo del negocio.
 */

/** Cómo se ven los productos: en tarjetas (lo de siempre) o una columna por categoría. */
export type VistaPos = "TARJETAS" | "COLUMNAS";
/** Dónde se cobra: en la pantalla de cobro (lo de siempre) o al lado de los productos. */
export type CobroPos = "APARTE" | "EN_VENTA";

/**
 * Qué pasa al tocar un plato con receta en el punto de venta
 * (CONTRATO-plato-por-plato §3): entra directo, pregunta la presa (lo de antes
 * con «Preguntar la presa» prendido) o abre la hoja de presa y guarnición.
 */
export type AlTocarPlato = "DIRECTO" | "PRESA" | "HOJA";
const AL_TOCAR_PLATO: readonly AlTocarPlato[] = ["DIRECTO", "PRESA", "HOJA"];

export interface ConfigPos {
  vista: VistaPos;
  cobro: CobroPos;
  /** El ícono de cada producto en las tarjetas y en las filas. */
  iconos: boolean;
  /** La fila de chips de categoría arriba del catálogo. El buscador queda siempre. */
  filtros: boolean;
  /** Ids de categoría en el orden elegido; vacío = el orden en que llegan. */
  ordenCategorias: number[];
  /**
   * Configuración › Caja (17-nov): si al abrir y al cerrar el turno se ofrece
   * contar el efectivo billete por billete. De fábrica sí, como siempre: un
   * local que cobra sólo con QR o que no cuenta el cajón al abrir lo apaga.
   */
  billetesAlAbrir: boolean;
  billetesAlCerrar: boolean;
  /**
   * Delivery full (18-nov): al registrar un pedido de Yango o PedidosYa se abre
   * su ticket para imprimirlo. Apagado (lo de fábrica), se registra y listo.
   */
  imprimirPlataformas: boolean;
  /**
   * Delivery full (18-nov): lo que el repartidor cobra en efectivo queda en su
   * poder hasta que la caja lo recibe, y la caja no cierra con plata sin
   * recibir. La rendición lo lee de la respuesta del backend (`activa`), no de acá.
   */
  rendirRepartidores: boolean;
  /**
   * Punto de venta rápido (1-dic): frases cortas del negocio («Extra ají»,
   * «Sin sal») que el cajero toca en vez de escribir la nota de una línea.
   * Escriben en esa misma nota, así que salen en la comanda y en el recibo y no
   * tocan el stock. Vacía de fábrica: sin frases, la línea es la de siempre.
   * Siempre pasa por `limpiarNotasRapidas`.
   */
  notasRapidas: string[];
  /**
   * Configuración › Punto de venta › «Al tocar un plato» (9-dic). De fábrica
   * entra directo; el backend lo deja en lo que el negocio ya tenía (el viejo
   * «Preguntar la presa» prendido pasa a PRESA), así nadie ve un cambio al
   * actualizar. Si un backend todavía no lo manda se deduce de
   * `negocio.recetas.elegirPresa` (`alTocarDeLaSesion`).
   */
  alTocarPlato: AlTocarPlato;
  /**
   * Configuración › Punto de venta › «Impresión» (Kevin, 11-dic): si al cobrar
   * el papel sale solo. Es sólo una capa del cajero: el negocio no tiene este
   * ajuste (decide en «Ticket y recibo» qué sale, `alCobrar`) y su valor es
   * siempre `true`. `false` = a este cajero no le sale nada solo; imprime a
   * mano desde el recibo. No toca `impresionDirecta`: eso dice CÓMO sale el
   * papel (en una Sunmi, sin el diálogo del navegador), no CUÁNDO.
   */
  imprimirAlCobrar: boolean;
}

/** Lo que dice la sesión de las recetas cuando el backend no manda `alTocarPlato`: preguntar la presa, o directo. */
export function alTocarDeLaSesion(recetas: { elegirPresa?: boolean } | null | undefined): AlTocarPlato {
  return recetas?.elegirPresa === true ? "PRESA" : "DIRECTO";
}

/*
 * Mesa o para llevar NO es un ajuste (decisión del dueño, 16-nov): «se queda
 * tal cual está trabajándose hoy en día, es muy práctico». Cada línea del local
 * nace en mesa y el carrito tiene sus «Todo en mesa / Todo para llevar» y el
 * chip de cada línea, en los dos modos de cobro.
 */

/** Lo de fábrica: el POS de siempre. Nadie lo modifica: `normalizarConfigPos` devuelve copias. */
export const CONFIG_POS_DE_SIEMPRE: Readonly<ConfigPos> = {
  vista: "TARJETAS",
  cobro: "APARTE",
  iconos: true,
  filtros: true,
  ordenCategorias: [],
  billetesAlAbrir: true,
  billetesAlCerrar: true,
  imprimirPlataformas: false,
  rendirRepartidores: false,
  notasRapidas: [],
  alTocarPlato: "DIRECTO",
  imprimirAlCobrar: true,
};

/**
 * Lee lo que vino de la red (o de la sesión guardada) campo por campo: lo que
 * falta o no se entiende vale lo de fábrica, y lo demás se respeta. Un campo
 * roto no tira abajo a los otros: si mañana el backend manda una vista nueva
 * que esta versión no conoce, el cobro elegido sigue valiendo.
 */
export function normalizarConfigPos(crudo: unknown, alTocarSinDato: AlTocarPlato = "DIRECTO"): ConfigPos {
  const d = CONFIG_POS_DE_SIEMPRE;
  if (!crudo || typeof crudo !== "object") return { ...d, ordenCategorias: [], notasRapidas: [], alTocarPlato: alTocarSinDato };
  const c = crudo as Record<string, unknown>;
  return {
    vista: c.vista === "COLUMNAS" || c.vista === "TARJETAS" ? c.vista : d.vista,
    cobro: c.cobro === "EN_VENTA" || c.cobro === "APARTE" ? c.cobro : d.cobro,
    iconos: typeof c.iconos === "boolean" ? c.iconos : d.iconos,
    filtros: typeof c.filtros === "boolean" ? c.filtros : d.filtros,
    ordenCategorias: Array.isArray(c.ordenCategorias)
      ? // Sin repetidos ni basura: un id que aparece dos veces no puede ocupar dos lugares.
        [...new Set(c.ordenCategorias.filter((x): x is number => Number.isInteger(x)))]
      : [],
    billetesAlAbrir: typeof c.billetesAlAbrir === "boolean" ? c.billetesAlAbrir : d.billetesAlAbrir,
    billetesAlCerrar: typeof c.billetesAlCerrar === "boolean" ? c.billetesAlCerrar : d.billetesAlCerrar,
    // Un `pos` de antes de estos dos ajustes no los trae: apagados, como siempre.
    imprimirPlataformas: c.imprimirPlataformas === true,
    rendirRepartidores: c.rendirRepartidores === true,
    // Un `pos` de antes no la trae: sin frases, la nota de la línea es la de siempre.
    notasRapidas: limpiarNotasRapidas(c.notasRapidas),
    // Lo que no sea uno de los tres (o no venga) vale lo deducido de la sesión:
    // sin eso, un backend viejo dejaría en «directo» a quien tenía la presa prendida.
    alTocarPlato: AL_TOCAR_PLATO.find((v) => v === c.alTocarPlato) ?? alTocarSinDato,
    // Sólo un `false` explícito apaga la impresión (Kevin, 11-dic): un backend
    // viejo o un `null` dejan el papel saliendo como lo eligió el negocio.
    imprimirAlCobrar: c.imprimirAlCobrar !== false,
  };
}

/**
 * Si el rubro tiene punto de venta configurable. Sólo el restaurante: la
 * pantalla para cambiarlo existe sólo ahí (`config_pos` y `mi_pos`, ver
 * permisos.ts).
 */
export function rubroConConfigPos(tipoNegocio: string | null | undefined): boolean {
  return tipoNegocio === "RESTAURANTE";
}

/**
 * Si el rubro acomoda sus categorías arrastrándolas en el punto de venta. El
 * restaurante (18-nov) y el billar (Kevin, 17-dic): de todo lo configurable, el
 * billar tiene sólo esto.
 */
export function rubroOrdenaCategorias(tipoNegocio: string | null | undefined): boolean {
  return rubroConConfigPos(tipoNegocio) || tipoNegocio === "BILLAR";
}

/**
 * La configuración del punto de venta de ESTE negocio, lista para usar.
 *
 * Sólo el restaurante la tiene (`rubroConConfigPos`). Si un backend la mandara
 * en otro rubro (un negocio que cambió de rubro después de elegir algo), el POS
 * sigue siendo el de siempre: la farmacia arma su catálogo aparte y el salón de
 * belleza cobra con sus propinas y sus vales, y ninguno de los dos pidió esto.
 *
 * El billar lee de ahí nada más que el orden de las categorías
 * (`rubroOrdenaCategorias`); todo lo demás, lo de fábrica.
 */
export function configPosDe(negocio: Pick<SesionNegocio, "pos" | "tipoNegocio" | "recetas"> | null | undefined): ConfigPos {
  if (!rubroOrdenaCategorias(negocio?.tipoNegocio)) return normalizarConfigPos(null);
  if (!rubroConConfigPos(negocio?.tipoNegocio)) {
    return { ...normalizarConfigPos(null), ordenCategorias: normalizarConfigPos(negocio?.pos).ordenCategorias };
  }
  return normalizarConfigPos(negocio?.pos, alTocarDeLaSesion(negocio?.recetas));
}

// ── Lo propio de cada cajero (18-nov) ─────────────────────────────────────

/**
 * Lo que cada cajero puede cambiar PARA ÉL (R3), en el orden fijo en que lo
 * manda el backend en `propios`. «Controlar la plata de los repartidores» no
 * está a propósito: es un control de plata sobre la caja, no una comodidad (si
 * cada cajero lo apagara, el cierre no cuadraría). Los billetes de Configuración
 * › Caja, tampoco: los dos quedan del negocio, sólo el dueño. Ni las notas
 * rápidas (1-dic): son las frases del local, una sola lista para todas las cajas.
 * «Al tocar un plato» (9-dic) sí es del cajero: es la comodidad de su caja.
 * «Imprimir al cobrar» (Kevin, 11-dic) también: si no quiere papel, no lo quiere.
 */
export const CAMPOS_PROPIOS = [
  "vista",
  "cobro",
  "iconos",
  "filtros",
  "ordenCategorias",
  "imprimirPlataformas",
  "alTocarPlato",
  "imprimirAlCobrar",
] as const;
export type CampoPropio = (typeof CAMPOS_PROPIOS)[number];

/**
 * Lo que se manda a `PATCH /pos/config/mia`. Por campo: ausente no se toca, un
 * valor queda propio (`ordenCategorias: []` también: «mi orden es el de
 * siempre») y `null` lo vuelve a lo que eligió el negocio.
 */
export type CambiosMiConfigPos = { [K in CampoPropio]?: ConfigPos[K] | null };

/** `GET /pos/config/mia`: lo que ve este usuario y qué parte es suya. */
export interface MiConfigPos {
  /** La configuración efectiva: lo del negocio con lo propio encima. */
  config: ConfigPos;
  /** Lo que este usuario cambió para él (vacío: ve todo como lo eligió el negocio). */
  propios: CampoPropio[];
  /** Tiene `negocio.configurar`: no tiene capa propia, lo suyo es lo del negocio. */
  esDelNegocio: boolean;
  /**
   * El servidor mandó `imprimirAlCobrar` en `config`. Un backend de antes no lo
   * conoce y guardarlo daría 400: la pantalla esconde el interruptor.
   */
  conImprimirAlCobrar: boolean;
}

/** Lee la respuesta de `/pos/config/mia` como `normalizarConfigPos`: lo que no se entiende no rompe nada. */
export function normalizarMiConfigPos(crudo: unknown, alTocarSinDato: AlTocarPlato = "DIRECTO"): MiConfigPos {
  const c = crudo && typeof crudo === "object" ? (crudo as Record<string, unknown>) : {};
  const esDelNegocio = c.esDelNegocio === true;
  const lista = Array.isArray(c.propios) ? c.propios : [];
  return {
    config: normalizarConfigPos(c.config, alTocarSinDato),
    // En el orden fijo y sin lo que esta versión no conoce: un campo que el
    // backend sume mañana no aparece como «tuyo» en una pantalla que no lo muestra.
    propios: esDelNegocio ? [] : CAMPOS_PROPIOS.filter((campo) => lista.includes(campo)),
    esDelNegocio,
    conImprimirAlCobrar:
      !esDelNegocio &&
      !!c.config &&
      typeof c.config === "object" &&
      typeof (c.config as Record<string, unknown>).imprimirAlCobrar === "boolean",
  };
}

/**
 * Si lo que este usuario cambia del punto de venta es lo de TODO el negocio
 * (R2): quien tiene `negocio.configurar` (el dueño) no tiene capa propia, y lo
 * que toca —en Configuración o arrastrando una categoría en el POS— va a
 * `PATCH /pos/config`; así nunca ve en su POS algo distinto de lo que dice su
 * Configuración. Los demás escriben SIEMPRE en lo suyo (`/pos/config/mia`).
 *
 * Es la única regla: todo lo que guarda el punto de venta pregunta acá.
 */
export function configuraElNegocio(usuario: Parameters<typeof tienePermiso>[0]): boolean {
  return tienePermiso(usuario, "negocio.configurar");
}

/** Si dos órdenes de categorías dicen lo mismo (un arrastre que volvió a su lugar no se guarda). */
export function mismoOrden(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/** Si dos configuraciones dicen lo mismo (para no reescribir la sesión en cada chequeo). */
export function mismaConfigPos(a: ConfigPos, b: ConfigPos): boolean {
  return (
    a.vista === b.vista &&
    a.cobro === b.cobro &&
    a.iconos === b.iconos &&
    a.filtros === b.filtros &&
    a.billetesAlAbrir === b.billetesAlAbrir &&
    a.billetesAlCerrar === b.billetesAlCerrar &&
    a.imprimirPlataformas === b.imprimirPlataformas &&
    a.rendirRepartidores === b.rendirRepartidores &&
    a.alTocarPlato === b.alTocarPlato &&
    a.imprimirAlCobrar === b.imprimirAlCobrar &&
    a.ordenCategorias.length === b.ordenCategorias.length &&
    a.ordenCategorias.every((id, i) => id === b.ordenCategorias[i]) &&
    // Las frases en el mismo orden: es el orden en que el POS las dibuja.
    a.notasRapidas.length === b.notasRapidas.length &&
    a.notasRapidas.every((frase, i) => frase === b.notasRapidas[i])
  );
}

/**
 * Las categorías en el orden que eligió el dueño. Las que no están en la lista
 * (una categoría nueva, creada después de ordenar) van después, en el orden en
 * que llegan: así aparecen igual, sin que nadie tenga que volver a ordenar. Lo
 * de la lista que ya no existe (una categoría borrada) no deja hueco.
 *
 * Sin orden elegido devuelve el MISMO arreglo: el POS de siempre ni se entera.
 */
export function ordenarCategorias<T extends { id: number }>(categorias: T[], orden: readonly number[]): T[] {
  if (orden.length === 0) return categorias;
  const posicion = new Map(orden.map((id, i) => [id, i]));
  // `sort` es estable: las que no están en la lista conservan entre sí el orden de llegada.
  return [...categorias].sort(
    (a, b) => (posicion.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (posicion.get(b.id) ?? Number.MAX_SAFE_INTEGER),
  );
}

// ── Notas rápidas del pedido (1-dic) ──────────────────────────────────────

/**
 * Los topes, los mismos del backend (`MAX_NOTAS_RAPIDAS` y
 * `MAX_LARGO_NOTA_RAPIDA` de `pos-config.ts`, y su DTO). Son atajos: una
 * docena de frases cortas se lee de un vistazo en la línea del pedido.
 */
export const MAX_NOTAS_RAPIDAS = 12;
export const MAX_LARGO_NOTA_RAPIDA = 30;

/**
 * Las que Configuración ofrece para sumar con un toque. No se cargan solas: la
 * lista arranca vacía y el dueño elige cuáles le sirven.
 */
export const NOTAS_RAPIDAS_SUGERIDAS: readonly string[] = [
  "Extra ají",
  "Sin ají",
  "Sin sal",
  "Bien cocido",
  "Sin cebolla",
  "Sin mayonesa",
  "Salsas aparte",
  "Para compartir",
];

/** Una frase como se guarda: sin comas, sin espacios de más y cortada al tope. "" si no queda nada. */
function limpiarFrase(cruda: string): string {
  const frase = cruda
    // La nota de la línea separa sus partes con «, »: una frase con una coma
    // adentro no se podría quitar tocándola. La coma pasa a ser un espacio.
    .replace(/,/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // Se cuentan letras y no unidades de UTF-16: un emoji son dos y `slice` lo
  // partiría por la mitad, dejando un carácter roto.
  const letras = Array.from(frase);
  if (letras.length <= MAX_LARGO_NOTA_RAPIDA) return frase;
  // Un corte que cae justo después de una palabra deja un espacio colgando.
  return letras.slice(0, MAX_LARGO_NOTA_RAPIDA).join("").trimEnd();
}

/**
 * La lista de notas rápidas como se guarda, a partir de lo que sea que llegó.
 *
 * Es la MISMA regla que `notasRapidasLimpias` del backend
 * (`src/pos-config/pos-config.ts`), letra por letra, y las dos tienen su tabla
 * de casos: si se toca una, se toca la otra.
 *
 *  - Algo que no es una lista es la lista vacía; de la lista, sólo los textos.
 *  - La coma pasa a ser un espacio, y fuera los espacios de más, afuera y
 *    adentro («Extra   ají » → «Extra ají»).
 *  - Cada frase, cortada a `MAX_LARGO_NOTA_RAPIDA` letras (un emoji es una).
 *  - Fuera las vacías y las repetidas sin mirar mayúsculas ni tildes (queda la
 *    primera). La ñ cuenta como letra, igual que en las búsquedas (`normalizar`).
 *  - Como mucho `MAX_NOTAS_RAPIDAS`, en el orden en que llegaron.
 */
export function limpiarNotasRapidas(crudo: unknown): string[] {
  if (!Array.isArray(crudo)) return [];
  const limpias: string[] = [];
  const vistas = new Set<string>();
  for (const cruda of crudo) {
    if (limpias.length === MAX_NOTAS_RAPIDAS) break;
    if (typeof cruda !== "string") continue;
    // Se compara ya cortada: dos frases que sólo difieren después del tope
    // quedarían iguales y la segunda sería una repetida.
    const frase = limpiarFrase(cruda);
    const clave = normalizar(frase);
    if (!frase || vistas.has(clave)) continue;
    vistas.add(clave);
    limpias.push(frase);
  }
  return limpias;
}

/**
 * Si la frase ya está en la lista, con la vara de `limpiarNotasRapidas` (sin
 * mirar mayúsculas, tildes ni espacios de más). Configuración la usa para
 * avisar «Esa nota ya está» y para no ofrecer una sugerida que ya se cargó,
 * en vez de mandar algo que la limpieza descartaría en silencio.
 */
export function yaEstaLaNota(notas: readonly string[], frase: string): boolean {
  const clave = normalizar(limpiarFrase(frase));
  return clave !== "" && notas.some((n) => normalizar(limpiarFrase(n)) === clave);
}
