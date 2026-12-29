import { describe, expect, it } from "vitest";
import { leerMonto } from "../../../lib/montoTecleado";
import type { PersonaSueldo } from "./apiSueldos";
import {
  BORRADOR_VACIO,
  avisoPagadoAparte,
  avisoPagadoHoy,
  calcularSueldo,
  comoGanaHoy,
  filtrarPersonas,
  montoExtra,
  moverHoras,
  personasPagables,
  pideBuscador,
  textoChipSueldo,
  textoCuentaExtra,
  textoHoras,
  totalSueldo,
} from "./FormSueldo.datos";

function persona(extra: Partial<PersonaSueldo> = {}): PersonaSueldo {
  return {
    id: 1,
    nombre: "Rosa",
    cargo: null,
    conUsuario: true,
    activo: true,
    forma: "DIA",
    montoBs: 80,
    porDia: [],
    deHoy: null,
    cada: "SEMANA",
    horaExtraBs: 10,
    pagadoHoy: 0,
    pagadoAparte: null,
    ...extra,
  };
}

describe("quien gana según el día (Kevin, 28-dic)", () => {
  const segunDia = (deHoy: PersonaSueldo["deHoy"]) => persona({ forma: "SEGUN_DIA", montoBs: null, porDia: deHoy ? [deHoy] : [], deHoy });

  it("si hoy le toca por hora, se piden las horas a su precio", () => {
    const lunes = segunDia({ dia: 0, forma: "HORA", montoBs: 15 });
    const b = { ...BORRADOR_VACIO, personalId: 1 };
    expect(calcularSueldo(b, lunes, leerMonto).falta).toBe("Poné las horas que trabajó.");
    expect(calcularSueldo({ ...b, horas: "4" }, lunes, leerMonto).pago).toEqual({
      personalId: 1,
      sueldoBs: 60,
      horasExtra: 0,
      horas: 4,
      tarifaBs: 15,
    });
  });

  it("si hoy le toca por día, el sueldo del día; si no le toca, se escribe", () => {
    expect(comoGanaHoy(segunDia({ dia: 4, forma: "DIA", montoBs: 100 }))).toMatchObject({ forma: "DIA", montoBs: 100 });
    expect(comoGanaHoy(segunDia(null))).toEqual({ forma: "DIA", montoBs: null });
    expect(calcularSueldo({ ...BORRADOR_VACIO, personalId: 1, sueldo: "50" }, segunDia(null), leerMonto).total).toBe(50);
  });
});

describe("el total del sueldo (Kevin, 13-dic)", () => {
  it("suma el sueldo del día y las horas extra a su valor fijo", () => {
    expect(totalSueldo(80, 2, 10)).toBe(100);
    expect(totalSueldo(80, 1.5, 10)).toBe(95);
  });

  it("sin extras el total es el sueldo, aunque la hora no tenga valor cargado", () => {
    expect(totalSueldo(80, 0, null)).toBe(80);
  });

  it("redondea a centavos: 3 horas a 3,33 no dejan restos de punto flotante", () => {
    expect(totalSueldo(0, 3, 3.33)).toBe(9.99);
    expect(montoExtra(0.5, 3.33)).toBe(1.67);
  });

  it("horas extra sin valor de hora no suman nada (el cuadro tampoco deja registrarlo)", () => {
    expect(montoExtra(2, null)).toBe(0);
  });
});

describe("las horas extra van de media en media", () => {
  it("sube y baja de a 0,5", () => {
    expect(moverHoras(0, 0.5)).toBe(0.5);
    expect(moverHoras(0.5, 0.5)).toBe(1);
    expect(moverHoras(1.5, -0.5)).toBe(1);
  });

  it("no baja de cero ni pasa de 24", () => {
    expect(moverHoras(0, -0.5)).toBe(0);
    expect(moverHoras(24, 0.5)).toBe(24);
  });

  it("se escriben con coma y sin «,0» de sobra", () => {
    expect(textoHoras(1.5)).toBe("1,5");
    expect(textoHoras(2)).toBe("2");
    expect(textoHoras(0)).toBe("0");
  });
});

describe("el aviso de que hoy ya se le pagó", () => {
  it("dice cuánto, sin «,00» de más", () => {
    expect(avisoPagadoHoy(80)).toBe("Hoy ya se le pagó Bs 80");
    expect(avisoPagadoHoy(95.5)).toBe("Hoy ya se le pagó Bs 95,50");
  });

  it("sin pagos de hoy no avisa nada", () => {
    expect(avisoPagadoHoy(0)).toBeNull();
    expect(avisoPagadoHoy(null)).toBeNull();
    // Medio centavo no es un pago.
    expect(avisoPagadoHoy(0.004)).toBeNull();
  });
});

describe("lo que ya se pagó con la plata guardada", () => {
  it("dice con qué período", () => {
    expect(avisoPagadoAparte("semana 21 al 27 dic")).toBe("Lo de hoy ya está pagado con la plata guardada (semana 21 al 27 dic)");
    expect(avisoPagadoAparte(null)).toBeNull();
  });
});

describe("el chip del sueldo de su ficha", () => {
  it("lo propone, no lo pone: sólo hay chip si lo tiene cargado", () => {
    expect(textoChipSueldo(80)).toBe("Bs 80 · su sueldo del día");
    expect(textoChipSueldo(null)).toBeNull();
    expect(textoChipSueldo(0)).toBeNull();
  });

  it("lo que suman las extras se lee al lado de su precio", () => {
    expect(textoCuentaExtra(2, 10)).toBe("= Bs 20,00");
    expect(textoCuentaExtra(0, 10)).toBeNull();
    expect(textoCuentaExtra(2, null)).toBeNull();
  });
});

describe("a quién se le paga", () => {
  it("sólo los activos, por nombre", () => {
    const lista = [persona({ id: 1, nombre: "Zulema" }), persona({ id: 2, nombre: "Ana", activo: false }), persona({ id: 3, nombre: "Beto" })];
    expect(personasPagables(lista).map((p) => p.nombre)).toEqual(["Beto", "Zulema"]);
  });

  it("el buscador no distingue tildes ni mayúsculas, y mira también el cargo", () => {
    const lista = [persona({ id: 1, nombre: "José" }), persona({ id: 2, nombre: "Lucía", cargo: "Limpieza" })];
    expect(filtrarPersonas(lista, "jose").map((p) => p.id)).toEqual([1]);
    expect(filtrarPersonas(lista, "LIMPI").map((p) => p.id)).toEqual([2]);
    expect(filtrarPersonas(lista, "  ").length).toBe(2);
  });

  it("con más de 8 personas hace falta el buscador", () => {
    expect(pideBuscador(8)).toBe(false);
    expect(pideBuscador(9)).toBe(true);
  });
});

describe("cuándo se puede registrar", () => {
  it("sin elegir a nadie no hay nada que registrar", () => {
    const r = calcularSueldo(BORRADOR_VACIO, null, leerMonto);
    expect(r.listo).toBe(false);
  });

  it("el sueldo arranca vacío: con la persona elegida y nada tecleado todavía no se puede", () => {
    // Un campo para cargar un dato arranca vacío (Kevin): el sueldo de la ficha
    // se propone con el chip, no se rellena solo.
    const r = calcularSueldo({ ...BORRADOR_VACIO, personalId: 1, sueldo: "", horasExtra: 0 }, persona(), leerMonto);
    expect(r.listo).toBe(false);
  });

  it("sueldo más extras: manda lo que el servidor va a recalcular", () => {
    const r = calcularSueldo({ ...BORRADOR_VACIO, personalId: 1, sueldo: "80", horasExtra: 2 }, persona(), leerMonto);
    expect(r).toEqual({ listo: true, pago: { personalId: 1, sueldoBs: 80, horasExtra: 2 }, total: 100, falta: "" });
  });

  it("sólo horas extra, sin sueldo del día, también es un pago", () => {
    const r = calcularSueldo({ ...BORRADOR_VACIO, personalId: 1, sueldo: "", horasExtra: 1 }, persona(), leerMonto);
    expect(r).toMatchObject({ listo: true, pago: { sueldoBs: 0 }, total: 10 });
  });

  it("horas extra sin valor de hora cargado no se dejan: el servidor contesta SIN_VALOR_HORA_EXTRA", () => {
    const r = calcularSueldo({ ...BORRADOR_VACIO, personalId: 1, sueldo: "80", horasExtra: 1 }, persona({ horaExtraBs: null }), leerMonto);
    expect(r.listo).toBe(false);
    expect(r.falta).toMatch(/hora extra/);
  });

  it("«1.500» son mil quinientos, no 1,5 (el campo de plata del repo)", () => {
    const r = calcularSueldo({ ...BORRADOR_VACIO, personalId: 1, sueldo: "1.500", horasExtra: 0 }, persona(), leerMonto);
    expect(r).toMatchObject({ listo: true, total: 1500 });
  });

  it("el precio de la hora extra se puede cambiar para este pago, y sólo entonces viaja", () => {
    const b = { ...BORRADOR_VACIO, personalId: 1, sueldo: "80", horasExtra: 5 };
    expect(calcularSueldo({ ...b, valorExtra: "15" }, persona(), leerMonto)).toMatchObject({
      pago: { sueldoBs: 80, horasExtra: 5, valorHoraExtraBs: 15 },
      total: 155,
    });
    // El mismo de su ficha no viaja: el servidor compara con el suyo.
    expect(calcularSueldo({ ...b, valorExtra: "10,00" }, persona(), leerMonto).pago).not.toHaveProperty("valorHoraExtraBs");
    // Sin precio en su ficha, se escribe acá.
    expect(calcularSueldo({ ...b, valorExtra: "15" }, persona({ horaExtraBs: null }), leerMonto).total).toBe(155);
    expect(calcularSueldo({ ...b, valorExtra: "" }, persona(), leerMonto)).toMatchObject({ listo: false });
  });

  it("a quien gana por hora: horas por su precio, y las extra aparte", () => {
    const beto = persona({ forma: "HORA", montoBs: 12.5, horaExtraBs: 15 });
    const b = { ...BORRADOR_VACIO, personalId: 1, horas: "7,5", horasExtra: 1 };
    expect(calcularSueldo(b, beto, leerMonto)).toMatchObject({
      listo: true,
      pago: { sueldoBs: 93.75, horasExtra: 1, horas: 7.5, tarifaBs: 12.5 },
      total: 108.75,
    });
    expect(calcularSueldo({ ...b, tarifa: "10" }, beto, leerMonto).total).toBe(90);
    expect(calcularSueldo({ ...b, horas: "", horasExtra: 0 }, beto, leerMonto).falta).toBe("Poné las horas que trabajó.");
    expect(calcularSueldo({ ...b, horas: "25" }, beto, leerMonto).listo).toBe(false);
    expect(calcularSueldo({ ...b, tarifa: "" }, beto, leerMonto).falta).toBe("Poné a cuánto es la hora.");
  });
});
