import { describe, expect, it } from "vitest";
import { ApiError } from "../api";
import { puedeVer } from "../permisos";
import { ctxDe } from "../../test/sesiones";
import { esQrDeMarcado, problemaDe, problemaDeCamara, textoQueToca } from "./marcar";
import { barras, colorTramo, escala, posicion } from "./asistencia";
import type { PersonaDelDia, PuntoDelTramo } from "./apiMarcado";
import { debeRenovar, emitidoEn } from "../sesion";

/** PLAN-MARCADO-QR: lo que decide la web sin pantallas de por medio. */

describe("el QR de marcado", () => {
  it("sólo se acepta el del prefijo, no una URL ni otro QR", () => {
    expect(esQrDeMarcado("BMDM1.AbCdEf")).toBe(true);
    expect(esQrDeMarcado("  BMDM1.AbCdEf ")).toBe(true);
    expect(esQrDeMarcado("https://app.bamardev.com/m/xyz")).toBe(false);
    expect(esQrDeMarcado("")).toBe(false);
    expect(esQrDeMarcado(null)).toBe(false);
  });
});

describe("los avisos dicen qué hacer (F6)", () => {
  const err = (status: number, codigo?: string, extra: Record<string, unknown> = {}) =>
    new ApiError("mensaje del servidor", status, { codigo, ...extra });

  it("el doble escaneo pregunta, con la hora de la entrada", () => {
    const p = problemaDe(err(409, "CONFIRMAR_SALIDA", { entrada: "2026-11-09T12:01:00Z" }));
    expect(p).toMatchObject({ titulo: "¿Te estás yendo?", accion: "CONFIRMAR", entrada: "2026-11-09T12:01:00Z" });
  });
  it("el QR vencido o equivocado ofrece escanear de nuevo", () => {
    expect(problemaDe(err(400, "QR_VENCIDO")).accion).toBe("ESCANEAR");
    expect(problemaDe(err(400, "QR_INVALIDO")).titulo).toBe("Ese no es el QR de marcado");
  });
  it("sin internet manda al Wi-Fi del local o a la recepción", () => {
    const p = problemaDe(new ApiError("x", 0));
    expect(p.titulo).toBe("No tenés internet");
    expect(p.texto).toMatch(/recepción/);
  });
  it("ya marcado no ofrece reintentar", () => {
    expect(problemaDe(err(409, "YA_MARCASTE")).accion).toBe("VOLVER");
  });
  it("la cámara sin permiso lo explica", () => {
    expect(problemaDeCamara({ name: "NotAllowedError" })).toMatch(/permiso de la cámara/);
    expect(problemaDeCamara({ name: "NotFoundError" })).toMatch(/no tiene una cámara/);
  });
  it("la tarjeta dice qué toca", () => {
    expect(textoQueToca("ENTRADA", false)).toBe("Te toca marcar tu entrada");
    expect(textoQueToca("ENTRADA", true)).toBe("Te toca marcar tu vuelta");
    expect(textoQueToca("SALIDA", true)).toBe("Te toca marcar tu salida");
    expect(textoQueToca(null, true)).toBe("Ya marcaste por hoy");
  });
});

describe("quién ve el marcado", () => {
  const conMarcado = ["pos", "caja", "usuarios", "marcado_qr"];
  it("marcar lo propio: cualquiera con sesión, sólo con el extra", () => {
    expect(puedeVer(ctxDe("CAJERO", "RESTAURANTE", conMarcado), "marcar")).toBe(true);
    expect(puedeVer(ctxDe("REPARTIDOR", "FARMACIA", conMarcado), "marcar")).toBe(true);
    // Es estricta: sin la feature no aparece, aunque la lista venga vacía.
    expect(puedeVer(ctxDe("CAJERO", "RESTAURANTE", ["pos", "caja"]), "marcar")).toBe(false);
    expect(puedeVer(ctxDe("CAJERO", "RESTAURANTE", []), "marcar")).toBe(false);
  });
  it("la asistencia del día, el dueño y el encargado; configurar, sólo el dueño", () => {
    expect(puedeVer(ctxDe("ADMIN", "RESTAURANTE", conMarcado), "marcado_hoy")).toBe(true);
    expect(puedeVer(ctxDe("SUPERVISOR", "RESTAURANTE", conMarcado), "marcado_hoy")).toBe(true);
    expect(puedeVer(ctxDe("CAJERO", "RESTAURANTE", conMarcado), "marcado_hoy")).toBe(false);
    expect(puedeVer(ctxDe("ADMIN", "ACADEMIA", conMarcado), "marcado_config")).toBe(true);
    expect(puedeVer(ctxDe("SUPERVISOR", "RESTAURANTE", conMarcado), "marcado_config")).toBe(false);
  });
});

const punto = (hhmm: string, extra: Partial<PuntoDelTramo> = {}): PuntoDelTramo => ({
  marcaId: 1,
  momento: new Date(`2026-11-09T${hhmm}:00`).toISOString(),
  metodo: "QR",
  equipo: null,
  banderas: [],
  revisada: false,
  ...extra,
});

describe("la línea de tiempo de la asistencia", () => {
  const maria: PersonaDelDia = {
    personalId: 1,
    nombre: "María",
    cargo: null,
    tramos: [
      { entrada: punto("08:00"), salida: punto("12:00") },
      { entrada: punto("14:00"), salida: null },
    ],
    minutos: 0,
    estado: "TRABAJANDO",
    sueleLlegar: null,
    falta: false,
  };

  it("va de 06 a 22 y se estira con un turno de noche", () => {
    expect(escala([maria])).toEqual({ desde: 6, hasta: 22 });
    const noche = { ...maria, tramos: [{ entrada: punto("05:10"), salida: punto("23:30") }] };
    expect(escala([noche])).toEqual({ desde: 5, hasta: 24 });
  });

  it("dos tramos en el turno cortado; el abierto llega hasta ahora", () => {
    const e = { desde: 6, hasta: 22 };
    const b = barras(maria, e, punto("16:00").momento);
    expect(b).toHaveLength(2);
    expect(b[0].izq).toBeCloseTo(posicion(punto("08:00").momento, e));
    expect(b[1].izq + b[1].ancho).toBeCloseTo(posicion(punto("16:00").momento, e));
  });

  it("el color: QR, PC, a mano y para revisar", () => {
    expect(colorTramo({ entrada: punto("08:00"), salida: null })).toBe("qr");
    expect(colorTramo({ entrada: punto("08:00", { metodo: "EQUIPO" }), salida: null })).toBe("equipo");
    expect(colorTramo({ entrada: punto("08:00", { metodo: "MANUAL", banderas: ["MANUAL"] }), salida: null })).toBe("manual");
    expect(colorTramo({ entrada: punto("08:00", { banderas: ["MISMO_CELULAR"] }), salida: null })).toBe("revisar");
    expect(colorTramo({ entrada: punto("08:00", { banderas: ["MISMO_CELULAR"], revisada: true }), salida: null })).toBe("qr");
  });
});

describe("la sesión se renueva mientras se usa (F5)", () => {
  const token = (iatS: number) => `x.${btoa(JSON.stringify({ sub: 1, iat: iatS })).replace(/=+$/, "")}.y`;
  it("lee cuándo se emitió", () => {
    expect(emitidoEn(token(1_700_000_000))).toBe(1_700_000_000_000);
    expect(emitidoEn("basura")).toBeNull();
  });
  it("pasado un día pide uno nuevo", () => {
    const ahora = 1_700_000_000_000;
    expect(debeRenovar(token(ahora / 1000 - 3600), ahora)).toBe(false);
    expect(debeRenovar(token(ahora / 1000 - 25 * 3600), ahora)).toBe(true);
    expect(debeRenovar(null, ahora)).toBe(false);
  });
});
