import { afterEach, describe, expect, it, vi } from "vitest";
import { rutaInicial, type ContextoPermisos } from "../permisos";
import { ctxDe } from "../../test/sesiones";
import { textoBandera, type PersonaDelDia, type PuntoDelTramo } from "./apiMarcado";
import {
  copiarADiasHabiles,
  errorDeRango,
  erroresDelHorario,
  estadoDelDia,
  fechaCorta,
  porDia,
  resumenDePersona,
  aplanar,
} from "./asistencia";
import { conTope, pedirUbicacion } from "./ubicacion";

/**
 * El marcado como módulo (17-dic-2026): la ubicación al marcar, quien sólo
 * marca, el horario y lo que se dice del atraso y la falta.
 */

type Exito = (p: { coords: { latitude: number; longitude: number; accuracy: number } }) => void;
type Falla = (e: { code: number }) => void;

/** Un GPS de mentira: contesta lo que diga cada prueba (o nada). */
function conGps(contestar: (ok: Exito, mal: Falla, opciones: PositionOptions) => void) {
  const getCurrentPosition = vi.fn(contestar);
  Object.defineProperty(navigator, "geolocation", { value: { getCurrentPosition }, configurable: true });
  return getCurrentPosition;
}

afterEach(() => {
  Object.defineProperty(navigator, "geolocation", { value: undefined, configurable: true });
  vi.useRealTimers();
});

describe("la ubicación al marcar", () => {
  it("con permiso: latitud, longitud y la precisión redondeada, con alta precisión y tope", async () => {
    const gps = conGps((ok) => ok({ coords: { latitude: -17.78, longitude: -63.17, accuracy: 12.6 } }));
    await expect(pedirUbicacion()).resolves.toEqual({ latitud: -17.78, longitud: -63.17, precisionM: 13 });
    expect(gps.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 });
  });

  it("sin permiso o sin señal no falla: devuelve null y se marca igual", async () => {
    conGps((_ok, mal) => mal({ code: 1 }));
    await expect(pedirUbicacion()).resolves.toBeNull();
  });

  it("un navegador sin GPS: null", async () => {
    await expect(pedirUbicacion()).resolves.toBeNull();
  });

  it("si el permiso queda sin contestar, el tope corta y se marca sin ubicación", async () => {
    vi.useFakeTimers();
    conGps(() => undefined);
    const r = conTope(pedirUbicacion(), 6000);
    await vi.advanceTimersByTimeAsync(6000);
    await expect(r).resolves.toBeNull();
  });
});

describe("quien sólo marca entra directo a marcar", () => {
  const empleado = (features: string[], permisos: string[] = []): ContextoPermisos => ({
    rubro: "RESTAURANTE",
    features,
    permisos,
    permisosPropios: [],
  });

  it("sin permisos y con el módulo: /marcar", () => {
    expect(rutaInicial(empleado(["pos", "caja", "marcado_qr"]))).toBe("/marcar");
    expect(rutaInicial({ ...empleado(["agenda", "marcado_qr"]), rubro: "PELUQUERIA" })).toBe("/marcar");
  });

  it("sin el módulo: lo de siempre, «sin acceso»", () => {
    expect(rutaInicial(empleado(["pos", "caja"]))).toBe("/sin-acceso");
  });

  it("una sesión que todavía no trajo sus permisos no es un empleado", () => {
    expect(rutaInicial({ ...empleado(["pos", "caja", "marcado_qr"]), permisos: undefined })).toBe("/sin-acceso");
  });

  it("quien tiene permisos sigue entrando donde entraba", () => {
    const conMarcado = ["pos", "caja", "inventario", "catalogo", "marcado_qr"];
    expect(rutaInicial(ctxDe("CAJERO", "RESTAURANTE", conMarcado))).toBe(rutaInicial(ctxDe("CAJERO", "RESTAURANTE", ["pos", "caja", "inventario", "catalogo"])));
    expect(rutaInicial(ctxDe("ADMIN", "RESTAURANTE", conMarcado))).toBe("/inventario");
    // Con un permiso que el plan no muestra: «sin acceso», no a marcar.
    expect(rutaInicial(empleado(["marcado_qr"], ["algo.raro"]))).toBe("/sin-acceso");
  });
});

describe("el horario", () => {
  const h = porDia([
    { dia: 1, desde: "14:00", hasta: "18:00" },
    { dia: 1, desde: "08:00", hasta: "12:00" },
  ]);

  it("se ordena por día y por hora, y vuelve igual", () => {
    expect(h[1]).toEqual([
      { desde: "08:00", hasta: "12:00" },
      { desde: "14:00", hasta: "18:00" },
    ]);
    expect(h[7]).toEqual([]);
    expect(aplanar(h)).toHaveLength(2);
  });

  it("el lunes se copia de martes a viernes, no al fin de semana", () => {
    const c = copiarADiasHabiles({ ...h, 6: [{ desde: "09:00", hasta: "13:00" }] });
    for (const d of [2, 3, 4, 5]) expect(c[d]).toEqual(h[1]);
    expect(c[6]).toEqual([{ desde: "09:00", hasta: "13:00" }]);
    expect(c[7]).toEqual([]);
  });

  it("avisa lo que el backend rechazaría, diciendo el día", () => {
    expect(erroresDelHorario(h)).toEqual([]);
    expect(erroresDelHorario({ ...h, 2: [{ desde: "13:00", hasta: "09:00" }] })).toEqual([
      "Martes: cada tramo termina después de empezar, dentro del mismo día.",
    ]);
    expect(erroresDelHorario({ ...h, 3: [{ desde: "08:00", hasta: "12:00" }, { desde: "11:00", hasta: "15:00" }] })).toEqual([
      "Miércoles: dos tramos se pisan.",
    ]);
    expect(erroresDelHorario({ ...h, 4: [{ desde: "08:00", hasta: "" }] })[0]).toMatch(/Jueves: completá/);
  });

  it("el rango de la asistencia: hasta 62 días", () => {
    expect(errorDeRango("2026-11-01", "2026-12-01")).toBeNull();
    expect(errorDeRango("2026-12-02", "2026-12-01")).toMatch(/antes de la final/);
    expect(errorDeRango("2026-09-01", "2026-12-01")).toMatch(/62 días/);
  });

  it("la fecha corta no se corre con el huso horario", () => {
    expect(fechaCorta("2026-12-14", 1)).toBe("lun 14/12");
  });
});

const punto = (hhmm: string): PuntoDelTramo => ({
  marcaId: 1,
  momento: new Date(`2026-12-17T${hhmm}:00`).toISOString(),
  metodo: "QR",
  equipo: null,
  banderas: [],
  revisada: false,
});

const persona = (p: Partial<PersonaDelDia>): PersonaDelDia => ({
  personalId: 1,
  nombre: "Pedro",
  cargo: null,
  tramos: [],
  minutos: 0,
  estado: "SIN_MARCAR",
  sueleLlegar: null,
  falta: false,
  horario: [],
  atrasoMin: 0,
  salidaAntesMin: 0,
  ...p,
});

describe("lo que se dice de cada persona en el día", () => {
  it("con horario, la falta y la espera se dicen con su hora de entrada", () => {
    const h = [{ desde: "09:00", hasta: "13:00" }];
    expect(estadoDelDia(persona({ horario: h, falta: true })).texto).toBe("Falta · entraba 09:00");
    expect(estadoDelDia(persona({ horario: h })).texto).toBe("Entra 09:00");
    // Sin horario ni costumbre no dice «suele llegar null».
    expect(estadoDelDia(persona({ falta: true })).texto).toBe("Falta");
  });

  it("la Supervisión: entrada, salida si ya se fue, y el atraso", () => {
    const salio = persona({
      estado: "SALIO",
      tramos: [{ entrada: punto("09:20"), salida: punto("12:30") }],
      atrasoMin: 20,
    });
    expect(resumenDePersona(salio)).toMatchObject({ entrada: "09:20", salida: "12:30", trabajando: false, atrasoMin: 20 });
    const trabajando = persona({ estado: "TRABAJANDO", tramos: [{ entrada: punto("08:58"), salida: null }] });
    expect(resumenDePersona(trabajando)).toMatchObject({ entrada: "08:58", salida: null, trabajando: true, atrasoMin: 0 });
    // Un backend anterior no manda el atraso: cero, no NaN.
    expect(resumenDePersona({ ...trabajando, atrasoMin: undefined }).atrasoMin).toBe(0);
  });

  it("las señales de la ubicación, en criollo", () => {
    expect(textoBandera("LEJOS", 850.4)).toBe("Lejos del local · a 850 m");
    expect(textoBandera("LEJOS", null)).toBe("Lejos del local");
    expect(textoBandera("SIN_UBICACION")).toBe("Sin ubicación");
    expect(textoBandera("OTRO_CELULAR")).toBe("Marcó desde un celular distinto al de siempre");
  });
});
