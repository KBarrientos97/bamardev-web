import { describe, expect, it } from "vitest";
import { leerMonto } from "../../../lib/montoTecleado";
import type { PersonaSueldo } from "./apiSueldos";
import {
  BORRADOR_VACIO,
  avisoPagadoHoy,
  calcularSueldo,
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
    sueldoDiaBs: 80,
    horaExtraBs: 10,
    pagadoHoy: 0,
    ...extra,
  };
}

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

describe("el chip del sueldo de su ficha", () => {
  it("lo propone, no lo pone: sólo hay chip si lo tiene cargado", () => {
    expect(textoChipSueldo(80)).toBe("Bs 80 · su sueldo del día");
    expect(textoChipSueldo(null)).toBeNull();
    expect(textoChipSueldo(0)).toBeNull();
  });

  it("la cuenta de las extras se lee al lado del stepper", () => {
    expect(textoCuentaExtra(2, 10)).toBe("× Bs 10 = Bs 20");
    expect(textoCuentaExtra(0, 10)).toBe("× Bs 10 = Bs 0");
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
    const r = calcularSueldo({ personalId: 1, sueldo: "", horasExtra: 0 }, persona(), leerMonto);
    expect(r.listo).toBe(false);
  });

  it("sueldo más extras: manda lo que el servidor va a recalcular", () => {
    const r = calcularSueldo({ personalId: 1, sueldo: "80", horasExtra: 2 }, persona(), leerMonto);
    expect(r).toMatchObject({ listo: true, personalId: 1, sueldoBs: 80, horasExtra: 2, total: 100 });
  });

  it("sólo horas extra, sin sueldo del día, también es un pago", () => {
    const r = calcularSueldo({ personalId: 1, sueldo: "", horasExtra: 1 }, persona(), leerMonto);
    expect(r).toMatchObject({ listo: true, sueldoBs: 0, total: 10 });
  });

  it("horas extra sin valor de hora cargado no se dejan: el servidor contesta SIN_VALOR_HORA_EXTRA", () => {
    const r = calcularSueldo({ personalId: 1, sueldo: "80", horasExtra: 1 }, persona({ horaExtraBs: null }), leerMonto);
    expect(r.listo).toBe(false);
    expect(r.falta).toMatch(/hora extra/);
  });

  it("«1.500» son mil quinientos, no 1,5 (el campo de plata del repo)", () => {
    const r = calcularSueldo({ personalId: 1, sueldo: "1.500", horasExtra: 0 }, persona(), leerMonto);
    expect(r).toMatchObject({ listo: true, total: 1500 });
  });
});
