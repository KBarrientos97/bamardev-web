import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

/**
 * Leer y armar planillas sin Excel: un .xlsx es un .zip con XML adentro.
 * `fflate` lo abre y el navegador lee el XML.
 *
 * Todo se lee como TEXTO, tal como está en la celda, y quien usa la planilla
 * decide qué es cada columna. Interpretar acá ("esto parece una fecha") es lo
 * que hace que un código de barras pierda los ceros o que "04/2028" pase a ser
 * el 1 de abril.
 */

/** Las filas de la primera hoja; la fila 1 del Excel es la posición 0. */
export type Filas = string[][];

/** Un archivo que no se puede leer, con lo que hay que hacer para que sí. */
export class PlanillaIlegible extends Error {}

/** La primera hoja de un .xlsx, o un .csv. */
export async function leerPlanilla(archivo: Blob): Promise<Filas> {
  const datos = await bytesDe(archivo);
  if (empiezaCon(datos, [0x50, 0x4b, 0x03, 0x04])) return leerXlsx(datos);
  // El .xls de antes de 2007 es otro formato entero, no un zip.
  if (empiezaCon(datos, [0xd0, 0xcf, 0x11, 0xe0])) {
    throw new PlanillaIlegible(
      'Es un Excel viejo (.xls). Abrilo en Excel y guardalo como "Libro de Excel (.xlsx)".',
    );
  }
  return leerCsv(datos);
}

async function bytesDe(archivo: Blob): Promise<Uint8Array> {
  if (typeof archivo.arrayBuffer === "function") {
    return new Uint8Array(await archivo.arrayBuffer());
  }
  return new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onload = () => ok(new Uint8Array(lector.result as ArrayBuffer));
    lector.onerror = () => mal(lector.error);
    lector.readAsArrayBuffer(archivo);
  });
}

function empiezaCon(datos: Uint8Array, firma: number[]): boolean {
  return firma.every((b, i) => datos[i] === b);
}

// ── .xlsx ───────────────────────────────────────────────────────────────────

export function leerXlsx(datos: Uint8Array): Filas {
  let partes: Record<string, Uint8Array>;
  try {
    partes = unzipSync(datos, {
      filter: (f) => f.name.endsWith(".xml") || f.name.endsWith(".rels"),
    });
  } catch {
    throw new PlanillaIlegible("No se pudo abrir: el archivo no parece un Excel (.xlsx).");
  }
  const xml = (ruta: string) => {
    const parte = partes[ruta];
    return parte ? new DOMParser().parseFromString(strFromU8(parte), "application/xml") : null;
  };

  const hoja = xml(rutaPrimeraHoja(xml("xl/workbook.xml"), xml("xl/_rels/workbook.xml.rels")));
  if (!hoja) throw new PlanillaIlegible("El Excel no tiene ninguna hoja.");
  const compartidos = porNombre(xml("xl/sharedStrings.xml"), "si").map(textoDe);

  const filas: Filas = [];
  for (const fila of porNombre(hoja, "row")) {
    const numero = Number(fila.getAttribute("r")) || filas.length + 1;
    const celdas: string[] = [];
    let siguiente = 0;
    for (const c of hijos(fila, "c")) {
      // La celda dice en qué columna está: las vacías no vienen, y contarlas
      // en orden correría los datos de columna.
      const ref = c.getAttribute("r");
      const col = ref ? columnaDe(ref) : siguiente;
      celdas[col] = valorDe(c, compartidos);
      siguiente = col + 1;
    }
    filas[numero - 1] = Array.from(celdas, (v) => v ?? "");
  }
  return Array.from(filas, (f) => f ?? []);
}

/** La primera hoja del libro, que no siempre se llama sheet1. */
function rutaPrimeraHoja(libro: Document | null, rels: Document | null): string {
  const hoja = porNombre(libro, "sheet")[0];
  const id = hoja?.getAttributeNS(NS_REL, "id") || hoja?.getAttribute("r:id");
  const destino = porNombre(rels, "Relationship")
    .find((r) => r.getAttribute("Id") === id)
    ?.getAttribute("Target");
  if (!destino) return "xl/worksheets/sheet1.xml";
  return destino.startsWith("/") ? destino.slice(1) : `xl/${destino}`;
}

function valorDe(c: Element, compartidos: string[]): string {
  const v = hijos(c, "v")[0]?.textContent ?? "";
  switch (c.getAttribute("t")) {
    case "s":
      return compartidos[Number(v)] ?? "";
    case "inlineStr": {
      const is = hijos(c, "is")[0];
      return is ? textoDe(is) : "";
    }
    case "b":
      return v === "1" ? "VERDADERO" : "FALSO";
    case "e":
      // #N/A, #¡VALOR!: un error de fórmula no es un dato.
      return "";
    default:
      return v;
  }
}

/** El texto de un <si> o un <is>: su <t>, o la suma de los <r> si tiene formato. */
function textoDe(el: Element): string {
  let texto = "";
  for (const hijo of Array.from(el.children)) {
    if (hijo.localName === "t") texto += hijo.textContent ?? "";
    else if (hijo.localName === "r") texto += hijos(hijo, "t").map((t) => t.textContent).join("");
  }
  return texto;
}

/** "AB12" → 27 (la columna, desde 0). */
function columnaDe(ref: string): number {
  let n = 0;
  for (const letra of ref.replace(/\d+$/, "").toUpperCase()) n = n * 26 + letra.charCodeAt(0) - 64;
  return n - 1;
}

function porNombre(doc: Document | null, nombre: string): Element[] {
  return doc ? Array.from(doc.getElementsByTagNameNS("*", nombre)) : [];
}

function hijos(el: Element, nombre: string): Element[] {
  return Array.from(el.children).filter((h) => h.localName === nombre);
}

// ── .csv ────────────────────────────────────────────────────────────────────

export function leerCsv(datos: Uint8Array): Filas {
  const texto = decodificar(datos);
  return partirCsv(texto, separadorDe(texto));
}

/**
 * UTF-8 si lo es; si no, Windows-1252. "Guardar como CSV" en el Excel de
 * Windows escribe en Windows-1252, y leerlo como UTF-8 rompe cada tilde: el
 * "Ibuprofeno jarabe" pasa, pero "Analgésicos" llega como "Analg�sicos".
 */
function decodificar(datos: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(datos).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(datos);
  }
}

/** El Excel en español separa con punto y coma; otros sistemas, con coma o tab. */
function separadorDe(texto: string): string {
  const primera = texto.split(/\r?\n/, 1)[0] ?? "";
  const cuenta = (s: string) => primera.split(s).length - 1;
  return [";", ",", "\t"].reduce((mejor, s) => (cuenta(s) > cuenta(mejor) ? s : mejor), ",");
}

function partirCsv(texto: string, sep: string): Filas {
  const filas: Filas = [];
  let fila: string[] = [];
  let celda = "";
  let entreComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (entreComillas) {
      if (c === '"' && texto[i + 1] === '"') {
        celda += '"';
        i++;
      } else if (c === '"') entreComillas = false;
      else celda += c;
    } else if (c === '"') entreComillas = true;
    else if (c === sep) {
      fila.push(celda);
      celda = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      fila.push(celda);
      filas.push(fila);
      fila = [];
      celda = "";
    } else celda += c;
  }
  if (celda || fila.length) {
    fila.push(celda);
    filas.push(fila);
  }
  return filas;
}


// ── Armar un .xlsx ──────────────────────────────────────────────────────────

/** Cómo se muestra un número: Bs con 2 decimales, porcentaje (0 a 100), cantidad o texto. */
export type FormatoCelda = "bs" | "pct" | "numero" | "texto";

export interface HojaNueva {
  nombre: string;
  /** La primera fila va en negrita y queda fija al bajar (o la de `encabezadoEn`). */
  filas: (string | number | null)[][];
  /**
   * En qué fila (desde 0) están los títulos de las columnas. Por defecto la
   * primera. Sirve para poner una línea de contexto arriba ("Sucursal: Centro")
   * sin perder la negrita ni el panel fijo de los títulos de verdad.
   */
  encabezadoEn?: number;
  /**
   * Ancho MÍNIMO de cada columna, en caracteres. El ancho real también mira el
   * contenido (ver `anchosDeColumnas`); lo que se pide acá nunca se recorta
   * (la hoja "Ayuda" de la plantilla de farmacia pide 110).
   */
  anchos?: number[];
  /**
   * Columnas (desde 0) con formato Texto: lo que se escriba ahí queda como se
   * escribió. Sin esto, Excel convierte "04/2028" en el 1 de abril y un código
   * de barras largo en "7,79E+12".
   */
  columnasTexto?: number[];
  /** Formato por columna; gana sobre lo que se deduce del título. */
  formatos?: (FormatoCelda | null | undefined)[];
  /** Filas (índices de `filas`) que son subtotales o totales: negrita, fondo y raya arriba. */
  destacadas?: number[];
  /** Título del reporte arriba de la tabla (sólo los reportes; la plantilla no la lleva). */
  portada?: { titulo: string; lineas: string[] };
  /** Flechitas de filtro en los títulos. Por defecto: con 8 filas de datos o más y 2+ columnas. */
  filtro?: boolean;
  /**
   * "simple" = el aspecto de antes (títulos en negrita y nada más): para hojas
   * de texto corrido como la "Ayuda" de la plantilla, cuya primera línea no es
   * un título de columna y saldría como un encabezado verde.
   */
  estilo?: "tabla" | "simple";
}

const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_PAQ = "http://schemas.openxmlformats.org/package/2006/relationships";
const CABECERA = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

// ── Formato de los números ──────────────────────────────────────────────────

/**
 * Una fila de datos cuya primera celda dice "Total…"/"Totales…" es un total aunque
 * nadie la marque. Es `total(es)?` y no `totales?`: esta última exige la "e" y
 * dejaba afuera al "Total" a secas, que es el caso común. El `\b` deja afuera
 * a "Totalmente".
 */
const ES_TOTAL = /^total(es)?\b/i;

/**
 * Qué formato lleva el número de la fila `fila` (índice de `h.filas`), columna
 * `col`. En este orden: el que se pidió para la columna; lo que dice el título
 * de la columna ("(Bs)", "%"); lo que dice la etiqueta de la fila (las hojas
 * "Concepto | Valor" del Resumen mezclan plata y porcentajes en una columna, y
 * ahí lo único que los distingue es la etiqueta); si no, una cantidad.
 */
export function formatoDeCelda(h: HojaNueva, fila: number, col: number): FormatoCelda {
  if (h.columnasTexto?.includes(col)) return "texto";
  const pedido = h.formatos?.[col];
  if (pedido) return pedido;
  const titulo = h.filas[h.encabezadoEn ?? 0]?.[col];
  if (typeof titulo === "string") {
    if (titulo.includes("(Bs)")) return "bs";
    if (titulo.includes("%")) return "pct";
  }
  const etiqueta = h.filas[fila]?.[0];
  if (col !== 0 && typeof etiqueta === "string") {
    const e = etiqueta.trim();
    if (e.endsWith("(Bs)")) return "bs";
    if (e.endsWith("(%)") || e.startsWith("%")) return "pct";
  }
  return "numero";
}

/**
 * Las columnas (desde 0) donde ALGÚN porcentaje de los datos tiene decimales:
 * en ellas todos los porcentajes llevan 1 decimal. Decidirlo celda por celda
 * dejaba "100%" arriba y "59.8%" abajo, y la columna quedaba desalineada. Cuenta
 * sólo las celdas cuyo formato resuelto es "pct" (una columna "Valor" de
 * Concepto | Valor mezcla plata y porcentajes).
 */
export function columnasPctConDecimales(h: HojaNueva): Set<number> {
  const columnas = new Set<number>();
  for (let f = (h.encabezadoEn ?? 0) + 1; f < h.filas.length; f++) {
    h.filas[f]?.forEach((valor, c) => {
      if (typeof valor === "number" && Number.isFinite(valor) && !Number.isInteger(valor) && formatoDeCelda(h, f, c) === "pct") {
        columnas.add(c);
      }
    });
  }
  return columnas;
}

/**
 * El código de formato de Excel, o null si es Texto (que es el 49 de siempre).
 * `conDecimales` = la columna entera lleva decimales en sus porcentajes (ver
 * `columnasPctConDecimales`); sin él decide el valor, como siempre.
 */
export function codigoDeFormato(formato: FormatoCelda, valor: number, conDecimales?: boolean): string | null {
  const entero = Number.isInteger(valor);
  switch (formato) {
    case "bs":
      return "#,##0.00;[Red]-#,##0.00";
    case "pct":
      return (conDecimales ?? !entero) ? '0.0"%";[Red]-0.0"%"' : '0"%";[Red]-0"%"';
    case "numero":
      return entero ? "#,##0" : "#,##0.0##";
    default:
      return null;
  }
}

/** Cómo se va a ver el número, para medir el ancho (aproximado: la PC pone los separadores). */
function textoVisible(valor: number, formato: FormatoCelda, pctConDecimales?: boolean): string {
  const signo = valor < 0 ? "-" : "";
  const agrupar = (n: number, dec: number) => {
    const [e, d] = Math.abs(n).toFixed(dec).split(".");
    return e.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (d ? `.${d}` : "");
  };
  const entero = Number.isInteger(valor);
  if (formato === "bs") return signo + agrupar(valor, 2);
  if (formato === "pct") return `${signo}${Math.abs(valor).toFixed((pctConDecimales ?? !entero) ? 1 : 0)}%`;
  if (formato === "texto") return String(valor);
  return signo + (entero ? agrupar(valor, 0) : agrupar(valor, 3).replace(/(\.\d)0+$|(\.\d\d)0$/, "$1$2"));
}

// ── Ancho de las columnas ───────────────────────────────────────────────────

/** Cuántas columnas tiene la tabla: desde el encabezado hacia abajo. */
function columnasDe(h: HojaNueva): number {
  const enc = h.encabezadoEn ?? 0;
  let n = 0;
  for (let f = enc; f < h.filas.length; f++) n = Math.max(n, h.filas[f]?.length ?? 0);
  return n;
}

/**
 * El ancho de cada columna, en caracteres. Se mide sólo desde el encabezado
 * hacia abajo: la portada y las filas de contexto ("Sucursal: …") son largas a
 * propósito y desbordan a la derecha, y si contaran dejarían la primera columna
 * enorme. El encabezado va en negrita (×1.15) y se parte en dos renglones antes
 * de pasar de 40; el `anchos` de quien llama es un mínimo y no se recorta.
 */
export function anchosDeColumnas(h: HojaNueva): number[] {
  const enc = h.encabezadoEn ?? 0;
  const n = Math.max(columnasDe(h), h.anchos?.length ?? 0);
  const anchos: number[] = [];
  const pctDecimales = columnasPctConDecimales(h);
  for (let c = 0; c < n; c++) {
    let maximo = 0;
    for (let f = enc; f < h.filas.length; f++) {
      const valor = h.filas[f]?.[c];
      if (valor == null || valor === "") continue;
      if (f === enc) {
        const largo = Math.max(...String(valor).split("\n").map((l) => l.length));
        maximo = Math.max(maximo, Math.min(40, largo * 1.15 + 2));
      } else if (typeof valor === "number") {
        if (Number.isFinite(valor)) maximo = Math.max(maximo, textoVisible(valor, formatoDeCelda(h, f, c), pctDecimales.has(c)).length);
      } else {
        maximo = Math.max(maximo, ...valor.split("\n").map((l) => l.length));
      }
    }
    const medido = Math.min(60, Math.max(8, Math.ceil(maximo + 2)));
    anchos.push(Math.max(h.anchos?.[c] ?? 0, medido));
  }
  return anchos;
}

// ── Estilos ─────────────────────────────────────────────────────────────────

/** Para qué es la celda; cada rol tiene su fuente, relleno y borde fijos. */
type Rol = "dato" | "alterna" | "destacada" | "encabezado" | "portadaTitulo" | "portadaLinea" | "plano";

const VERDE = "FF047857";
const GRIS_BORDE = "FFD1D5DB";
const GRIS_TEXTO = "FF6B7280";

// Los índices de estas tres tablas son los que usa ROLES: si se agrega algo, va al final.
const FUENTES = [
  '<font><sz val="11"/><name val="Calibri"/></font>',
  '<font><b/><sz val="11"/><name val="Calibri"/></font>',
  `<font><b/><sz val="14"/><color rgb="${VERDE}"/><name val="Calibri"/></font>`,
  `<font><sz val="10"/><color rgb="${GRIS_TEXTO}"/><name val="Calibri"/></font>`,
  '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>',
];
// Las dos primeras son obligatorias y en ese orden: Excel las reserva (ninguno y gris 12,5 %).
const RELLENOS = [
  '<fill><patternFill patternType="none"/></fill>',
  '<fill><patternFill patternType="gray125"/></fill>',
  `<fill><patternFill patternType="solid"><fgColor rgb="${VERDE}"/><bgColor indexed="64"/></patternFill></fill>`,
  '<fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/><bgColor indexed="64"/></patternFill></fill>',
  '<fill><patternFill patternType="solid"><fgColor rgb="FFD1FAE5"/><bgColor indexed="64"/></patternFill></fill>',
];
const fino = (lado: string) => `<${lado} style="thin"><color rgb="${GRIS_BORDE}"/></${lado}>`;
const BORDES = [
  "<border><left/><right/><top/><bottom/><diagonal/></border>",
  `<border>${fino("left")}${fino("right")}${fino("top")}${fino("bottom")}<diagonal/></border>`,
  // Raya de arriba gruesa y verde: separa el total de lo que suma.
  `<border>${fino("left")}${fino("right")}<top style="medium"><color rgb="${VERDE}"/></top>${fino("bottom")}<diagonal/></border>`,
];

const ROLES: Record<Rol, { fuente: number; relleno: number; borde: number; alineacion?: string }> = {
  plano: { fuente: 0, relleno: 0, borde: 0 },
  dato: { fuente: 0, relleno: 0, borde: 1 },
  alterna: { fuente: 0, relleno: 3, borde: 1 },
  destacada: { fuente: 1, relleno: 4, borde: 2 },
  encabezado: {
    fuente: 4,
    relleno: 2,
    borde: 1,
    alineacion: '<alignment horizontal="center" vertical="center" wrapText="1"/>',
  },
  portadaTitulo: { fuente: 2, relleno: 0, borde: 0 },
  portadaLinea: { fuente: 3, relleno: 0, borde: 0 },
};

/**
 * La tabla de estilos del libro: rol × formato de número → índice de `cellXfs`.
 * Se arma sobre la marcha (sólo existen los que se usaron) y los `count` salen
 * de lo que hay, así no se pueden desfasar. Los índices 0, 1 y 2 son fijos:
 * normal, Texto, y Texto en negrita (los títulos del estilo "simple"); el 1 lo
 * usan las `<col style>` de las columnas de texto.
 */
function crearEstilos() {
  const codigos: string[] = [];
  const xfs = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
    '<xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/>',
  ];
  const indices = new Map<string, number>();

  /** El id de un formato propio (desde el 164), o 0 sin formato / 49 si es Texto. */
  const idDeFormato = (codigo: string | null | "texto") => {
    if (codigo === "texto") return 49;
    if (!codigo) return 0;
    let i = codigos.indexOf(codigo);
    if (i < 0) i = codigos.push(codigo) - 1;
    return 164 + i;
  };

  return {
    /** `formato`: un código de Excel, "texto" (49) o null (General). */
    estilo(rol: Rol, formato: string | null | "texto" = null): number {
      const id = idDeFormato(formato);
      if (rol === "plano" && id === 0) return 0;
      if (rol === "plano" && id === 49) return 1;
      const clave = `${rol}|${id}`;
      const hecho = indices.get(clave);
      if (hecho !== undefined) return hecho;
      const r = ROLES[rol];
      const aplicar =
        (id ? ' applyNumberFormat="1"' : "") +
        (r.fuente ? ' applyFont="1"' : "") +
        (r.relleno ? ' applyFill="1"' : "") +
        (r.borde ? ' applyBorder="1"' : "") +
        (r.alineacion ? ' applyAlignment="1"' : "");
      const base = `<xf numFmtId="${id}" fontId="${r.fuente}" fillId="${r.relleno}" borderId="${r.borde}" xfId="0"${aplicar}`;
      const indice = xfs.push(r.alineacion ? `${base}>${r.alineacion}</xf>` : `${base}/>`) - 1;
      indices.set(clave, indice);
      return indice;
    },
    xml(): string {
      return (
        `${CABECERA}<styleSheet xmlns="${NS}">` +
        (codigos.length
          ? `<numFmts count="${codigos.length}">${codigos
              .map((c, i) => `<numFmt numFmtId="${164 + i}" formatCode="${escapar(c)}"/>`)
              .join("")}</numFmts>`
          : "") +
        `<fonts count="${FUENTES.length}">${FUENTES.join("")}</fonts>` +
        `<fills count="${RELLENOS.length}">${RELLENOS.join("")}</fills>` +
        `<borders count="${BORDES.length}">${BORDES.join("")}</borders>` +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        `<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs>` +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
        "</styleSheet>"
      );
    },
  };
}

type Estilos = ReturnType<typeof crearEstilos>;

// ── La hoja ─────────────────────────────────────────────────────────────────

/** Lo que el libro necesita saber de una hoja: dónde está el encabezado, el filtro y qué repetir al imprimir. */
interface Analisis {
  /** Filas de portada (título, líneas y la vacía): lo que desplaza todo hacia abajo. */
  portada: (string | null)[][];
  /** Fila del encabezado, contada desde 1 como la ve Excel. */
  filaEncabezado: number;
  ultimaFila: number;
  columnas: number;
  tabla: boolean;
  /** `A5:D40`, o null si no lleva filtro. */
  rangoFiltro: string | null;
}

function analizar(h: HojaNueva): Analisis {
  const portada: (string | null)[][] = h.portada ? [[h.portada.titulo], ...h.portada.lineas.map((l) => [l]), []] : [];
  const enc = h.encabezadoEn ?? 0;
  const tabla = h.estilo !== "simple";
  const columnas = columnasDe(h);
  const filaEncabezado = portada.length + enc + 1;
  const ultimaFila = portada.length + h.filas.length;
  const datos = h.filas.length - enc - 1;
  // Con pocas filas el filtro es ruido; con muchas es lo que deja buscar un cliente.
  const quiere = h.filtro ?? (datos >= 8 && columnas >= 2);
  const rangoFiltro =
    tabla && quiere && columnas >= 1 && datos >= 1 ? `A${filaEncabezado}:${letraDe(columnas - 1)}${ultimaFila}` : null;
  return { portada, filaEncabezado, ultimaFila, columnas, tabla, rangoFiltro };
}

/** Un libro de Excel con estas hojas, listo para bajar. */
export function crearXlsx(hojas: HojaNueva[]): Uint8Array {
  const estilos = crearEstilos();
  const analisis = hojas.map(analizar);
  const hojasXml = hojas.map((h, i) => hojaXml(h, analisis[i], estilos));

  // Nombres definidos: el filtro (que Excel escribe oculto) y los títulos que se
  // repiten en cada página impresa. Van después de <sheets>.
  const nombres = hojas.flatMap((h, i) => {
    const a = analisis[i];
    const hoja = `'${h.nombre.replace(/'/g, "''")}'`;
    const lista: string[] = [];
    if (a.rangoFiltro) {
      const [desde, hasta] = a.rangoFiltro.split(":");
      const abs = (r: string) => r.replace(/^([A-Z]+)(\d+)$/, "$$$1$$$2");
      lista.push(
        `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${escapar(`${hoja}!${abs(desde)}:${abs(hasta)}`)}</definedName>`,
      );
    }
    if (a.tabla && a.columnas > 0) {
      lista.push(
        `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${escapar(`${hoja}!$${a.filaEncabezado}:$${a.filaEncabezado}`)}</definedName>`,
      );
    }
    return lista;
  });

  const partes: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(
      `${CABECERA}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        hojas
          .map(
            (_, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join("") +
        "</Types>",
    ),
    "_rels/.rels": strToU8(
      `${CABECERA}<Relationships xmlns="${NS_PAQ}"><Relationship Id="rId1" Type="${NS_REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      `${CABECERA}<workbook xmlns="${NS}" xmlns:r="${NS_REL}"><sheets>` +
        hojas
          .map((h, i) => `<sheet name="${escapar(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
          .join("") +
        "</sheets>" +
        (nombres.length ? `<definedNames>${nombres.join("")}</definedNames>` : "") +
        "</workbook>",
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `${CABECERA}<Relationships xmlns="${NS_PAQ}">` +
        hojas
          .map(
            (_, i) =>
              `<Relationship Id="rId${i + 1}" Type="${NS_REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
          )
          .join("") +
        `<Relationship Id="rId${hojas.length + 1}" Type="${NS_REL}/styles" Target="styles.xml"/>` +
        "</Relationships>",
    ),
    // Después de las hojas: los estilos que existen son los que ellas pidieron.
    "xl/styles.xml": strToU8(estilos.xml()),
  };
  hojasXml.forEach((xml, i) => {
    partes[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(xml);
  });
  return zipSync(partes);
}

/** El tope de caracteres de una celda de Excel. */
const MAX_TEXTO = 32767;

function hojaXml(h: HojaNueva, a: Analisis, estilos: Estilos): string {
  const texto = new Set(h.columnasTexto ?? []);
  const enc = h.encabezadoEn ?? 0;
  const desde = a.portada.length;
  const destacadas = new Set(h.destacadas ?? []);
  const pctDecimales = columnasPctConDecimales(h);

  const anchos = anchosDeColumnas(h);
  const cols = anchos
    .map(
      (ancho, i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${ancho}" customWidth="1"${texto.has(i) ? ' style="1"' : ""}/>`,
    )
    .join("");

  const celdaTexto = (ref: string, estilo: number, valor: string) => {
    const t = limpiar(valor).slice(0, MAX_TEXTO);
    return `<c r="${ref}" t="inlineStr"${estilo ? ` s="${estilo}"` : ""}><is><t xml:space="preserve">${escapar(t)}</t></is></c>`;
  };

  const filas: string[] = [];

  // La portada: título, líneas de contexto y una fila vacía.
  a.portada.forEach((fila, i) => {
    if (!fila.length) return;
    const estilo = estilos.estilo(i === 0 ? "portadaTitulo" : "portadaLinea");
    const alto = i === 0 ? ' ht="24" customHeight="1"' : "";
    filas.push(`<row r="${i + 1}"${alto}>${celdaTexto(`A${i + 1}`, estilo, String(fila[0] ?? ""))}</row>`);
  });

  h.filas.forEach((fila, f) => {
    const numeroFila = desde + f + 1;
    const esEncabezado = f === enc;
    const sinNada = fila.every((v) => v == null || v === "" || (typeof v === "number" && !Number.isFinite(v)));

    // Los dos aspectos comparten el recorrido; lo que cambia es el estilo de cada celda.
    let rolFila: Rol = "plano";
    if (a.tabla) {
      if (esEncabezado) rolFila = "encabezado";
      else if (f < enc) rolFila = "portadaLinea";
      else {
        const k = f - enc - 1;
        const primera = fila[0];
        const total = destacadas.has(f) || (typeof primera === "string" && ES_TOTAL.test(primera.trim()));
        rolFila = total ? "destacada" : k % 2 === 1 ? "alterna" : "dato";
      }
    }
    // Una fila vacía entre dos bloques (el "TOTAL" de Ventas y ganancia viene
    // separado así) es un espacio, no una fila de la tabla: sin bordes.
    if (a.tabla && f > enc && sinNada) return;

    const enTabla = a.tabla && f >= enc;
    const ncol = enTabla ? a.columnas : fila.length;
    const celdas: string[] = [];
    for (let c = 0; c < ncol; c++) {
      const valor = fila[c];
      const ref = `${letraDe(c)}${numeroFila}`;
      const vacio = valor == null || valor === "" || (typeof valor === "number" && !Number.isFinite(valor));
      // Los números rotos (NaN, Infinity) se escriben como `<v>NaN</v>` y Excel
      // dice que el archivo está dañado: quedan como celda vacía.
      if (typeof valor === "number" && Number.isFinite(valor)) {
        const formato = f > enc ? formatoDeCelda(h, f, c) : null;
        const codigo: string | null = formato === "texto" ? "texto" : formato ? codigoDeFormato(formato, valor, pctDecimales.has(c)) : null;
        let estilo: number;
        if (a.tabla) estilo = estilos.estilo(rolFila, codigo);
        else estilo = f === enc ? 2 : f > enc ? estilos.estilo("plano", codigo) : texto.has(c) ? 1 : 0;
        celdas.push(`<c r="${ref}"${estilo ? ` s="${estilo}"` : ""}><v>${valor}</v></c>`);
      } else if (vacio) {
        if (enTabla) {
          const estilo = estilos.estilo(rolFila, texto.has(c) && f > enc ? "texto" : null);
          celdas.push(`<c r="${ref}" s="${estilo}"/>`);
        }
      } else {
        let estilo: number;
        if (a.tabla) estilo = estilos.estilo(rolFila, texto.has(c) && f > enc ? "texto" : null);
        else estilo = esEncabezado ? 2 : texto.has(c) ? 1 : 0;
        celdas.push(celdaTexto(ref, estilo, String(valor)));
      }
    }
    const alto = a.tabla && esEncabezado ? ' ht="22" customHeight="1"' : "";
    filas.push(`<row r="${numeroFila}"${alto}>${celdas.join("")}</row>`);
  });

  const paneY = desde + enc + 1;
  const cuadricula = h.portada ? ' showGridLines="0"' : "";
  return (
    `${CABECERA}<worksheet xmlns="${NS}">` +
    // Para imprimir: todo el ancho en una página, y los títulos repetidos (ver `crearXlsx`).
    (a.tabla ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' : "") +
    `<sheetViews><sheetView${cuadricula} workbookViewId="0"><pane ySplit="${paneY}" topLeftCell="A${paneY + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    (cols ? `<cols>${cols}</cols>` : "") +
    `<sheetData>${filas.join("")}</sheetData>` +
    (a.rangoFiltro ? `<autoFilter ref="${a.rangoFiltro}"/>` : "") +
    (a.tabla
      ? '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>' +
        `<pageSetup orientation="${a.columnas > 6 ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/>`
      : "") +
    "</worksheet>"
  );
}

/** Lo que Excel no acepta dentro de un XML: los caracteres de control salvo tab, salto de línea y retorno. */
// eslint-disable-next-line no-control-regex
const CONTROL_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

function limpiar(texto: string): string {
  return texto.replace(CONTROL_XML, "");
}

/** 0 → "A", 27 → "AB". */
function letraDe(col: number): string {
  let n = col + 1;
  let letras = "";
  while (n > 0) {
    const resto = (n - 1) % 26;
    letras = String.fromCharCode(65 + resto) + letras;
    n = Math.floor((n - 1) / 26);
  }
  return letras;
}

function escapar(texto: string): string {
  return limpiar(texto)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
