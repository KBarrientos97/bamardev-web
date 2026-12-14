import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import {
  anchosDeColumnas,
  codigoDeFormato,
  columnasPctConDecimales,
  crearXlsx,
  leerXlsx,
  formatoDeCelda,
  type HojaNueva,
} from "./planilla";

// Excel es estricto con el XML: un elemento fuera de orden, un `count` que no
// coincide o un NaN en <v> y dice "encontramos un problema con el contenido".
// Estos tests abren el zip y miran el XML tal como lo va a leer Excel.

function abrir(hojas: HojaNueva[]) {
  const partes = unzipSync(crearXlsx(hojas));
  const xml = (ruta: string) => {
    const texto = strFromU8(partes[ruta]);
    const doc = new DOMParser().parseFromString(texto, "application/xml");
    expect(doc.getElementsByTagName("parsererror").length, `${ruta} no parsea`).toBe(0);
    return doc;
  };
  return { partes, xml, texto: (ruta: string) => strFromU8(partes[ruta]) };
}

const hijosDe = (el: Element) => Array.from(el.children).map((h) => h.localName);
const raiz = (doc: Document) => doc.documentElement;

/** Una hoja de reporte: portada + tabla con 3 columnas. */
function hojaReporte(extra: Partial<HojaNueva> = {}): HojaNueva {
  return {
    nombre: "Ventas",
    filas: [
      ["Cliente", "Total (Bs)", "% del total"],
      ["Ana", 3140, 94.1],
      ["Beto", 12.5, 5.9],
      ["Total", 3152.5, 100],
    ],
    portada: { titulo: "Ventas", lineas: ["Período: hoy", "Generado el 13/12/2026 a las 12:35"] },
    ...extra,
  };
}

describe("ida y vuelta con leerXlsx", () => {
  it("lo que se escribe se lee igual, como texto", () => {
    const filas = [
      ["Producto", "Cantidad", "Código"],
      ["Paracetamol", 12, "7790001234567"],
      ["Con & < > \"comillas\"", 3.5, "04/2028"],
    ];
    const leidas = leerXlsx(crearXlsx([{ nombre: "Productos", filas, columnasTexto: [2] }]));
    expect(leidas).toEqual([
      ["Producto", "Cantidad", "Código"],
      ["Paracetamol", "12", "7790001234567"],
      ['Con & < > "comillas"', "3.5", "04/2028"],
    ]);
  });

  it("con portada, las filas de portada y la vacía van primero y después las de siempre", () => {
    const h = hojaReporte();
    const leidas = leerXlsx(crearXlsx([h]));
    expect(leidas.slice(0, 4)).toEqual([["Ventas"], ["Período: hoy"], ["Generado el 13/12/2026 a las 12:35"], []]);
    expect(leidas.slice(4)).toEqual([
      ["Cliente", "Total (Bs)", "% del total"],
      ["Ana", "3140", "94.1"],
      ["Beto", "12.5", "5.9"],
      ["Total", "3152.5", "100"],
    ]);
  });
});

describe("el XML que lee Excel", () => {
  it("styles.xml tiene los count iguales a sus hijos y las secciones en orden", () => {
    const { xml } = abrir([hojaReporte(), { nombre: "Otra", filas: [["a", "b"], [1.5, 20]] }]);
    const estilos = raiz(xml("xl/styles.xml"));
    expect(hijosDe(estilos)).toEqual(["numFmts", "fonts", "fills", "borders", "cellStyleXfs", "cellXfs", "cellStyles"]);
    for (const seccion of Array.from(estilos.children)) {
      expect(Number(seccion.getAttribute("count")), seccion.localName).toBe(seccion.children.length);
    }
  });

  it("los dos primeros rellenos son none y gray125, que Excel reserva", () => {
    const { xml } = abrir([hojaReporte()]);
    const rellenos = Array.from(xml("xl/styles.xml").getElementsByTagName("patternFill"));
    expect(rellenos[0].getAttribute("patternType")).toBe("none");
    expect(rellenos[1].getAttribute("patternType")).toBe("gray125");
  });

  it("los formatos propios arrancan en el 164 y salen escapados", () => {
    const { xml, texto } = abrir([hojaReporte()]);
    const formatos = Array.from(xml("xl/styles.xml").getElementsByTagName("numFmt"));
    expect(formatos.map((f) => f.getAttribute("numFmtId"))).toEqual(formatos.map((_, i) => String(164 + i)));
    expect(formatos.map((f) => f.getAttribute("formatCode"))).toContain('0.0"%";[Red]-0.0"%"');
    expect(texto("xl/styles.xml")).toContain("&quot;%&quot;");
  });

  it("cada xf apunta a una fuente, relleno, borde y formato que existen", () => {
    const { xml } = abrir([hojaReporte({ destacadas: [1] })]);
    const estilos = xml("xl/styles.xml");
    const cuenta = (n: string) => estilos.getElementsByTagName(n)[0].children.length;
    const ids = new Set(Array.from(estilos.getElementsByTagName("numFmt")).map((f) => f.getAttribute("numFmtId")));
    for (const xf of Array.from(estilos.getElementsByTagName("cellXfs")[0].children)) {
      expect(Number(xf.getAttribute("fontId"))).toBeLessThan(cuenta("fonts"));
      expect(Number(xf.getAttribute("fillId"))).toBeLessThan(cuenta("fills"));
      expect(Number(xf.getAttribute("borderId"))).toBeLessThan(cuenta("borders"));
      const fmt = xf.getAttribute("numFmtId")!;
      expect(fmt === "0" || fmt === "49" || ids.has(fmt)).toBe(true);
      if (xf.children.length) {
        expect(xf.getAttribute("applyAlignment")).toBe("1");
        expect(xf.children[0].localName).toBe("alignment");
      }
    }
  });

  it("la hoja lleva sheetPr, sheetViews, cols, sheetData, autoFilter, pageMargins y pageSetup en ese orden", () => {
    const filas: (string | number)[][] = [["Cliente", "Total (Bs)"]];
    for (let i = 0; i < 10; i++) filas.push([`Cliente ${i}`, i * 10]);
    const { xml } = abrir([hojaReporte({ filas })]);
    const hoja = raiz(xml("xl/worksheets/sheet1.xml"));
    expect(hijosDe(hoja)).toEqual(["sheetPr", "sheetViews", "cols", "sheetData", "autoFilter", "pageMargins", "pageSetup"]);
    expect(hoja.getElementsByTagName("pageSetUpPr")[0].getAttribute("fitToPage")).toBe("1");
    const setup = hoja.getElementsByTagName("pageSetup")[0];
    expect(setup.getAttribute("fitToWidth")).toBe("1");
    expect(setup.getAttribute("fitToHeight")).toBe("0");
    expect(setup.getAttribute("orientation")).toBe("portrait");
  });

  it("con más de 6 columnas se imprime apaisado", () => {
    const { xml } = abrir([{ nombre: "Ancha", filas: [["a", "b", "c", "d", "e", "f", "g"], [1, 2, 3, 4, 5, 6, 7]] }]);
    expect(xml("xl/worksheets/sheet1.xml").getElementsByTagName("pageSetup")[0].getAttribute("orientation")).toBe("landscape");
  });

  it("las filas van en orden y las celdas de cada fila en orden de columna", () => {
    const { xml } = abrir([hojaReporte()]);
    const filas = Array.from(xml("xl/worksheets/sheet1.xml").getElementsByTagName("row"));
    const numeros = filas.map((f) => Number(f.getAttribute("r")));
    expect(numeros).toEqual([...numeros].sort((a, b) => a - b));
    for (const fila of filas) {
      const columnas = Array.from(fila.children).map((c) => c.getAttribute("r")!.replace(/\d+$/, ""));
      expect(columnas).toEqual([...columnas].sort());
      for (const c of Array.from(fila.children)) expect(c.getAttribute("r")).toBe(`${c.getAttribute("r")!.replace(/\d+$/, "")}${fila.getAttribute("r")}`);
    }
  });

  it("workbook.xml pone definedNames después de sheets", () => {
    const filas: (string | number)[][] = [["a", "b"]];
    for (let i = 0; i < 9; i++) filas.push([`x${i}`, i]);
    const { xml } = abrir([hojaReporte({ filas })]);
    const libro = raiz(xml("xl/workbook.xml"));
    expect(hijosDe(libro)).toEqual(["sheets", "definedNames"]);
  });

  it("todos los s= de las celdas existen en cellXfs", () => {
    const { xml } = abrir([hojaReporte({ destacadas: [2] }), { nombre: "Plantilla", filas: [["Código", "Nombre"], ["1", "x"]], columnasTexto: [0] }]);
    const total = xml("xl/styles.xml").getElementsByTagName("cellXfs")[0].children.length;
    for (const ruta of ["xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]) {
      for (const c of Array.from(xml(ruta).getElementsByTagName("c"))) {
        const s = c.getAttribute("s");
        if (s) expect(Number(s)).toBeLessThan(total);
      }
    }
  });
});

describe("la tabla", () => {
  it("la portada corre todo: el encabezado queda en portada + encabezadoEn y el panel fijo lo cuenta", () => {
    const { xml } = abrir([hojaReporte()]);
    const hoja = xml("xl/worksheets/sheet1.xml");
    // Portada: título, 2 líneas y la vacía = 4 filas; el encabezado es la 5.
    const pane = hoja.getElementsByTagName("pane")[0];
    expect(pane.getAttribute("ySplit")).toBe("5");
    expect(pane.getAttribute("topLeftCell")).toBe("A6");
    expect(hoja.getElementsByTagName("sheetView")[0].getAttribute("showGridLines")).toBe("0");
    expect(hoja.getElementsByTagName("row")[0].getAttribute("ht")).toBe("24");
  });

  it("el encabezado repite al imprimir y la hoja con apóstrofo en el nombre lo duplica", () => {
    const { xml } = abrir([hojaReporte({ nombre: "Ana's" })]);
    const nombres = Array.from(xml("xl/workbook.xml").getElementsByTagName("definedName"));
    const titulos = nombres.find((n) => n.getAttribute("name") === "_xlnm.Print_Titles")!;
    expect(titulos.textContent).toBe("'Ana''s'!$5:$5");
    expect(titulos.getAttribute("localSheetId")).toBe("0");
  });

  it("el rectángulo de la tabla lleva celdas también donde no hay dato, con borde", () => {
    const { xml } = abrir([hojaReporte({ filas: [["A", "B", "C"], ["x", null, 3]] })]);
    const fila = Array.from(xml("xl/worksheets/sheet1.xml").getElementsByTagName("row")).find((f) => f.getAttribute("r") === "6")!;
    const vacia = Array.from(fila.children).find((c) => c.getAttribute("r") === "B6")!;
    expect(vacia.children.length).toBe(0);
    expect(vacia.getAttribute("s")).toBeTruthy();
  });

  it("el filtro aparece con 8 filas de datos y 2 columnas, y no con menos", () => {
    const con = (n: number) => {
      const filas: (string | number)[][] = [["a", "b"]];
      for (let i = 0; i < n; i++) filas.push([`x${i}`, i]);
      const { xml } = abrir([hojaReporte({ filas })]);
      return xml("xl/worksheets/sheet1.xml");
    };
    const siete = con(7);
    expect(siete.getElementsByTagName("autoFilter").length).toBe(0);
    const ocho = con(8);
    // Portada de 4 filas: encabezado en la 5, última fila de datos la 13.
    expect(ocho.getElementsByTagName("autoFilter")[0].getAttribute("ref")).toBe("A5:B13");
  });

  it("con filtro, el nombre _FilterDatabase va oculto con el rango absoluto", () => {
    const { xml } = abrir([hojaReporte({ filtro: true })]);
    const nombre = Array.from(xml("xl/workbook.xml").getElementsByTagName("definedName")).find(
      (n) => n.getAttribute("name") === "_xlnm._FilterDatabase",
    )!;
    expect(nombre.getAttribute("hidden")).toBe("1");
    expect(nombre.textContent).toBe("'Ventas'!$A$5:$C$8");
  });

  it("filtro en false lo apaga aunque haya muchas filas", () => {
    const filas: (string | number)[][] = [["a", "b"]];
    for (let i = 0; i < 20; i++) filas.push([`x${i}`, i]);
    const { xml } = abrir([hojaReporte({ filas, filtro: false })]);
    expect(xml("xl/worksheets/sheet1.xml").getElementsByTagName("autoFilter").length).toBe(0);
  });
});

describe("filas destacadas", () => {
  /** El estilo de la primera celda de la fila (número de fila de Excel). */
  function estiloDe(hoja: Document, fila: number): string | null {
    const f = Array.from(hoja.getElementsByTagName("row")).find((r) => r.getAttribute("r") === String(fila))!;
    return f.children[0].getAttribute("s");
  }

  it("la fila marcada y la que empieza con Total llevan el estilo destacado, y las demás no", () => {
    const { xml } = abrir([
      hojaReporte({
        filas: [["Concepto", "Monto (Bs)"], ["Ventas", 100], ["Costo", 40], ["Ganancia", 60], ["Total", 60]],
        destacadas: [3],
      }),
    ]);
    const hoja = xml("xl/worksheets/sheet1.xml");
    // Portada de 4: el encabezado es la fila 5, los datos desde la 6.
    const ventas = estiloDe(hoja, 6);
    const costo = estiloDe(hoja, 7);
    const ganancia = estiloDe(hoja, 8);
    const total = estiloDe(hoja, 9);
    expect(ganancia).not.toBe(ventas);
    expect(ganancia).not.toBe(costo);
    expect(total).toBe(ganancia);
    // La alterna (la 2.ª de datos) se distingue de la 1.ª.
    expect(costo).not.toBe(ventas);
    const estilos = xml("xl/styles.xml");
    const xfs = Array.from(estilos.getElementsByTagName("cellXfs")[0].children);
    const bordes = Array.from(estilos.getElementsByTagName("borders")[0].children);
    const borde = bordes[Number(xfs[Number(ganancia)].getAttribute("borderId"))];
    expect(borde.getElementsByTagName("top")[0].getAttribute("style")).toBe("medium");
  });

  it("«Totalmente» no es un total, y «Totales» sí", () => {
    const { xml } = abrir([
      hojaReporte({ filas: [["Concepto", "Monto (Bs)"], ["Totalmente", 1], ["Totales", 2], ["Total general", 3]] }),
    ]);
    const hoja = xml("xl/worksheets/sheet1.xml");
    // 1.ª de datos = "dato"; la 2.ª sería "alterna" si no fuera total.
    expect(estiloDe(hoja, 7)).toBe(estiloDe(hoja, 8));
    expect(estiloDe(hoja, 6)).not.toBe(estiloDe(hoja, 7));
  });
});

describe("formato de los números", () => {
  const base = (filas: HojaNueva["filas"], extra: Partial<HojaNueva> = {}): HojaNueva => ({ nombre: "H", filas, ...extra });

  it("el título con (Bs) da formato de plata", () => {
    expect(formatoDeCelda(base([["Nombre", "Monto (Bs)"], ["a", 5]]), 1, 1)).toBe("bs");
  });

  it("el título con % da porcentaje", () => {
    expect(formatoDeCelda(base([["Nombre", "Margen %"], ["a", 5]]), 1, 1)).toBe("pct");
  });

  it("la etiqueta de la fila con (Bs) da plata cuando el título no dice nada", () => {
    const h = base([["Concepto", "Valor"], ["Ventas (Bs)", 5], ["Margen (%)", 20], ["% de mesas", 30], ["Tickets", 3]]);
    expect(formatoDeCelda(h, 1, 1)).toBe("bs");
    expect(formatoDeCelda(h, 2, 1)).toBe("pct");
    expect(formatoDeCelda(h, 3, 1)).toBe("pct");
    expect(formatoDeCelda(h, 4, 1)).toBe("numero");
  });

  it("la etiqueta sólo vale para columnas que no son la primera", () => {
    const h = base([["Concepto", "Valor"], ["Ventas (Bs)", 5]]);
    expect(formatoDeCelda(h, 1, 0)).toBe("numero");
  });

  it("el formato explícito de la columna gana sobre el título", () => {
    const h = base([["Nombre", "Monto (Bs)"], ["a", 5]], { formatos: [null, "numero"] });
    expect(formatoDeCelda(h, 1, 1)).toBe("numero");
  });

  it("una columna de texto sigue siendo texto aunque el título diga (Bs)", () => {
    const h = base([["Nombre", "Monto (Bs)"], ["a", 5]], { columnasTexto: [1] });
    expect(formatoDeCelda(h, 1, 1)).toBe("texto");
    expect(codigoDeFormato("texto", 5)).toBeNull();
  });

  it("el título manda sobre la etiqueta de la fila", () => {
    const h = base([["Concepto", "Margen %"], ["Ventas (Bs)", 5]]);
    expect(formatoDeCelda(h, 1, 1)).toBe("pct");
  });

  it("entero y decimal usan códigos distintos", () => {
    expect(codigoDeFormato("numero", 5)).toBe("#,##0");
    expect(codigoDeFormato("numero", 5.5)).toBe("#,##0.0##");
    expect(codigoDeFormato("pct", 94)).toBe('0"%";[Red]-0"%"');
    expect(codigoDeFormato("pct", 94.1)).toBe('0.0"%";[Red]-0.0"%"');
    expect(codigoDeFormato("bs", 3140)).toBe("#,##0.00;[Red]-#,##0.00");
    expect(codigoDeFormato("bs", 3140.5)).toBe("#,##0.00;[Red]-#,##0.00");
  });

  it("un texto queda texto: una celda de texto no lleva formato de número", () => {
    const { xml } = abrir([base([["Nombre", "Monto (Bs)"], ["Ana", 5]])]);
    const celdas = Array.from(xml("xl/worksheets/sheet1.xml").getElementsByTagName("c"));
    const texto = celdas.find((c) => c.getAttribute("r") === "A2")!;
    const estilos = xml("xl/styles.xml").getElementsByTagName("cellXfs")[0].children;
    expect(estilos[Number(texto.getAttribute("s"))].getAttribute("numFmtId")).toBe("0");
    const numero = celdas.find((c) => c.getAttribute("r") === "B2")!;
    expect(estilos[Number(numero.getAttribute("s"))].getAttribute("numFmtId")).not.toBe("0");
  });
});

describe("ancho de las columnas", () => {
  const hoja = (filas: HojaNueva["filas"], extra: Partial<HojaNueva> = {}): HojaNueva => ({ nombre: "H", filas, ...extra });

  it("el contenido largo ensancha la columna: «Consumidor final» ya no se corta", () => {
    const [ancho] = anchosDeColumnas(hoja([["Cliente"], ["Consumidor final"]]));
    expect(ancho).toBeGreaterThanOrEqual("Consumidor final".length + 2);
  });

  it("un número se mide como se va a ver, con separadores de miles y 2 decimales en Bs", () => {
    const [, ancho] = anchosDeColumnas(hoja([["a", "T (Bs)"], ["x", 1234567.5]]));
    // "1,234,567.50" son 12 caracteres.
    expect(ancho).toBe(14);
  });

  it("un encabezado largo se parte antes de pasar de 40", () => {
    const largo = "x".repeat(80);
    const [ancho] = anchosDeColumnas(hoja([[largo], ["a"]]));
    expect(ancho).toBe(42);
  });

  it("un encabezado corto en negrita pesa un poco más que sus letras", () => {
    const [ancho] = anchosDeColumnas(hoja([["Tiempo de mesa"], ["1"]]));
    expect(ancho).toBe(Math.ceil("Tiempo de mesa".length * 1.15 + 2 + 2));
  });

  it("nunca baja de 8", () => {
    expect(anchosDeColumnas(hoja([["a"], ["b"]]))[0]).toBe(8);
    expect(anchosDeColumnas(hoja([["a"], [null]]))[0]).toBeGreaterThanOrEqual(8);
  });

  it("el contenido no pasa de 60 pero el mínimo pedido sí (la Ayuda pide 110)", () => {
    expect(anchosDeColumnas(hoja([["a"], ["y".repeat(200)]]))[0]).toBe(60);
    expect(anchosDeColumnas(hoja([["a"], ["y".repeat(200)]], { anchos: [110] }))[0]).toBe(110);
  });

  it("el mínimo pedido gana cuando el contenido es más corto", () => {
    expect(anchosDeColumnas(hoja([["a"], ["b"]], { anchos: [25] }))[0]).toBe(25);
  });

  it("la portada y las filas de contexto no cuentan para el ancho", () => {
    const h = hoja([["Sucursal: " + "z".repeat(100)], ["Cliente"], ["Ana"]], {
      encabezadoEn: 1,
      portada: { titulo: "T".repeat(100), lineas: ["L".repeat(100)] },
    });
    expect(anchosDeColumnas(h)[0]).toBeLessThan(20);
  });

  it("de varias líneas mide la más larga", () => {
    const [ancho] = anchosDeColumnas(hoja([["a"], ["corta\n" + "l".repeat(20)]]));
    expect(ancho).toBe(22);
  });
});

describe("robustez", () => {
  it("un NaN o un Infinity queda como celda vacía, nunca como <v>NaN</v>", () => {
    const { texto } = abrir([{ nombre: "H", filas: [["a", "b", "c"], [NaN, Infinity, 5]] }]);
    const hoja = texto("xl/worksheets/sheet1.xml");
    expect(hoja).not.toMatch(/NaN|Infinity/);
    expect(hoja).toContain("<v>5</v>");
    // Y se lee de vuelta como vacío, no como "NaN".
    expect(leerXlsx(crearXlsx([{ nombre: "H", filas: [["a", "b", "c"], [NaN, Infinity, 5]] }]))[1]).toEqual(["", "", "5"]);
  });

  it("también en el estilo simple", () => {
    const { texto } = abrir([{ nombre: "H", filas: [["a", "b"], [NaN, 1]], estilo: "simple" }]);
    expect(texto("xl/worksheets/sheet1.xml")).not.toMatch(/NaN/);
  });

  it("los caracteres de control inválidos se sacan, y el tab y el salto de línea se quedan", () => {
    const sucio = "a\u0000b\u0008c\u000Bd\u000Ce\u001Ff\tg\nh";
    const { xml } = abrir([{ nombre: "H", filas: [["T"], [sucio]] }]);
    const t = Array.from(xml("xl/worksheets/sheet1.xml").getElementsByTagName("t")).map((n) => n.textContent);
    expect(t).toContain("abcdef\tg\nh");
  });

  it("un texto de más de 32.767 caracteres se corta ahí", () => {
    const { xml } = abrir([{ nombre: "H", filas: [["T"], ["x".repeat(40000)]] }]);
    const largo = Array.from(xml("xl/worksheets/sheet1.xml").getElementsByTagName("t")).map((n) => n.textContent!.length);
    expect(Math.max(...largo)).toBe(32767);
  });

  it("un nombre de hoja con & y comillas sigue siendo XML válido", () => {
    const { xml } = abrir([{ nombre: 'A&B "x"', filas: [["a", "b"], [1, 2]] }]);
    expect(xml("xl/workbook.xml").getElementsByTagName("sheet")[0].getAttribute("name")).toBe('A&B "x"');
  });

  it("sin filas no revienta", () => {
    const { xml } = abrir([{ nombre: "Vacía", filas: [] }]);
    expect(xml("xl/worksheets/sheet1.xml").getElementsByTagName("sheetData").length).toBe(1);
  });

  it("una fila vacía entre dos bloques queda como espacio, sin bordes", () => {
    const { xml } = abrir([{ nombre: "H", filas: [["a", "b"], [1, 2], [], [null, 3]] }]);
    const filas = Array.from(xml("xl/worksheets/sheet1.xml").getElementsByTagName("row")).map((f) => f.getAttribute("r"));
    expect(filas).toEqual(["1", "2", "4"]);
  });
});

describe("la plantilla (sin portada)", () => {
  const plantilla: HojaNueva = {
    nombre: "Productos",
    filas: [["Código", "Nombre", "Precio"], ["7790001234567", "Ibuprofeno", 12.5]],
    anchos: [18, 30, 12],
    columnasTexto: [0],
  };

  it("la fila 1 sigue siendo el encabezado y la cuadrícula queda visible", () => {
    const { xml } = abrir([plantilla]);
    const hoja = xml("xl/worksheets/sheet1.xml");
    expect(hoja.getElementsByTagName("row")[0].getAttribute("r")).toBe("1");
    expect(hoja.getElementsByTagName("sheetView")[0].hasAttribute("showGridLines")).toBe(false);
    expect(hoja.getElementsByTagName("pane")[0].getAttribute("ySplit")).toBe("1");
    expect(leerXlsx(crearXlsx([plantilla]))[0]).toEqual(["Código", "Nombre", "Precio"]);
  });

  it("las columnas de texto conservan lo escrito y el estilo Texto en la columna", () => {
    const { xml } = abrir([plantilla]);
    const col = xml("xl/worksheets/sheet1.xml").getElementsByTagName("col")[0];
    expect(col.getAttribute("style")).toBe("1");
    expect(leerXlsx(crearXlsx([plantilla]))[1][0]).toBe("7790001234567");
  });

  it("el estilo simple deja la hoja como antes: sin filtro, sin impresión y sin portada", () => {
    const filas: (string | number)[][] = [["Ayuda"]];
    for (let i = 0; i < 12; i++) filas.push([`línea ${i}`]);
    const { xml } = abrir([{ nombre: "Ayuda", filas, anchos: [110], estilo: "simple" }]);
    const hoja = raiz(xml("xl/worksheets/sheet1.xml"));
    expect(hijosDe(hoja)).toEqual(["sheetViews", "cols", "sheetData"]);
    expect(Number(hoja.getElementsByTagName("col")[0].getAttribute("width"))).toBe(110);
    expect(xml("xl/workbook.xml").getElementsByTagName("definedName").length).toBe(0);
    // El título va en negrita con Texto (el 2 de siempre), nada de relleno verde.
    expect(hoja.getElementsByTagName("c")[0].getAttribute("s")).toBe("2");
  });
});

describe("porcentajes de una columna con los mismos decimales", () => {
  /** El código de formato de número de una celda ("A2"), leído del styles.xml. */
  function codigoDe(hojas: HojaNueva[], ref: string): string {
    const { xml } = abrir(hojas);
    const celda = Array.from(xml("xl/worksheets/sheet1.xml").getElementsByTagName("c")).find((c) => c.getAttribute("r") === ref)!;
    const xf = xml("xl/styles.xml").getElementsByTagName("cellXfs")[0].children[Number(celda.getAttribute("s"))];
    const id = xf.getAttribute("numFmtId");
    const fmt = Array.from(xml("xl/styles.xml").getElementsByTagName("numFmt")).find((n) => n.getAttribute("numFmtId") === id);
    return fmt?.getAttribute("formatCode") ?? "";
  }
  const ENTERO = '0"%";[Red]-0"%"';
  const DECIMAL = '0.0"%";[Red]-0.0"%"';

  it("si algún porcentaje de la columna tiene decimales, todos llevan uno (el 100 % también)", () => {
    // Estado de resultado: "100%" arriba y "59.8%" abajo dejaba la columna desalineada.
    const h: HojaNueva = { nombre: "H", filas: [["Concepto", "% de las ventas"], ["Ventas", 100], ["Costo", 59.8], ["Gastos", 20]] };
    expect(columnasPctConDecimales(h).has(1)).toBe(true);
    expect(codigoDe([h], "B2")).toBe(DECIMAL);
    expect(codigoDe([h], "B3")).toBe(DECIMAL);
    expect(codigoDe([h], "B4")).toBe(DECIMAL);
  });

  it("si ninguno tiene decimales, van todos enteros", () => {
    const h: HojaNueva = { nombre: "H", filas: [["Concepto", "% de las ventas"], ["Ventas", 100], ["Costo", 60]] };
    expect(columnasPctConDecimales(h).size).toBe(0);
    expect(codigoDe([h], "B2")).toBe(ENTERO);
    expect(codigoDe([h], "B3")).toBe(ENTERO);
  });

  it("es por columna: los decimales de una no pasan a la otra", () => {
    const h: HojaNueva = { nombre: "H", filas: [["Producto", "Margen (%)", "Peso (%)"], ["a", 12.5, 50], ["b", 40, 50]] };
    expect(codigoDe([h], "B3")).toBe(DECIMAL);
    expect(codigoDe([h], "C2")).toBe(ENTERO);
  });

  it("en una columna Valor que mezcla plata y porcentajes sólo cuentan los porcentajes", () => {
    // Los 1234.56 son Bs: no hacen que el 20 % pase a "20.0%".
    const h: HojaNueva = { nombre: "H", filas: [["Concepto", "Valor"], ["Ventas (Bs)", 1234.56], ["Margen (%)", 20], ["Otro (%)", 30]] };
    expect(columnasPctConDecimales(h).size).toBe(0);
    expect(codigoDe([h], "B3")).toBe(ENTERO);
  });

  it("sin el tercer argumento decide el valor, como antes; con él, la columna", () => {
    expect(codigoDeFormato("pct", 100)).toBe(ENTERO);
    expect(codigoDeFormato("pct", 100, true)).toBe(DECIMAL);
    expect(codigoDeFormato("pct", 59.8, false)).toBe(ENTERO);
    expect(codigoDeFormato("bs", 3, true)).toBe("#,##0.00;[Red]-#,##0.00");
  });

});
