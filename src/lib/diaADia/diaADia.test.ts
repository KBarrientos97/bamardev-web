import { describe, expect, it } from "vitest";
import {
  cambiosDeMeta,
  comprasYGastosDelDia,
  diaConSemana,
  diaConSemanaEnPartes,
  diaDeLaDireccion,
  esDia,
  estadoDeMeta,
  fechaCorta,
  hoyDelNegocio,
  indiceDeCompras,
  movimientosDelRenglon,
  plataConSigno,
  preguntaEliminarMeta,
  rangoDelPeriodo,
  resumenDeMetas,
  ritmoEntero,
  sumarDias,
  textoComprasYGastos,
  textoDeLoQueEntro,
  textoEstadoMeta,
  textoPromedio,
  textoSalioEnPlata,
  textoVentas,
  validarAporte,
  validarMeta,
} from "./diaADia";
import type { MetaAhorro, MovimientoDelDia, RenglonDeCategoria, Ritmo } from "./tipos";

/**
 * Las cuentas y las frases de «Día a día» y las metas
 * (CONTRATO-dia-a-dia-tablero-movil-2dic §5.2): los días, la plata con signo,
 * lo que se dice de cada cifra y de cada meta, y lo que se revisa antes de
 * mandar un formulario.
 */

const HOY = "2026-12-02";

function meta(extra: Partial<MetaAhorro> = {}): MetaAhorro {
  return {
    id: 1,
    nombre: "Cocina nueva",
    monto: 8000,
    guardado: 2300,
    falta: 5700,
    avancePct: 28.75,
    fechaLimite: "2027-03-31",
    diasQueFaltan: 120,
    porDia: 48,
    vencida: false,
    cumplida: false,
    llegaEl: "2026-12-21",
    nota: null,
    aportes: [],
    ...extra,
  };
}

const ritmo = (queda: number, extra: Partial<Ritmo> = {}): Ritmo => ({
  dias: 30,
  desde: "2026-11-02",
  hasta: "2026-12-01",
  queda,
  confiable: true,
  ...extra,
});

describe("los días", () => {
  it("«mié 2 dic», «31 mar»; con el año sólo lejos de hoy", () => {
    expect(diaConSemana(HOY, HOY)).toBe("mié 2 dic");
    expect(diaConSemana("2026-11-28", HOY)).toBe("sáb 28 nov");
    expect(fechaCorta("2027-03-31", HOY)).toBe("31 mar");
    expect(fechaCorta("2028-03-31", HOY)).toBe("31 mar 2028");
    expect(fechaCorta("2025-11-01", HOY)).toBe("1 nov 2025");
  });

  it("sumar días cruza meses y años sin pasar por la zona del equipo", () => {
    expect(sumarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(sumarDias("2026-03-01", -1)).toBe("2026-02-28");
    expect(esDia("2026-02-31")).toBe(false);
    expect(esDia("2026-12-02")).toBe(true);
    expect(esDia("2-12-2026")).toBe(false);
  });

  it("los chips: 7 días, 30 días y este mes, los dos días incluidos", () => {
    expect(rangoDelPeriodo("SEMANA", HOY)).toEqual({ desde: "2026-11-26", hasta: HOY });
    expect(rangoDelPeriodo("TREINTA", HOY)).toEqual({ desde: "2026-11-03", hasta: HOY });
    expect(rangoDelPeriodo("MES", HOY)).toEqual({ desde: "2026-12-01", hasta: HOY });
    // Si cierra el 10, el mes que corre arrancó el 11 de noviembre; si cierra el 1, hoy es su primer día.
    expect(rangoDelPeriodo("MES", HOY, 10)).toEqual({ desde: "2026-11-11", hasta: HOY });
    expect(rangoDelPeriodo("MES", HOY, 1)).toEqual({ desde: HOY, hasta: HOY });
  });

  it("el día de la dirección: uno pasado y que existe; hoy, futuro o mal escrito es hoy (null)", () => {
    expect(diaDeLaDireccion("2026-11-28", HOY)).toBe("2026-11-28");
    expect(diaDeLaDireccion(HOY, HOY)).toBeNull();
    expect(diaDeLaDireccion("2026-12-05", HOY)).toBeNull();
    expect(diaDeLaDireccion("ayer", HOY)).toBeNull();
    expect(diaDeLaDireccion(null, HOY)).toBeNull();
    // Antes de la primera respuesta (sin saber hoy) vale cualquier día que exista.
    expect(diaDeLaDireccion("2026-11-28", null)).toBe("2026-11-28");
    expect(diaDeLaDireccion("2026-02-31", null)).toBeNull();
  });

  it("hoy es el del negocio: el más nuevo que dijo el backend; sin ninguno, null", () => {
    expect(hoyDelNegocio(null, undefined)).toBeNull();
    expect(hoyDelNegocio(null, HOY)).toBe(HOY);
    expect(hoyDelNegocio("2026-12-01", HOY, undefined)).toBe(HOY);
    expect(hoyDelNegocio(HOY, "2026-12-01")).toBe(HOY);
    expect(hoyDelNegocio("mañana", HOY)).toBe(HOY);
  });

  it("con el hoy del negocio, el último día del mes a la noche «Este mes» no pide un rango al revés", () => {
    // Una PC en UTC a las 21:00 de La Paz del 30-nov ya está en el 1-dic: el día es el del negocio.
    expect(rangoDelPeriodo("MES", "2026-11-30")).toEqual({ desde: "2026-11-01", hasta: "2026-11-30" });
  });

  it("la fecha de la tabla en dos partes: «mié 2» y « dic» (en el teléfono sólo la primera)", () => {
    expect(diaConSemanaEnPartes(HOY, HOY)).toEqual({ corta: "mié 2", resto: " dic" });
    expect(diaConSemanaEnPartes("2026-11-28", HOY)).toEqual({ corta: "sáb 28", resto: " nov" });
    expect(diaConSemanaEnPartes("2025-11-01", HOY)).toEqual({ corta: "sáb 1", resto: " nov 2025" });
  });
});

describe("la plata y las cifras", () => {
  it("con signo y sin «,00» de más", () => {
    expect(plataConSigno(720)).toBe("Bs 720");
    expect(plataConSigno(-120)).toBe("−Bs 120");
    expect(plataConSigno(60.1)).toBe("Bs 60,10");
    expect(plataConSigno(-0.001)).toBe("Bs 0");
  });

  it("debajo de cada cifra", () => {
    expect(textoVentas(46)).toBe("46 ventas");
    expect(textoVentas(1)).toBe("1 venta");
    expect(textoVentas(0)).toBe("Sin ventas");
    expect(textoComprasYGastos(3, 2)).toBe("3 compras y 2 gastos");
    expect(textoComprasYGastos(1, 0)).toBe("1 compra");
    expect(textoComprasYGastos(0, 1)).toBe("1 gasto");
    expect(textoComprasYGastos(0, 0)).toBe("Sin compras ni gastos");
    expect(textoSalioEnPlata({ compras: 800, gastos: 320 })).toBe("Bs 800 en compras y Bs 320 en gastos");
    expect(textoDeLoQueEntro(720, 1840)).toBe("39 % de lo que entró");
    expect(textoDeLoQueEntro(0, 0)).toBeNull();
    expect(textoDeLoQueEntro(-50, 100)).toBe("Salió más de lo que entró");
  });

  it("el promedio por día, en bolivianos enteros hacia abajo en valor absoluto", () => {
    expect(textoPromedio(310.5)).toBe("En promedio te quedan Bs 310 por día");
    expect(textoPromedio(1234.99)).toBe("En promedio te quedan Bs 1.234 por día");
    expect(textoPromedio(0)).toBe("En promedio te quedan Bs 0 por día");
    expect(textoPromedio(-40)).toBe("En promedio salió Bs 40 por día más de lo que entró");
    expect(textoPromedio(-589.57)).toBe("En promedio salió Bs 589 por día más de lo que entró");
    // Lo que salió de más no llega a un boliviano: quedan Bs 0.
    expect(textoPromedio(-0.4)).toBe("En promedio te quedan Bs 0 por día");
  });
});

describe("en qué se fue la plata", () => {
  const COMPRAS: RenglonDeCategoria = { codigo: "COMPRAS", nombre: "Compras de mercadería", total: 800, cantidad: 3 };
  // El dueño creó una categoría de gasto «Compras»: su código también es COMPRAS.
  const GASTO_COMPRAS: RenglonDeCategoria = { codigo: "COMPRAS", nombre: "Compras", total: 50, cantidad: 1 };
  const GAS: RenglonDeCategoria = { codigo: "GAS", nombre: "Gas", total: 120, cantidad: 2 };
  const mov = (tipo: "COMPRA" | "GASTO", id: number, categoria: string, categoriaNombre: string): MovimientoDelDia => ({
    tipo,
    id,
    concepto: `${tipo} ${id}`,
    categoria,
    categoriaNombre,
    monto: 10,
    usuario: null,
  });
  const MOVIMIENTOS = [
    mov("COMPRA", 1, "COMPRAS", "Compras de mercadería"),
    mov("COMPRA", 2, "COMPRAS", "Compras de mercadería"),
    mov("COMPRA", 3, "COMPRAS", "Compras de mercadería"),
    mov("GASTO", 4, "GAS", "Gas"),
    mov("GASTO", 5, "GAS", "Gas"),
    mov("GASTO", 6, "COMPRAS", "Compras"),
  ];

  it("el renglón de las compras se distingue de una categoría de gasto con el mismo código", () => {
    const renglones = [COMPRAS, GAS, GASTO_COMPRAS];
    expect(indiceDeCompras(renglones)).toBe(0);
    expect(movimientosDelRenglon(renglones, 0, MOVIMIENTOS).map((m) => m.id)).toEqual([1, 2, 3]);
    expect(movimientosDelRenglon(renglones, 1, MOVIMIENTOS).map((m) => m.id)).toEqual([4, 5]);
    expect(movimientosDelRenglon(renglones, 2, MOVIMIENTOS).map((m) => m.id)).toEqual([6]);
  });

  it("cuántas compras y gastos: de los renglones (los movimientos vienen hasta 200)", () => {
    expect(comprasYGastosDelDia({ porCategoria: [COMPRAS, GAS, GASTO_COMPRAS], movimientos: [] })).toEqual({ compras: 3, gastos: 3 });
    expect(comprasYGastosDelDia({ porCategoria: [GAS], movimientos: [] })).toEqual({ compras: 0, gastos: 2 });
    expect(comprasYGastosDelDia({ porCategoria: [], movimientos: [] })).toEqual({ compras: 0, gastos: 0 });
  });
});

describe("las metas", () => {
  it("el resumen: tenés que guardar y te alcanza (lo que queda, hacia abajo al boliviano)", () => {
    expect(resumenDeMetas({ ritmo: ritmo(310.5), necesitaPorDia: 113 })).toBe(
      "Para tus metas tenés que guardar Bs 113 por día. En los últimos 30 días te quedaron Bs 310 por día en promedio: te alcanza.",
    );
  });

  it("el resumen: te faltan (la resta de los dos números que se leen)", () => {
    expect(resumenDeMetas({ ritmo: ritmo(95), necesitaPorDia: 113 })).toBe(
      "Para tus metas tenés que guardar Bs 113 por día. En los últimos 30 días te quedaron Bs 95 por día en promedio: te faltan Bs 18 por día.",
    );
    expect(ritmoEntero(112.9)).toBe(112);
    expect(resumenDeMetas({ ritmo: ritmo(112.9), necesitaPorDia: 113 })).toContain("te quedaron Bs 112 por día en promedio: te faltan Bs 1 por día.");
  });

  it("el resumen con pocos días suma la aclaración; sin metas con fecha no habla de «tenés que guardar»", () => {
    expect(resumenDeMetas({ ritmo: ritmo(310.5, { dias: 5, confiable: false }), necesitaPorDia: 113 })).toBe(
      "Para tus metas tenés que guardar Bs 113 por día. En los últimos 5 días te quedaron Bs 310 por día en promedio: te alcanza (con pocos días todavía; el promedio va a ir afinando).",
    );
    expect(resumenDeMetas({ ritmo: ritmo(310.5), necesitaPorDia: 0 })).toBe(
      "En los últimos 30 días te quedaron Bs 310 por día en promedio.",
    );
    expect(resumenDeMetas({ ritmo: ritmo(80, { dias: 1, confiable: false }), necesitaPorDia: 0 })).toBe(
      "Ayer te quedaron Bs 80 (con pocos días todavía; el promedio va a ir afinando).",
    );
  });

  it("el resumen sin ritmo y con lo que salió de más", () => {
    expect(resumenDeMetas({ ritmo: null, necesitaPorDia: 113 })).toBe(
      "Para tus metas tenés que guardar Bs 113 por día. Todavía no hay días cerrados para saber cuánto te queda por día.",
    );
    expect(resumenDeMetas({ ritmo: null, necesitaPorDia: 0 })).toBe(
      "Todavía no hay días cerrados para saber cuánto te queda por día.",
    );
    // Lo que salió de más, en bolivianos enteros truncando en valor absoluto (como la app), y
    // «te faltan» = lo que hay que guardar + ese número que se lee: los números visibles suman.
    expect(resumenDeMetas({ ritmo: ritmo(-40.3), necesitaPorDia: 113 })).toBe(
      "Para tus metas tenés que guardar Bs 113 por día. En los últimos 30 días salió Bs 40 por día más de lo que entró, en promedio: te faltan Bs 153 por día.",
    );
    expect(resumenDeMetas({ ritmo: ritmo(-20.5), necesitaPorDia: 65 })).toBe(
      "Para tus metas tenés que guardar Bs 65 por día. En los últimos 30 días salió Bs 20 por día más de lo que entró, en promedio: te faltan Bs 85 por día.",
    );
    expect(ritmoEntero(-20.5)).toBe(-20);
    // Lo que salió de más no llega a un boliviano: quedaron Bs 0.
    expect(resumenDeMetas({ ritmo: ritmo(-0.4), necesitaPorDia: 0 })).toBe("En los últimos 30 días te quedaron Bs 0 por día en promedio.");
  });

  it("cada meta en sus cuatro estados", () => {
    expect(estadoDeMeta(meta())).toBe("CON_FECHA");
    expect(textoEstadoMeta(meta(), HOY)).toBe("Para llegar el 31 mar: Bs 48 por día (quedan 120 días)");
    expect(textoEstadoMeta(meta({ fechaLimite: HOY, diasQueFaltan: 1, porDia: 5700 }), HOY)).toBe(
      "Para llegar el 2 dic: Bs 5.700 por día (queda 1 día)",
    );

    const sinFecha = meta({ fechaLimite: null, diasQueFaltan: null, porDia: null });
    expect(estadoDeMeta(sinFecha)).toBe("SIN_FECHA");
    expect(textoEstadoMeta(sinFecha, HOY)).toBe("Sin fecha. Guardando todo lo que te queda llegarías el 21 dic.");
    expect(textoEstadoMeta({ ...sinFecha, llegaEl: null }, HOY)).toBe("Sin fecha.");

    const vencida = meta({ fechaLimite: "2026-11-30", diasQueFaltan: 0, porDia: null, vencida: true });
    expect(estadoDeMeta(vencida)).toBe("VENCIDA");
    expect(textoEstadoMeta(vencida, HOY)).toBe("Se pasó la fecha (30 nov). Te faltan Bs 5.700.");

    const cumplida = meta({ guardado: 8000, falta: 0, avancePct: 100, porDia: null, cumplida: true, llegaEl: null });
    expect(estadoDeMeta(cumplida)).toBe("CUMPLIDA");
    expect(textoEstadoMeta(cumplida, HOY)).toBe("Meta cumplida");
  });

  it("la pregunta antes de eliminar", () => {
    expect(preguntaEliminarMeta("Cocina nueva")).toBe(
      '¿Eliminar la meta "Cocina nueva"? Se borra también lo que anotaste como guardado.',
    );
  });
});

describe("lo que se escribe", () => {
  it("una meta: para qué, cuánto (en Bs, como se escribe en Bolivia), para cuándo y la nota", () => {
    expect(validarMeta({ nombre: "  Cocina nueva ", monto: "8.000", fecha: "", nota: "" }, HOY)).toEqual({
      input: { nombre: "Cocina nueva", monto: 8000, fechaLimite: null, nota: null },
    });
    expect(validarMeta({ nombre: "Moto", monto: "2.500,50", fecha: "2027-01-15", nota: " para el delivery " }, HOY)).toEqual({
      input: { nombre: "Moto", monto: 2500.5, fechaLimite: "2027-01-15", nota: "para el delivery" },
    });
    expect(validarMeta({ nombre: "", monto: "8000", fecha: "", nota: "" }, HOY)).toEqual({ error: "Poné para qué es la meta." });
    expect(validarMeta({ nombre: "Moto", monto: "", fecha: "", nota: "" }, HOY)).toEqual({
      error: "Poné cuánto necesitás: tiene que ser más que 0.",
    });
    expect(validarMeta({ nombre: "Moto", monto: "0", fecha: "", nota: "" }, HOY)).toHaveProperty("error");
    expect(validarMeta({ nombre: "Moto", monto: "200.000.000", fecha: "", nota: "" }, HOY)).toEqual({
      error: "Una meta va hasta Bs 100.000.000.",
    });
    expect(validarMeta({ nombre: "Moto", monto: "100", fecha: "2026-12-01", nota: "" }, HOY)).toEqual({
      error: "La fecha tiene que ser de hoy en adelante.",
    });
    // La fecha pasada que la meta ya tenía (vencida) no se reclama si no se toca.
    expect(validarMeta({ nombre: "Moto", monto: "100", fecha: "2026-12-01", nota: "" }, HOY, "2026-12-01")).toHaveProperty("input");
  });

  it("al editar viaja sólo lo que cambió", () => {
    const original = meta({ fechaLimite: "2026-11-30", vencida: true, nota: null });
    expect(cambiosDeMeta(original, { nombre: "Cocina nueva", monto: 8000, fechaLimite: "2026-11-30", nota: null })).toEqual({});
    expect(cambiosDeMeta(original, { nombre: "Cocina industrial", monto: 8000, fechaLimite: "2026-11-30", nota: null })).toEqual({
      nombre: "Cocina industrial",
    });
    expect(cambiosDeMeta(original, { nombre: "Cocina nueva", monto: 9000, fechaLimite: null, nota: "con horno" })).toEqual({
      monto: 9000,
      fechaLimite: null,
      nota: "con horno",
    });
  });

  it("«Guardé plata»: cuánto, qué día (nunca futuro) y la nota", () => {
    expect(validarAporte({ monto: "300", fecha: HOY, nota: "" }, HOY)).toEqual({ input: { monto: 300, fecha: HOY, nota: null } });
    expect(validarAporte({ monto: "300", fecha: "", nota: "del sábado" }, HOY)).toEqual({ input: { monto: 300, nota: "del sábado" } });
    expect(validarAporte({ monto: "", fecha: HOY, nota: "" }, HOY)).toEqual({ error: "Poné cuánto guardaste: tiene que ser más que 0." });
    expect(validarAporte({ monto: "300", fecha: "2026-12-03", nota: "" }, HOY)).toEqual({ error: "El día no puede ser futuro." });
  });
});
