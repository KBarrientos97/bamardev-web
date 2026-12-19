import { describe, expect, it } from "vitest";
import { erroresDeTratamiento, iniciarAInput, semanaVacia, tratamientoVacio } from "./formulario";
import type { VialesActual, VialesTratamiento } from "./tipos";
import {
  avisosViales,
  dosisAnotadaDe,
  equivalenciaDelAbierto,
  erroresDeMovimiento,
  estadoDe,
  formaDelAbierto,
  formasDelAbierto,
  frasesPaciente,
  frasesViales,
  lineasDeLaSemana,
  mgDelAbierto,
  mgParaDescontar,
  movimientoAInput,
  movimientoCambio,
  movimientoDesde,
  movimientoVacio,
  previsualizar,
  textoMovimiento,
  textoViales,
  tonoViales,
  uiDelAbierto,
  unidadDeLasDosis,
} from "./viales";

/** Los espacios duros (los de «12,5 mg») como espacios, para leer el texto como lo escribe el contrato. */
const plano = (s: string | null) => (s ?? "").replace(/\u00A0/g, " ");

const abierto = (quedaMg: number, quedaUi: number | null = null) => ({ vialMg: 15, vialMl: 0.5, quedaMg, quedaMl: null, quedaUi });

function actual(parcial: Partial<VialesActual> = {}): VialesActual {
  return {
    producto: "Tirzepatida",
    cerrados: 3,
    vialMg: 15,
    vialMl: 0.5,
    abierto: abierto(12.5, 41.7),
    totalMg: 57.5,
    dosisMg: 2.5,
    alcanzaDosis: 23,
    faltanteMg: 0,
    sinCalcular: 0,
    comprados: 4,
    ...parcial,
  };
}

const T = { nombre: "Tirzepatida", presentacion: { mg: 15, ml: 0.5, mgPorMl: 30, mgPorUi: 0.3 } };
const T_SIN_VIAL = { nombre: "Glow", presentacion: null };

describe("textoViales", () => {
  it("dice los cerrados y lo que queda en el abierto", () => {
    expect(plano(textoViales({ cerrados: 3, abiertoMg: 12.5, totalMg: 57.5 }))).toBe("3 viales + 12,5 mg");
    expect(plano(textoViales({ cerrados: 1, abiertoMg: 12.5, totalMg: 27.5 }))).toBe("1 vial + 12,5 mg");
  });

  it("sin abierto, sólo los cerrados; sin cerrados, sólo los mg", () => {
    expect(plano(textoViales({ cerrados: 3, abiertoMg: null, totalMg: 45 }))).toBe("3 viales");
    expect(plano(textoViales({ cerrados: 0, abiertoMg: 12.5, totalMg: 12.5 }))).toBe("12,5 mg");
  });

  it("un resto de 0,005 mg o menos cuenta como sin viales", () => {
    expect(textoViales({ cerrados: 0, abiertoMg: 0.004, totalMg: 0.004 })).toBe("Sin viales");
    expect(textoViales({ cerrados: 0, abiertoMg: null, totalMg: 0 })).toBe("Sin viales");
  });

  it("estadoDe deja el abierto en null si ya es un resto", () => {
    expect(estadoDe({ cerrados: 1, abierto: abierto(0.004), totalMg: 15.004 }).abiertoMg).toBeNull();
    expect(estadoDe(actual()).abiertoMg).toBe(12.5);
  });
});

describe("frasesViales", () => {
  it("lo que le queda, con las UI del abierto", () => {
    expect(plano(frasesViales(actual()).queda)).toBe("Le quedan **3 viales cerrados** y **12,5 mg** en el abierto (41,7 UI).");
  });

  it("sin ml en el vial no hay UI", () => {
    expect(plano(frasesViales(actual({ abierto: abierto(12.5, null) })).queda)).toBe("Le quedan **3 viales cerrados** y **12,5 mg** en el abierto.");
  });

  it("sin abierto, sólo los cerrados; sin cerrados, sólo el abierto", () => {
    expect(plano(frasesViales(actual({ abierto: null })).queda)).toBe("Le quedan **3 viales cerrados**.");
    expect(plano(frasesViales(actual({ cerrados: 0, abierto: abierto(12.5), totalMg: 12.5 })).queda)).toContain("Le quedan **12,5 mg** en el abierto");
    expect(plano(frasesViales(actual({ cerrados: 1, abierto: null })).queda)).toBe("Le quedan **1 vial cerrado**.");
  });

  it("sin nada: «No le quedan viales.» y ninguna frase de alcance", () => {
    const f = frasesViales(actual({ cerrados: 0, abierto: null, totalMg: 0, alcanzaDosis: 0 }));
    expect(f.queda).toBe("No le quedan viales.");
    expect(f.alcance).toBeNull();
  });

  it("para cuántas dosis le alcanza", () => {
    expect(plano(frasesViales(actual()).alcance)).toBe("Le alcanza para **23 dosis** más de 2,5 mg.");
    expect(plano(frasesViales(actual({ alcanzaDosis: 1 })).alcance)).toBe("Le queda **la última dosis**.");
    expect(plano(frasesViales(actual({ alcanzaDosis: 0, totalMg: 1 })).alcance)).toBe("No le alcanza para la próxima dosis.");
    expect(frasesViales(actual({ alcanzaDosis: null })).alcance).toBeNull();
  });

  it("el alcance va en la dosis como se anotó, no en los mg que descuenta", () => {
    // Probado en QA: «24 dosis más de 2,4 mg» al lado de la tarjeta «8 UI · 2,5 mg» (2,5 es el
    // escalón; 8 UI de un vial de 15 mg en 0,5 ml son 2,4 mg) parecían dos dosis distintas.
    const t = { resumen: { dosisActual: { dosis: 8, unidadDosis: "UI" as const } } };
    expect(plano(frasesViales(actual({ dosisMg: 2.4, alcanzaDosis: 24 }), dosisAnotadaDe(t)).alcance)).toBe("Le alcanza para **24 dosis** más de 8 UI.");
    expect(dosisAnotadaDe({ resumen: { dosisActual: null } })).toBeNull();
  });
});

describe("tonoViales", () => {
  it("normal mientras alcanza", () => {
    expect(tonoViales(actual())).toBe("normal");
  });

  it("poco con la última dosis o menos", () => {
    expect(tonoViales(actual({ alcanzaDosis: 1 }))).toBe("poco");
    expect(tonoViales(actual({ alcanzaDosis: 0 }))).toBe("poco");
  });

  it("sin viales, o con dosis aplicadas sin viales cargados, es rojo", () => {
    expect(tonoViales(actual({ totalMg: 0, alcanzaDosis: 0 }))).toBe("sin");
    // Una dosis aplicada sin tener viales cargados (el faltante) tiene que verse aunque queden otros.
    expect(tonoViales(actual({ faltanteMg: 2.5 }))).toBe("sin");
  });
});

describe("mgParaDescontar", () => {
  it("por volumen cuando se puede: 8 UI de un vial de 15 mg en 0,5 ml son 2,4 mg", () => {
    // Lo que sale del vial es volumen: 8 UI = 0,08 ml = 2,4 mg, no los 2,5 «de escalón».
    expect(mgParaDescontar(2.5, 0.08, { vialMg: 15, vialMl: 0.5 })).toBe(2.4);
  });

  it("sin ml en el vial, los mg de la dosis", () => {
    expect(mgParaDescontar(2.5, 0.08, { vialMg: 15, vialMl: null })).toBe(2.5);
  });

  it("sin ml en la dosis, los mg de la dosis", () => {
    expect(mgParaDescontar(2.5, null, { vialMg: 15, vialMl: 0.5 })).toBe(2.5);
  });

  it("sin ninguno de los dos queda sin calcular", () => {
    expect(mgParaDescontar(null, null, { vialMg: 15, vialMl: 0.5 })).toBeNull();
  });
});

describe("previsualizar", () => {
  const lote = { vialMg: 15 };

  it("4 viales de 15 mg y una dosis de 2,5 dejan 3 cerrados y 12,5 mg", () => {
    const p = previsualizar({ cerrados: 4, abiertoMg: null }, lote, 2.5);
    expect(p.despues).toEqual({ cerrados: 3, abiertoMg: 12.5, totalMg: 57.5 });
    expect(p.abre).toBe(true);
    // No había un abierto que terminar: se abre el primero.
    expect(p.terminaElAbierto).toBe(false);
    expect(p.faltaMg).toBe(0);
  });

  it("una dosis que cabe en el abierto no abre otro", () => {
    const p = previsualizar({ cerrados: 3, abiertoMg: 12.5 }, lote, 2.5);
    expect(p.despues.abiertoMg).toBe(10);
    expect(p.despues.cerrados).toBe(3);
    expect(p.abre).toBe(false);
  });

  it("una dosis más grande que lo que queda en el abierto termina el abierto y abre otro", () => {
    const p = previsualizar({ cerrados: 3, abiertoMg: 1.5 }, lote, 2.5);
    expect(p.despues).toEqual({ cerrados: 2, abiertoMg: 14, totalMg: 44 });
    expect(p.abre).toBe(true);
    expect(p.terminaElAbierto).toBe(true);
  });

  it("se acaba todo y queda lo que faltó", () => {
    const p = previsualizar({ cerrados: 0, abiertoMg: 1 }, lote, 2.5);
    expect(p.faltaMg).toBe(1.5);
    expect(p.despues).toEqual({ cerrados: 0, abiertoMg: null, totalMg: 0 });
  });

  it("un resto de 0,004 mg cuenta como vial terminado", () => {
    // Si no, el abierto quedaría «en 0» y la pantalla diría «0 mg en el abierto».
    const p = previsualizar({ cerrados: 1, abiertoMg: 2.504 }, lote, 2.5);
    expect(p.despues.abiertoMg).toBeNull();
    expect(p.despues.cerrados).toBe(1);
    expect(p.abre).toBe(false);
  });
});

describe("lineasDeLaSemana", () => {
  const antes = { cerrados: 3, abiertoMg: 12.5, totalMg: 57.5 };
  const lote = { vialMg: 15, vialMl: 0.5 };

  it("lo que le queda y lo que le quedaría con la dosis", () => {
    const l = lineasDeLaSemana(antes, lote, 2.5, false);
    expect(l).toHaveLength(1);
    expect(plano(l[0].texto)).toBe("Le quedan 3 viales + 12,5 mg → con esta dosis: 3 viales + 10 mg");
  });

  it("sin dosis, sólo lo que le queda", () => {
    expect(plano(lineasDeLaSemana(antes, lote, null, false)[0].texto)).toBe("Le quedan 3 viales + 12,5 mg.");
  });

  it("si la dosis abre otro vial lo dice aparte y resaltado", () => {
    const l = lineasDeLaSemana({ cerrados: 3, abiertoMg: 1.5, totalMg: 46.5 }, lote, 2.5, false);
    expect(l[1].tono).toBe("destacado");
    expect(plano(l[1].texto)).toBe("Con esta dosis se termina el abierto y se abre otro → quedan 2 viales + 14 mg");
  });

  it("si no alcanza, lo dice en rojo con lo que falta", () => {
    const l = lineasDeLaSemana({ cerrados: 0, abiertoMg: 1, totalMg: 1 }, lote, 2.5, false);
    expect(l[1].tono).toBe("peligro");
    expect(plano(l[1].texto)).toBe("No le alcanza: faltan 1,5 mg. Anotá la compra.");
  });

  it("una semana ya cargada habla de lo que había antes de ella", () => {
    expect(plano(lineasDeLaSemana(antes, lote, null, true)[0].texto)).toBe("Antes de esta dosis tenía 3 viales + 12,5 mg.");
  });
});

describe("el estado en el diálogo", () => {
  it("avisa lo que se aplicó sin viales, lo que no se pudo descontar, los otros productos y lo comprado", () => {
    const v: VialesTratamiento = {
      actual: actual({ faltanteMg: 2.5, sinCalcular: 2 }),
      otros: [{ producto: "Glow", cerrados: 1, abierto: null, totalMg: 70 }],
      movimientos: [],
    };
    expect(avisosViales(v).map(plano)).toEqual([
      "Se aplicaron 2,5 mg sin viales cargados: anotá la compra o corregí lo que queda.",
      "2 dosis no se pudieron descontar porque el vial no dice cuántos mg trae.",
      "Además tiene 1 vial de Glow.",
      "Compró 4 viales en total.",
    ]);
  });

  it("el historial dice lo que se anotó", () => {
    expect(plano(textoMovimiento({ tipo: "COMPRA", cantidad: 4, vialMg: 15, vialMl: 0.5, abiertoMg: null }))).toBe("Compró 4 viales de 15 mg en 0,5 ml");
    expect(plano(textoMovimiento({ tipo: "CONTEO", cantidad: 2, vialMg: 15, vialMl: 0.5, abiertoMg: 7.5 }))).toBe("Contó 2 cerrados y 7,5 mg en el abierto");
    expect(plano(textoMovimiento({ tipo: "CONTEO", cantidad: 2, vialMg: 15, vialMl: 0.5, abiertoMg: 0 }))).toBe("Contó 2 cerrados y ninguno abierto");
  });

  it("al contar, los mg del abierto se ven en UI", () => {
    expect(uiDelAbierto(7.5, { vialMg: 15, vialMl: 0.5 }, 100)).toBe(25);
    expect(uiDelAbierto(7.5, { vialMg: 15, vialMl: null }, 100)).toBeNull();
  });
});

describe("lo que ve el paciente", () => {
  it("en segunda persona y sin plata ni historial", () => {
    const f = frasesPaciente(actual());
    expect(plano(f.queda)).toBe("Te quedan **3 viales cerrados** y **12,5 mg** en el que estás usando.");
    expect(plano(f.alcance)).toBe("Te alcanza para unas **23 dosis** más.");
  });

  it("la última dosis y cuando ya no quedan viales piden avisar en el consultorio", () => {
    expect(frasesPaciente(actual({ alcanzaDosis: 1 })).alcance).toBe("Te queda la última dosis: avisá en el consultorio.");
    const sin = frasesPaciente(actual({ cerrados: 0, abierto: null, totalMg: 0, alcanzaDosis: 0 }));
    expect(sin.queda).toBe("Ya no te quedan viales: avisá en el consultorio.");
    expect(sin.alcance).toBeNull();
  });
});

describe("anotar una compra o un conteo", () => {
  it("una compra arranca sin nada elegido", () => {
    const f = movimientoVacio("COMPRA", "2026-12-17");
    expect(f).toMatchObject({ cantidad: "", producto: "", vialMg: "", vialMl: "", abiertoMg: "", nota: "" });
  });

  it("sin cantidad no se puede guardar, y 0 viales comprados tampoco", () => {
    const f = movimientoVacio("COMPRA", "2026-12-17");
    expect(erroresDeMovimiento(f, T, "2026-12-17").cantidad).toBe("Elegí cuántos viales compró.");
    expect(erroresDeMovimiento({ ...f, cantidad: "0" }, T, "2026-12-17").cantidad).toBe("Entre 1 y 50");
    expect(erroresDeMovimiento({ ...f, cantidad: "51" }, T, "2026-12-17").cantidad).toBe("Entre 1 y 50");
    expect(erroresDeMovimiento({ ...f, cantidad: "6" }, T, "2026-12-17").cantidad).toBeNull();
  });

  it("al contar, el 0 es una elección (ningún cerrado) y lo del abierto es obligatorio", () => {
    const f = { ...movimientoVacio("CONTEO", "2026-12-17"), cantidad: "0" };
    const e = erroresDeMovimiento(f, T, "2026-12-17");
    expect(e.cantidad).toBeNull();
    expect(e.abiertoEn).toContain("No hay ninguno abierto");
    expect(Object.values(erroresDeMovimiento({ ...f, abiertoEn: "ninguno" }, T, "2026-12-17")).filter(Boolean)).toEqual([]);
    expect(erroresDeMovimiento({ ...f, abiertoEn: "mg", abiertoMg: "0" }, T, "2026-12-17").abiertoMg).toBeNull();
    expect(erroresDeMovimiento({ ...f, abiertoEn: "mg" }, T, "2026-12-17").abiertoMg).toBe("Escribí cuántos mg quedan.");
  });

  it("el abierto no puede tener más que el vial, ni en mg ni en UI", () => {
    const f = { ...movimientoVacio("CONTEO", "2026-12-17"), cantidad: "1", abiertoEn: "mg" as const, abiertoMg: "16" };
    expect(erroresDeMovimiento(f, T, "2026-12-17").abiertoMg).toContain("más que lo que trae el vial");
    const enUi = { ...f, abiertoEn: "UI" as const, abiertoUi: "51" };
    expect(plano(erroresDeMovimiento(enUi, T, "2026-12-17").abiertoUi ?? null)).toBe("No puede ser más que lo que trae el vial (50 UI).");
    expect(erroresDeMovimiento({ ...enUi, abiertoUi: "50" }, T, "2026-12-17").abiertoUi).toBeNull();
  });

  it("la fecha no puede ser futura", () => {
    const f = { ...movimientoVacio("COMPRA", "2026-12-18"), cantidad: "1" };
    expect(erroresDeMovimiento(f, T, "2026-12-17").fecha).toBe("La fecha no puede ser futura.");
  });

  it("sin vial en el tratamiento los mg son obligatorios; con vial se usa el suyo", () => {
    const f = { ...movimientoVacio("COMPRA", "2026-12-17"), cantidad: "2" };
    expect(erroresDeMovimiento(f, T_SIN_VIAL, "2026-12-17").vialMg).toBe("Poné de cuántos mg es cada vial.");
    expect(erroresDeMovimiento(f, T, "2026-12-17").vialMg).toBeNull();
  });

  it("el vial del tratamiento no vale para otro producto", () => {
    // El vial de Tirzepatida no es el de Glow: si cambia el producto, los mg se escriben.
    const f = { ...movimientoVacio("COMPRA", "2026-12-17"), cantidad: "2", producto: "Glow" };
    expect(erroresDeMovimiento(f, T, "2026-12-17").vialMg).toBe("Poné de cuántos mg es cada vial.");
  });

  it("al anotar con lo de siempre no viajan ni el producto ni el vial", () => {
    const f = { ...movimientoVacio("COMPRA", "2026-12-17"), cantidad: "4" };
    expect(movimientoAInput(f, T, false)).toEqual({ tipo: "COMPRA", fecha: "2026-12-17", cantidad: 4, nota: null });
  });

  it("al anotar con otro vial viajan el producto y el vial", () => {
    const f = { ...movimientoVacio("COMPRA", "2026-12-17"), cantidad: "4", producto: "Glow", vialMg: "70", vialMl: "2,5", nota: " para el mes " };
    expect(movimientoAInput(f, T, false)).toEqual({
      tipo: "COMPRA",
      fecha: "2026-12-17",
      productoNombre: "Glow",
      vialMg: 70,
      vialMl: 2.5,
      cantidad: 4,
      nota: "para el mes",
    });
  });

  it("un conteo manda los mg del abierto, también el 0", () => {
    const f = { ...movimientoVacio("CONTEO", "2026-12-17"), cantidad: "2", abiertoEn: "ninguno" as const };
    expect(movimientoAInput(f, T, false)).toMatchObject({ tipo: "CONTEO", cantidad: 2, abiertoMg: 0 });
    expect(movimientoAInput({ ...f, abiertoEn: "mg", abiertoMg: "7,5" }, T, false)).toMatchObject({ abiertoMg: 7.5 });
  });

  it("corregir manda todo y sin el tipo, y un vial sin ml lo quita con null", () => {
    const f = movimientoDesde({
      id: 9,
      tipo: "COMPRA",
      fecha: "2026-12-17",
      producto: "Glow",
      vialMg: 70,
      vialMl: null,
      cantidad: 1,
      abiertoMg: null,
      nota: null,
      creadoEn: "",
      actualizadoEn: "",
    });
    expect(movimientoAInput(f, T, true)).toEqual({ fecha: "2026-12-17", productoNombre: "Glow", vialMg: 70, vialMl: null, cantidad: 1, nota: null });
    expect(movimientoCambio(f, f, T)).toBe(false);
    expect(movimientoCambio(f, { ...f, cantidad: "2" }, T)).toBe(true);
  });
});

describe("lo que queda en el abierto, dicho en UI o por las dosis", () => {
  // Kevin, 17-dic: había pacientes con un vial a medias y nadie sabe de memoria los
  // mg que le quedan; las UI de la jeringa o las dosis que lleva, sí.
  const T_UI = { ...T, unidadDosis: "UI" as const };
  const conteo = (parcial: Partial<ReturnType<typeof movimientoVacio>>) => ({ ...movimientoVacio("CONTEO", "2026-12-17"), cantidad: "1", ...parcial });

  it("en UI se pasa a mg por el volumen del vial: 25 UI de 15 mg en 0,5 ml son 7,5 mg", () => {
    const f = conteo({ abiertoEn: "UI", abiertoUi: "25" });
    expect(mgDelAbierto(f, T_UI)).toBe(7.5);
    expect(plano(equivalenciaDelAbierto(f, T_UI))).toBe("= 7,5 mg");
    expect(movimientoAInput(f, T_UI, false)).toMatchObject({ abiertoMg: 7.5 });
  });

  it("en mg dice las UI debajo, con coma", () => {
    expect(plano(equivalenciaDelAbierto(conteo({ abiertoEn: "mg", abiertoMg: "12,5" }), T_UI))).toBe("= 41,7 UI");
  });

  it("por las dosis: lo que trae el vial menos lo que sacó, en la unidad del tratamiento", () => {
    // 3 dosis de 8 UI = 24 UI = 7,2 mg; quedan 26 UI = 7,8 mg (no 15 − 3 × 2,5).
    const f = conteo({ abiertoEn: "dosis", dosisSacadas: "3", dosisDe: "8" });
    expect(unidadDeLasDosis(T_UI, { mg: 15, ml: 0.5 })).toBe("UI");
    expect(mgDelAbierto(f, T_UI)).toBe(7.8);
    expect(plano(equivalenciaDelAbierto(f, T_UI))).toBe("Quedan 26 UI (7,8 mg).");
    expect(movimientoAInput(f, T_UI, false)).toMatchObject({ tipo: "CONTEO", cantidad: 1, abiertoMg: 7.8 });
  });

  it("por las dosis en mg si el tratamiento anota en mg", () => {
    const f = conteo({ abiertoEn: "dosis", dosisSacadas: "2", dosisDe: "2,5" });
    expect(mgDelAbierto(f, { ...T, unidadDosis: "mg" })).toBe(10);
  });

  it("sacar más de lo que trae el vial no se puede guardar, y dice las cuentas", () => {
    const e = erroresDeMovimiento(conteo({ abiertoEn: "dosis", dosisSacadas: "7", dosisDe: "8" }), T_UI, "2026-12-17");
    expect(plano(e.dosisSacadas ?? null)).toBe("Son 56 UI y el vial trae 50 UI.");
  });

  it("justo lo que trae: el vial se terminó y viaja 0", () => {
    const f = conteo({ abiertoEn: "dosis", dosisSacadas: "5", dosisDe: "10" });
    expect(erroresDeMovimiento(f, T_UI, "2026-12-17").dosisSacadas).toBeNull();
    expect(equivalenciaDelAbierto(f, T_UI)).toBe("Con eso el vial se terminó: no queda nada en el abierto.");
    expect(movimientoAInput(f, T_UI, false)).toMatchObject({ abiertoMg: 0 });
  });

  it("ninguna dosis sacada es un vial entero: va con los cerrados", () => {
    const e = erroresDeMovimiento(conteo({ abiertoEn: "dosis", dosisSacadas: "0", dosisDe: "8" }), T_UI, "2026-12-17");
    expect(e.dosisSacadas).toBe("Si no sacó ninguna, ese vial está entero: sumalo a los cerrados.");
  });

  it("faltan las dosis o de cuánto es cada una", () => {
    const e = erroresDeMovimiento(conteo({ abiertoEn: "dosis" }), T_UI, "2026-12-17");
    expect(e.dosisSacadas).toBe("Escribí cuántas dosis sacó de ese vial.");
    expect(e.dosisDe).toBe("Escribí de cuánto es cada dosis.");
  });

  it("sin ml en el vial no hay «En UI» y las dosis van en mg", () => {
    const sinMl = { mg: 70, ml: null };
    expect(formasDelAbierto(sinMl)).toEqual(["mg", "dosis", "ninguno"]);
    expect(formasDelAbierto({ mg: 15, ml: 0.5 })).toEqual(["UI", "mg", "dosis", "ninguno"]);
    expect(unidadDeLasDosis(T_UI, sinMl)).toBe("mg");
    // Elegida «En UI» y después cambiado a un vial sin ml: vuelve a no estar elegida.
    expect(formaDelAbierto({ abiertoEn: "UI" }, sinMl)).toBe("");
  });

  it("un conteo guardado se corrige en mg, o en «ninguno» si no había abierto", () => {
    const m = { id: 3, tipo: "CONTEO" as const, fecha: "2026-12-17", producto: "Tirzepatida", vialMg: 15, vialMl: 0.5, cantidad: 1, abiertoMg: 7.8, nota: null, creadoEn: "", actualizadoEn: "" };
    expect(movimientoDesde(m)).toMatchObject({ abiertoEn: "mg", abiertoMg: "7,8" });
    expect(movimientoDesde({ ...m, abiertoMg: 0 })).toMatchObject({ abiertoEn: "ninguno" });
    expect(movimientoDesde({ ...m, tipo: "COMPRA", abiertoMg: null })).toMatchObject({ abiertoEn: "" });
  });
});

describe("iniciar con viales comprados", () => {
  const conVial = { ...tratamientoVacio(), nombre: "Tirzepatida", unidadDosis: "UI" as const, vialMg: "15", vialMl: "0,5" };

  it("manda la cantidad sólo si se eligió", () => {
    expect(iniciarAInput(conVial, semanaVacia(0)).vialesComprados).toBeUndefined();
    expect(iniciarAInput({ ...conVial, vialesComprados: "4" }, semanaVacia(0)).vialesComprados).toBe(4);
  });

  it("sin los mg del vial no se pueden contar los viales", () => {
    const sinVial = { ...conVial, vialMg: "", vialMl: "", vialesComprados: "4" };
    expect(erroresDeTratamiento(sinVial).vialesComprados).toBe("Para contar los viales, poné de cuántos mg es el vial.");
    expect(erroresDeTratamiento({ ...conVial, vialesComprados: "4" }).vialesComprados).toBeNull();
  });

  it("«Otro» con un número fuera de 1 a 50 o con decimales es un error", () => {
    expect(erroresDeTratamiento({ ...conVial, vialesComprados: "51" }).vialesComprados).toBe("Entre 1 y 50");
    expect(erroresDeTratamiento({ ...conVial, vialesComprados: "2,5" }).vialesComprados).toBe("Escribí un número entero");
  });
});
