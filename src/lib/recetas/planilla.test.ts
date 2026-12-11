import { describe, expect, it } from "vitest";
import { costoCantidad, costoRenglon } from "./calculo";
import {
  MAX_RENGLONES,
  alternarPuro,
  armarFilas,
  cambiados,
  cambiarUnidadDeFila,
  cambio,
  claveFila,
  costoLlevarDelPlato,
  cuentaDelPlato,
  cuerpoDe,
  enOrden,
  escribirCelda,
  filaNueva,
  insumosDePlanilla,
  lineasDe,
  lleva,
  porcionesValidas,
  problemasDe,
  puroDeFila,
} from "./planilla";
import type { FilaPlanilla } from "./planilla";
import type { GrupoReceta, InsumoReceta, LineaRecetaPlato, RecetaPlato } from "./tipos";

/**
 * La lógica de la «Planilla de recetas» (CONTRATO-planilla-recetas, 28-nov):
 * las filas desde varias recetas, leer una celda, lo que no deja guardar, qué
 * plato cambió, el cuerpo del PUT y el «puro» de cada fila.
 */

const INSUMOS: InsumoReceta[] = [
  { id: 1, nombre: "Aceite", unidad: "Litro", porcionNombre: "porción", rindeCantidad: 20, rindePorciones: 500, configurado: true, seCuenta: false, partes: null, costoPorcion: 0.62 },
  { id: 2, nombre: "Arroz", unidad: "Kilogramo", porcionNombre: "porción", rindeCantidad: 1, rindePorciones: 12, configurado: true, seCuenta: false, partes: null, costoPorcion: 0.525 },
  { id: 3, nombre: "Papa", unidad: "Kilogramo", porcionNombre: "porción", rindeCantidad: 1, rindePorciones: 4, configurado: true, seCuenta: false, partes: null, costoPorcion: 0.8 },
  { id: 4, nombre: "Plátano", unidad: "Unidad", porcionNombre: "porción", rindeCantidad: 1, rindePorciones: 2, configurado: true, seCuenta: false, partes: null, costoPorcion: 1.25 },
  { id: 5, nombre: "Pollo", unidad: "Unidad", porcionNombre: "presa", rindeCantidad: 1, rindePorciones: 8, configurado: true, seCuenta: true, partes: "POLLO_8", costoPorcion: 4.6125 },
  { id: 6, nombre: "Yuca", unidad: "Kilogramo", porcionNombre: "porción", rindeCantidad: 1, rindePorciones: 6, configurado: true, seCuenta: false, partes: null, costoPorcion: null },
  { id: 7, nombre: "Comino", unidad: "Kilogramo", porcionNombre: null, rindeCantidad: null, rindePorciones: null, configurado: false, seCuenta: false, partes: null, costoPorcion: null },
  { id: 8, nombre: "Pollo criollo", unidad: "Unidad", porcionNombre: "presa", rindeCantidad: 1, rindePorciones: 8, configurado: true, seCuenta: true, partes: "POLLO_8", costoPorcion: 5 },
];

function linea(insumoId: number, grupo: GrupoReceta, porciones: number, puro = false): LineaRecetaPlato {
  const i = INSUMOS.find((x) => x.id === insumoId)!;
  return {
    insumoId,
    nombre: i.nombre,
    grupo,
    porciones,
    puro,
    porcionNombre: i.porcionNombre,
    unidad: i.unidad,
    rindeCantidad: i.rindeCantidad,
    rindePorciones: i.rindePorciones,
    partes: i.partes,
    seCuenta: i.seCuenta,
    costoPorcion: i.costoPorcion,
    costo: costoRenglon(i.costoPorcion, porciones),
  };
}

function receta(platoId: number, nombre: string, lineas: LineaRecetaPlato[], conReceta = true): RecetaPlato {
  return {
    platoId,
    nombre,
    precio: 30,
    conReceta,
    lineas,
    costo: 0,
    costoMinimo: 0,
    costoMaximo: 0,
    alcanza: null,
    limite: null,
    sinCosto: [],
  };
}

/** El chico: aceite; arroz y papa (las dos pueden ir «puro»); dos presas. */
const CHICO = receta(1, "Chico", [
  linea(1, "FIJO", 1),
  linea(2, "GUARNICION", 1, true),
  linea(3, "GUARNICION", 1, true),
  linea(5, "PRESA", 2),
]);
/** El grande, en otro orden: el arroz va con lo fijo (no se puede quitar), la papa sin «puro», y suma plátano. */
const GRANDE = receta(2, "Grande", [
  linea(1, "FIJO", 2),
  linea(3, "GUARNICION", 2),
  linea(2, "FIJO", 2),
  linea(4, "GUARNICION", 1),
  linea(5, "PRESA", 4),
]);
/** Un plato que todavía no tiene receta. */
const NUEVO = receta(3, "Nuevo", [], false);

const fila = (filas: FilaPlanilla[], grupo: GrupoReceta, insumoId: number) =>
  filas.find((f) => f.grupo === grupo && f.insumoId === insumoId)!;
/** Escribe en una celda y devuelve todas las filas. */
const escribir = (filas: FilaPlanilla[], grupo: GrupoReceta, insumoId: number, platoId: number, texto: string) =>
  filas.map((f) => (f.grupo === grupo && f.insumoId === insumoId ? escribirCelda(f, platoId, texto) : f));
const todosVigentes = () => true;

describe("leer una celda", () => {
  it("con coma o punto, más de 0, hasta 1000 y con 3 decimales como mucho (la regla del editor)", () => {
    expect(porcionesValidas("1")).toBe(1);
    expect(porcionesValidas("0,5")).toBe(0.5);
    expect(porcionesValidas("1.5")).toBe(1.5);
    expect(porcionesValidas(" 2 ")).toBe(2);
    expect(porcionesValidas("0,125")).toBe(0.125);
    expect(porcionesValidas("1000")).toBe(1000);
    expect(porcionesValidas("1001")).toBeNull();
    expect(porcionesValidas("0")).toBeNull();
    expect(porcionesValidas("-1")).toBeNull();
    expect(porcionesValidas("0,0005")).toBeNull();
    expect(porcionesValidas("dos")).toBeNull();
    expect(porcionesValidas("")).toBeNull();
    expect(porcionesValidas(undefined)).toBeNull();
  });

  it("vacía (o con espacios) es que ese plato no lo lleva", () => {
    const f = { ...filaNueva(1, "FIJO"), celdas: { 1: "2", 2: "", 3: "  " } };
    expect(lleva(f, 1)).toBe(true);
    expect(lleva(f, 2)).toBe(false);
    expect(lleva(f, 3)).toBe(false);
    expect(lleva(f, 4)).toBe(false);
  });
});

describe("armar las filas", () => {
  it("las del primer plato en su orden, después las que suman los demás; en pantalla, por parte", () => {
    const filas = armarFilas([CHICO, GRANDE]);
    expect(filas.map(claveFila)).toEqual(["FIJO:1", "GUARNICION:2", "GUARNICION:3", "PRESA:5", "FIJO:2", "GUARNICION:4"]);
    expect(enOrden(filas).map(claveFila)).toEqual([
      "FIJO:1",
      "FIJO:2",
      "GUARNICION:2",
      "GUARNICION:3",
      "GUARNICION:4",
      "PRESA:5",
    ]);
    // Lo que no está en una receta queda vacío en ese plato.
    expect(fila(filas, "FIJO", 1).celdas).toEqual({ 1: "1", 2: "2" });
    expect(fila(filas, "GUARNICION", 4).celdas).toEqual({ 2: "1" });
    expect(fila(filas, "PRESA", 5).celdas).toEqual({ 1: "2", 2: "4" });
  });

  it("un insumo que dos platos llevan en partes distintas son dos filas", () => {
    const filas = armarFilas([CHICO, GRANDE]);
    expect(fila(filas, "GUARNICION", 2).celdas).toEqual({ 1: "1" });
    expect(fila(filas, "FIJO", 2).celdas).toEqual({ 2: "2" });
  });

  it("con el otro plato primero, manda su orden", () => {
    expect(armarFilas([GRANDE, CHICO]).map(claveFila)).toEqual([
      "FIJO:1",
      "GUARNICION:3",
      "FIJO:2",
      "GUARNICION:4",
      "PRESA:5",
      "GUARNICION:2",
    ]);
  });
});

describe("el «puro» de la fila", () => {
  it("sí o no si todos los platos que la llevan coinciden; si no, «en algunos»", () => {
    const filas = armarFilas([CHICO, GRANDE]);
    expect(puroDeFila(fila(filas, "GUARNICION", 2))).toBe("si");
    expect(puroDeFila(fila(filas, "GUARNICION", 3))).toBe("algunos");
    expect(puroDeFila(fila(filas, "GUARNICION", 4))).toBe("no");
  });

  it("al tocarlo pasa a sí (o a no) en todos los platos que la llevan; desde «en algunos», a sí", () => {
    const papa = fila(armarFilas([CHICO, GRANDE]), "GUARNICION", 3);
    const si = alternarPuro(papa);
    expect(puroDeFila(si)).toBe("si");
    expect(si.puro).toEqual({ 1: true, 2: true });
    const no = alternarPuro(si);
    expect(puroDeFila(no)).toBe("no");
    expect(no.puro).toEqual({ 1: false, 2: false });
  });

  it("una celda nueva toma el de la fila; con «en algunos», no", () => {
    const filas = armarFilas([CHICO, GRANDE]);
    // El arroz se puede pedir puro en el único que lo lleva: el plato que lo suma, también.
    expect(escribirCelda(fila(filas, "GUARNICION", 2), 3, "1").puro[3]).toBe(true);
    // La papa, en algunos: el que la suma, no.
    expect(escribirCelda(fila(filas, "GUARNICION", 3), 3, "1").puro[3]).toBe(false);
    expect(escribirCelda(fila(filas, "GUARNICION", 4), 1, "1").puro[1]).toBe(false);
  });

  it("cada plato conserva el suyo mientras no se toque, aunque se borre el número y se vuelva a escribir", () => {
    let papa = fila(armarFilas([CHICO, GRANDE]), "GUARNICION", 3);
    papa = escribirCelda(papa, 1, "");
    // Sólo la lleva el grande (sin «puro»).
    expect(puroDeFila(papa)).toBe("no");
    papa = escribirCelda(papa, 1, "2");
    expect(papa.puro[1]).toBe(true);
    expect(puroDeFila(papa)).toBe("algunos");
  });

  it("después de tocar la fila, el que la empieza a llevar toma lo nuevo", () => {
    const platano = alternarPuro(fila(armarFilas([CHICO, GRANDE]), "GUARNICION", 4));
    expect(puroDeFila(platano)).toBe("si");
    expect(escribirCelda(platano, 1, "1").puro[1]).toBe(true);
  });

  it("una fila nueva arranca en no; si se toca antes de escribir, el número entra con sí", () => {
    const nueva = filaNueva(6, "GUARNICION");
    expect(puroDeFila(nueva)).toBe("no");
    const tocada = alternarPuro(nueva);
    expect(puroDeFila(tocada)).toBe("si");
    expect(escribirCelda(tocada, 1, "1").puro[1]).toBe(true);
    expect(escribirCelda(nueva, 1, "1").puro[1]).toBe(false);
  });

  it("si nadie la lleva, dice lo que decían todos los que la traían", () => {
    let arroz = fila(armarFilas([CHICO, GRANDE]), "GUARNICION", 2);
    arroz = escribirCelda(arroz, 1, "");
    expect(puroDeFila(arroz)).toBe("si");
  });
});

describe("qué platos cambiaron", () => {
  it("sin tocar nada, ninguno (aunque el segundo traía sus renglones en otro orden)", () => {
    expect(cambiados(armarFilas([CHICO, GRANDE]), [CHICO, GRANDE])).toEqual([]);
  });

  it("un número, sólo ese plato; el mismo número escrito de otra forma no es un cambio", () => {
    const filas = armarFilas([CHICO, GRANDE]);
    expect(cambiados(escribir(filas, "FIJO", 1, 1, "2"), [CHICO, GRANDE])).toEqual([CHICO]);
    expect(cambiados(escribir(filas, "FIJO", 1, 1, "1,0"), [CHICO, GRANDE])).toEqual([]);
    expect(cambiados(escribir(filas, "FIJO", 1, 2, "2.000"), [CHICO, GRANDE])).toEqual([]);
  });

  it("el «puro», la parte, sacar un insumo o un texto que no vale también son cambios", () => {
    const filas = armarFilas([CHICO, GRANDE]);
    // Tocar el «puro» de la papa cambia el grande (el chico ya la tenía en sí).
    const conPuro = filas.map((f) => (claveFila(f) === "GUARNICION:3" ? alternarPuro(f) : f));
    expect(cambiados(conPuro, [CHICO, GRANDE])).toEqual([GRANDE]);
    // El arroz del chico pasa de lo que se puede quitar a lo fijo.
    const deParte = escribir(escribir(filas, "GUARNICION", 2, 1, ""), "FIJO", 2, 1, "1");
    expect(cambio(deParte, CHICO)).toBe(true);
    expect(cambio(escribir(filas, "PRESA", 5, 2, ""), GRANDE)).toBe(true);
    expect(cambio(escribir(filas, "PRESA", 5, 2, "cuatro"), GRANDE)).toBe(true);
  });

  it("un plato sin receta que sigue vacío no cambió", () => {
    expect(cambio(armarFilas([CHICO, NUEVO]), NUEVO)).toBe(false);
  });
});

describe("el cuerpo del PUT", () => {
  it("todos los renglones del plato en el orden de la planilla, «Con receta»", () => {
    const filas = armarFilas([CHICO, GRANDE]);
    expect(cuerpoDe(filas, GRANDE)).toEqual({
      conReceta: true,
      lineas: [
        { insumoId: 1, porciones: 2, grupo: "FIJO", puro: false },
        { insumoId: 2, porciones: 2, grupo: "FIJO", puro: false },
        { insumoId: 3, porciones: 2, grupo: "GUARNICION", puro: false },
        { insumoId: 4, porciones: 1, grupo: "GUARNICION", puro: false },
        { insumoId: 5, porciones: 4, grupo: "PRESA", puro: false },
      ],
    });
    expect(lineasDe(escribir(filas, "FIJO", 1, 1, "0,5"), 1)).toEqual([
      { insumoId: 1, porciones: 0.5, grupo: "FIJO", puro: false },
      { insumoId: 2, porciones: 1, grupo: "GUARNICION", puro: true },
      { insumoId: 3, porciones: 1, grupo: "GUARNICION", puro: true },
      { insumoId: 5, porciones: 2, grupo: "PRESA", puro: false },
    ]);
  });

  it("el «puro» sólo va en lo que se puede quitar", () => {
    const fijoConPuro: FilaPlanilla = { ...filaNueva(1, "FIJO"), celdas: { 9: "1" }, puro: { 9: true } };
    expect(lineasDe([fijoConPuro], 9)).toEqual([{ insumoId: 1, porciones: 1, grupo: "FIJO", puro: false }]);
  });

  it("un plato sin receta que se arma pasa a «Con receta»; uno que queda vacío se guarda sin receta", () => {
    const filas = escribir(armarFilas([CHICO, NUEVO]), "GUARNICION", 2, 3, "1");
    expect(cuerpoDe(filas, NUEVO)).toEqual({
      conReceta: true,
      lineas: [{ insumoId: 2, porciones: 1, grupo: "GUARNICION", puro: true }],
    });
    // Uno sin receta que traía renglones guardados (volvió a Elaborado) y se vació.
    const viejo = receta(4, "Viejo", [linea(1, "FIJO", 1)], false);
    const vaciado = escribir(armarFilas([viejo]), "FIJO", 1, 4, "");
    expect(cambio(vaciado, viejo)).toBe(true);
    expect(cuerpoDe(vaciado, viejo)).toEqual({ conReceta: false, lineas: [] });
  });
});

describe("lo que no se puede guardar", () => {
  const recetas = [CHICO, GRANDE, NUEVO];

  it("lo que se trajo se puede guardar", () => {
    expect(problemasDe(armarFilas(recetas), recetas, todosVigentes)).toEqual([]);
  });

  it("un número que no vale en una celda", () => {
    for (const texto of ["0", "1001", "0,0005", "medio"]) {
      expect(problemasDe(escribir(armarFilas(recetas), "PRESA", 5, 2, texto), recetas, todosVigentes)).toEqual([
        { tipo: "numero", platoId: 2, insumoId: 5, grupo: "PRESA" },
      ]);
    }
  });

  it("el mismo insumo dos veces en un plato (en dos partes)", () => {
    const filas = escribir(armarFilas(recetas), "GUARNICION", 2, 2, "1");
    expect(problemasDe(filas, recetas, todosVigentes)).toEqual([{ tipo: "dosVeces", platoId: 2, insumoId: 2 }]);
  });

  it("un insumo puede ir en el plato y además en «Sólo para llevar»", () => {
    const filas = escribir(armarFilas(recetas), "LLEVAR", 2, 2, "1");
    expect(problemasDe(filas, recetas, todosVigentes)).toEqual([]);
  });

  it("dos insumos con presas en el mismo plato", () => {
    const filas = [...armarFilas(recetas), escribirCelda(filaNueva(8, "PRESA"), 1, "2")];
    expect(problemasDe(filas, recetas, todosVigentes)).toEqual([{ tipo: "presas", platoId: 1 }]);
  });

  it("un plato con receta que quedó sin insumos; uno sin receta vacío, no", () => {
    let filas = armarFilas(recetas);
    for (const f of filas) filas = escribir(filas, f.grupo, f.insumoId, 1, "");
    expect(problemasDe(filas, recetas, todosVigentes)).toEqual([{ tipo: "sinInsumos", platoId: 1 }]);
  });

  it("más de 40 insumos en un plato", () => {
    const muchas = Array.from({ length: MAX_RENGLONES + 1 }, (_, i) => escribirCelda(filaNueva(100 + i, "FIJO"), 3, "1"));
    expect(problemasDe(muchas, [NUEVO], todosVigentes)).toEqual([{ tipo: "muchos", platoId: 3 }]);
    expect(problemasDe(muchas.slice(1), [NUEVO], todosVigentes)).toEqual([]);
  });

  it("un insumo que ya no está entre los vigentes y sigue con número, en cada plato que lo tiene", () => {
    const sinPlatano = (id: number) => id !== 4;
    expect(problemasDe(armarFilas(recetas), recetas, sinPlatano)).toEqual([{ tipo: "fuera", platoId: 2, insumoId: 4 }]);
    // Al vaciar su celda, ya no.
    expect(problemasDe(escribir(armarFilas(recetas), "GUARNICION", 4, 2, ""), recetas, sinPlatano)).toEqual([]);
  });
});

describe("los insumos y lo que cuesta cada plato", () => {
  it("cada insumo, de la lista o, si se dio de baja, de la receta que lo trae", () => {
    const insumos = insumosDePlanilla(
      INSUMOS.filter((i) => i.id !== 4),
      [CHICO, GRANDE],
    );
    expect(insumos.get(2)).toMatchObject({ nombre: "Arroz", costoPorcion: 0.525, vigente: true, unidad: "Kilogramo" });
    expect(insumos.get(4)).toMatchObject({ nombre: "Plátano", costoPorcion: 1.25, vigente: false });
    // Sin su rinde completo no se puede usar, aunque esté en la lista.
    expect(insumos.get(7)).toMatchObject({ nombre: "Comino", vigente: false, porcionNombre: "porción" });
  });

  it("el costo del plato es `costoPlato` de sus renglones; un insumo sin costo lo deja incompleto", () => {
    const insumos = insumosDePlanilla(INSUMOS, [CHICO, GRANDE]);
    const filas = armarFilas([CHICO, GRANDE]);
    // 0,62 + 0,53 + 0,80 + 9,23
    expect(cuentaDelPlato(filas, 1, insumos)).toEqual({ costo: 11.18, incompleto: false });
    const conYuca = [...filas, escribirCelda(filaNueva(6, "FIJO"), 1, "1")];
    expect(cuentaDelPlato(conYuca, 1, insumos)).toEqual({ costo: 11.18, incompleto: true });
    // Lo que no vale cuenta 0, como en el editor.
    expect(cuentaDelPlato(escribir(filas, "PRESA", 5, 1, "dos"), 1, insumos)).toEqual({ costo: 1.95, incompleto: false });
  });
});

describe("el plato que sólo lleva empaques", () => {
  it("cuesta lo que dice su ficha, no la bandeja", () => {
    const insumos = insumosDePlanilla(INSUMOS, [CHICO, GRANDE]);
    const filas = [escribirCelda(filaNueva(2, "LLEVAR"), 9, "1")];
    expect(cuentaDelPlato(filas, 9, insumos, 12)).toEqual({ costo: 12, incompleto: false });
    // Con algo en el plato, el costo vuelve a salir de la receta.
    const conPlato = [...filas, escribirCelda(filaNueva(1, "FIJO"), 9, "1")];
    expect(cuentaDelPlato(conPlato, 9, insumos, 12).costo).toBe(0.62);
  });
});

// ── Filas por cantidad (CONTRATO-produccion-mermas §2.3, 29-nov) ─────────────

describe("una fila por cantidad", () => {
  /** Lo que cuesta la unidad base de cada insumo (el costo de su ficha): el kilo de arroz, el litro de aceite… */
  const COSTO_BASE: Record<number, number> = { 1: 15.5, 2: 6.3, 3: 3.2, 4: 2.5, 5: 36.9, 8: 40 };
  const CON_BASE: InsumoReceta[] = INSUMOS.map((i) => ({ ...i, costoBase: COSTO_BASE[i.id] ?? null }));

  /** Un renglón guardado por cantidad, en la unidad base del insumo. */
  function porCantidad(insumoId: number, grupo: GrupoReceta, cantidad: number, puro = false): LineaRecetaPlato {
    const i = CON_BASE.find((x) => x.id === insumoId)!;
    return {
      ...linea(insumoId, grupo, 1, puro),
      porciones: null,
      cantidad,
      costoBase: i.costoBase,
      costo: costoCantidad(i.costoBase, cantidad),
    };
  }

  /** El mediano: 40 ml de aceite y 5 g de comino (sin rinde) en lo de siempre; 150 g de arroz que se pueden quitar. */
  const MEDIANO = receta(5, "Mediano", [
    porCantidad(1, "FIJO", 0.04),
    porCantidad(7, "FIJO", 0.005),
    porCantidad(2, "GUARNICION", 0.15, true),
  ]);
  const filaDe = (filas: FilaPlanilla[], clave: string) => filas.find((f) => claveFila(f) === clave)!;

  it("lo que unos platos llevan por porciones y otros por cantidad va en filas distintas del mismo insumo", () => {
    const filas = armarFilas([CHICO, MEDIANO]);
    expect(filas.map(claveFila)).toEqual([
      "FIJO:1",
      "GUARNICION:2",
      "GUARNICION:3",
      "PRESA:5",
      "FIJO:1:cantidad",
      "FIJO:7:cantidad",
      "GUARNICION:2:cantidad",
    ]);
    expect(filaDe(filas, "FIJO:1").unidad).toBe("PORCION");
    expect(filaDe(filas, "FIJO:1").celdas).toEqual({ 1: "1" });
    // Menos de un litro (o de un kilo): en mililitros (o gramos).
    expect(filaDe(filas, "FIJO:1:cantidad")).toMatchObject({ unidad: "CHICA", celdas: { 5: "40" } });
    expect(filaDe(filas, "FIJO:7:cantidad")).toMatchObject({ unidad: "CHICA", celdas: { 5: "5" } });
    expect(filaDe(filas, "GUARNICION:2:cantidad")).toMatchObject({ unidad: "CHICA", celdas: { 5: "150" }, puro: { 5: true } });
  });

  it("la unidad de la fila sirve a todos sus platos: en gramos si todos llevan menos de un kilo; si no, en kilos", () => {
    const grande = receta(6, "Grande", [porCantidad(2, "GUARNICION", 1.2)]);
    const enGramos = armarFilas([MEDIANO, grande]);
    expect(filaDe(enGramos, "GUARNICION:2:cantidad")).toMatchObject({ unidad: "CHICA", celdas: { 5: "150", 6: "1200" } });
    const enKilos = armarFilas([grande, receta(7, "Familiar", [porCantidad(2, "GUARNICION", 2.5)])]);
    expect(filaDe(enKilos, "GUARNICION:2:cantidad")).toMatchObject({ unidad: "BASE", celdas: { 6: "1.2", 7: "2.5" } });
  });

  it("el cuerpo del PUT manda `cantidad` en la unidad base, y las porciones como siempre", () => {
    const filas = armarFilas([CHICO, MEDIANO]);
    expect(cuerpoDe(filas, MEDIANO)).toEqual({
      conReceta: true,
      lineas: [
        { insumoId: 1, cantidad: 0.04, grupo: "FIJO", puro: false },
        { insumoId: 7, cantidad: 0.005, grupo: "FIJO", puro: false },
        { insumoId: 2, cantidad: 0.15, grupo: "GUARNICION", puro: true },
      ],
    });
    // El chico, por porciones: el mismo cuerpo de siempre (sin `cantidad`).
    expect(lineasDe(filas, 1)[0]).toEqual({ insumoId: 1, porciones: 1, grupo: "FIJO", puro: false });
    expect(lineasDe(filas, 1)[0]).not.toHaveProperty("cantidad");
  });

  it("cambiar la unidad de la fila convierte todas sus celdas; al volver, vuelve lo escrito", () => {
    const arroz = filaDe(armarFilas([CHICO, MEDIANO]), "GUARNICION:2");
    const conVacia = escribirCelda(arroz, 9, "");
    const enGramos = cambiarUnidadDeFila(conVacia, "CHICA", INSUMOS[1]);
    // 1 porción de un arroz que rinde 12 por kilo son 83 g; lo vacío queda vacío.
    expect(enGramos).toMatchObject({ unidad: "CHICA", celdas: { 1: "83", 9: "" } });
    expect(cambiarUnidadDeFila(enGramos, "BASE", INSUMOS[1]).celdas[1]).toBe("0.083");
    expect(cambiarUnidadDeFila(enGramos, "PORCION", INSUMOS[1]).celdas[1]).toBe("1");
    // La clave no cambia con la unidad: la fila sigue siendo la misma.
    expect(claveFila(enGramos)).toBe("GUARNICION:2");
    expect(cambiarUnidadDeFila(enGramos, "CHICA", INSUMOS[1])).toBe(enGramos);
  });

  it("qué cambió: de gramos a kilos nada; de porciones a gramos, sí (se manda otra cosa)", () => {
    const filas = armarFilas([CHICO, MEDIANO]);
    expect(cambiados(filas, [CHICO, MEDIANO])).toEqual([]);
    const enKilos = filas.map((f) => (claveFila(f) === "GUARNICION:2:cantidad" ? cambiarUnidadDeFila(f, "BASE", INSUMOS[1]) : f));
    expect(filaDe(enKilos, "GUARNICION:2:cantidad").celdas[5]).toBe("0.15");
    expect(cambiados(enKilos, [CHICO, MEDIANO])).toEqual([]);
    const chicoEnGramos = filas.map((f) => (claveFila(f) === "GUARNICION:2" ? cambiarUnidadDeFila(f, "CHICA", INSUMOS[1]) : f));
    expect(cambiados(chicoEnGramos, [CHICO, MEDIANO])).toEqual([CHICO]);
    expect(lineasDe(chicoEnGramos, 1)[1]).toEqual({ insumoId: 2, cantidad: 0.083, grupo: "GUARNICION", puro: true });
    // Otro número en gramos sí es un cambio.
    const otro = filas.map((f) => (claveFila(f) === "FIJO:7:cantidad" ? escribirCelda(f, 5, "10") : f));
    expect(cambiados(otro, [CHICO, MEDIANO])).toEqual([MEDIANO]);
  });

  it("lo que no deja guardar: gramos que no son enteros, y el mismo insumo por porciones y por cantidad en un plato", () => {
    const filas = armarFilas([CHICO, MEDIANO]);
    const recetas = [CHICO, MEDIANO];
    const comoSiempre = (id: number, enCantidad: boolean) => enCantidad || INSUMOS.find((i) => i.id === id)!.configurado;
    // El comino no tiene rinde: por cantidad se puede usar igual.
    expect(problemasDe(filas, recetas, comoSiempre)).toEqual([]);
    const medioGramo = filas.map((f) => (claveFila(f) === "FIJO:7:cantidad" ? escribirCelda(f, 5, "2,5") : f));
    expect(problemasDe(medioGramo, recetas, comoSiempre)).toEqual([
      { tipo: "numero", platoId: 5, insumoId: 7, grupo: "FIJO", unidad: "CHICA" },
    ]);
    // El chico ya lleva arroz por porciones en lo que se puede quitar: dos veces.
    const dosVeces = filas.map((f) => (claveFila(f) === "GUARNICION:2:cantidad" ? escribirCelda(f, 1, "100") : f));
    expect(problemasDe(dosVeces, recetas, comoSiempre)).toEqual([{ tipo: "dosVeces", platoId: 1, insumoId: 2 }]);
    // Por porciones, un insumo sin rinde no se puede usar.
    const cominoEnPorciones = [...filas, escribirCelda(filaNueva(7, "GUARNICION"), 1, "1")];
    expect(problemasDe(cominoEnPorciones, recetas, comoSiempre)).toEqual([{ tipo: "fuera", platoId: 1, insumoId: 7 }]);
  });

  it("cada insumo con lo que cuesta su unidad base, y si se puede usar por cantidad aunque no tenga rinde", () => {
    const insumos = insumosDePlanilla(CON_BASE, [MEDIANO]);
    expect(insumos.get(2)).toMatchObject({ costoBase: 6.3, vigente: true, enLista: true, configurado: true });
    expect(insumos.get(7)).toMatchObject({ costoBase: null, vigente: false, enLista: true, configurado: false });
    // Dado de baja: ni por porciones ni por cantidad.
    expect(insumosDePlanilla(CON_BASE.filter((i) => i.id !== 2), [MEDIANO]).get(2)).toMatchObject({
      vigente: false,
      enLista: false,
      costoBase: 6.3,
    });
  });

  it("lo que cuesta el plato: la unidad base por la cantidad; el comino, sin compras, lo deja incompleto", () => {
    const insumos = insumosDePlanilla(CON_BASE, [CHICO, MEDIANO]);
    const filas = armarFilas([CHICO, MEDIANO]);
    // Aceite 15,50 × 0,04 = 0,62 · arroz 6,30 × 0,15 = 0,945 → 0,95 · comino sin costo.
    expect(cuentaDelPlato(filas, 5, insumos)).toEqual({ costo: 1.57, incompleto: true });
    // El chico, por porciones, como siempre.
    expect(cuentaDelPlato(filas, 1, insumos)).toEqual({ costo: 11.18, incompleto: false });
  });
});

describe("«Sólo para llevar» en la planilla (CONTRATO-para-llevar §7.4)", () => {
  // El chico lleva además 2 porciones de papa (0,80 c/u) como empaque de ejemplo; el grande, nada.
  const CHICO_LLEVAR = receta(1, "Chico", [...CHICO.lineas, linea(3, "LLEVAR", 2)]);
  const recetas = [CHICO_LLEVAR, GRANDE];

  it("las filas LLEVAR salen de la receta, van al final y no llevan «puro»", () => {
    const filas = armarFilas(recetas);
    const llevar = filas.find((f) => f.grupo === "LLEVAR")!;
    expect(llevar).toMatchObject({ clave: "LLEVAR:3", insumoId: 3, unidad: "PORCION", celdas: { 1: "2" } });
    expect(enOrden(filas).at(-1)).toBe(llevar);
    expect(lineasDe(filas, 1).at(-1)).toEqual({ insumoId: 3, porciones: 2, grupo: "LLEVAR", puro: false });
    // La papa de la guarnición y la de llevar son filas distintas del mismo insumo.
    expect(filas.filter((f) => f.insumoId === 3).map((f) => f.grupo)).toEqual(["GUARNICION", "LLEVAR"]);
  });

  it("el total del plato es el de mesa y «Para llevar» va aparte (null si no lo lleva)", () => {
    const insumos = insumosDePlanilla(INSUMOS, recetas);
    const filas = armarFilas(recetas);
    expect(cuentaDelPlato(filas, 1, insumos)).toEqual({ costo: 11.18, incompleto: false });
    expect(costoLlevarDelPlato(filas, 1, insumos)).toBe(1.6);
    expect(costoLlevarDelPlato(filas, 2, insumos)).toBeNull();
  });

  it("agregar una fila LLEVAR y escribirla cambia sólo a ese plato", () => {
    const filas = [...armarFilas([CHICO, GRANDE]), escribirCelda(filaNueva(1, "LLEVAR"), 2, "1")];
    expect(cambiados(filas, [CHICO, GRANDE]).map((r) => r.platoId)).toEqual([2]);
    expect(cuerpoDe(filas, GRANDE).lineas.at(-1)).toEqual({ insumoId: 1, porciones: 1, grupo: "LLEVAR", puro: false });
  });
});
