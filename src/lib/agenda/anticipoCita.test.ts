import { describe, expect, it } from "vitest";
import { anticipoPagado, armarDecision, lineaAnticipo, textoSeQueda, textoSobrante } from "./anticipoCita";

describe("armarDecision: lo que se manda al cancelar con el anticipo pagado", () => {
  it("sin elegir nada no deja confirmar", () => {
    // Una opción marcada de antemano se confirmaría sin leerla, y es plata del cliente.
    expect(armarDecision(null, "", 50)).toEqual({ error: "Elegí qué hacés con el anticipo." });
  });

  it("devolver todo y quedárselo mandan sólo la decisión, sin monto", () => {
    expect(armarDecision("DEVOLVER_TODO", "", 50)).toEqual({ decision: { decision: "DEVOLVER_TODO" } });
    expect(armarDecision("RETENER", "20", 50)).toEqual({ decision: { decision: "RETENER" } });
  });

  it("una parte válida manda el monto, y acepta la coma", () => {
    expect(armarDecision("DEVOLVER_PARTE", "20", 50)).toEqual({
      decision: { decision: "DEVOLVER_PARTE", montoDevuelto: 20 },
    });
    expect(armarDecision("DEVOLVER_PARTE", "12,5", 50)).toEqual({
      decision: { decision: "DEVOLVER_PARTE", montoDevuelto: 12.5 },
    });
  });

  it("la parte no puede ser cero, vacía, ni el anticipo entero ni más", () => {
    // El backend lo rechaza con MONTO_DEVOLUCION_INVALIDO; acá se ataja antes
    // de abrir la cancelación. Devolver todo y no devolver nada ya son opciones.
    for (const texto of ["", "0", "abc", "-5", "50", "80"]) {
      const r = armarDecision("DEVOLVER_PARTE", texto, 50);
      expect(r).toEqual({
        error: "Lo que devolvés tiene que ser más que cero y menos que el anticipo (Bs 50).",
      });
    }
  });

  it("un residuo de medio centavo no cuenta como una parte distinta del total", () => {
    expect("error" in armarDecision("DEVOLVER_PARTE", "49.999", 50)).toBe(true);
  });
});

describe("textos del anticipo", () => {
  it("dice cuánto se queda el negocio cuando la parte es válida", () => {
    expect(textoSeQueda("20", 50)).toBe("El negocio se queda con Bs 30");
    expect(textoSeQueda("", 50)).toBeNull();
    expect(textoSeQueda("60", 50)).toBeNull();
  });

  it("pagado es por revisar o aprobado, nada más", () => {
    expect(anticipoPagado({ monto: 50, estado: "POR_REVISAR" })).toBe(true);
    expect(anticipoPagado({ monto: 50, estado: "APROBADO" })).toBe(true);
    expect(anticipoPagado({ monto: 50, estado: "DEVUELTO" })).toBe(false);
    expect(anticipoPagado(null)).toBe(false);
  });

  it("cada estado dice lo suyo en el detalle de la cita", () => {
    const l = (a: Parameters<typeof lineaAnticipo>[0]) => lineaAnticipo(a)?.texto;
    // Con el comprobante sin mirar, «pagado» sería prometer plata que nadie vio.
    expect(l({ monto: 50, estado: "POR_REVISAR" })).toBe("Mandó el comprobante de Bs 50: falta revisarlo");
    expect(l({ monto: 50, estado: "APROBADO" })).toBe("Anticipo pagado: Bs 50");
    expect(l({ monto: 50, estado: "APLICADO", montoAplicado: 40 })).toBe("Anticipo descontado en la venta: Bs 40");
    expect(l({ monto: 50, estado: "RETENIDO", resolucion: "NO_VINO" })).toBe(
      "No vino: el anticipo de Bs 50 no se devuelve",
    );
    expect(l({ monto: 50, estado: "RETENIDO", resolucion: "CANCELADA" })).toBe(
      "El negocio se quedó con el anticipo de Bs 50",
    );
    expect(l({ monto: 50, estado: "DEVUELTO", montoDevuelto: 50 })).toBe("Anticipo devuelto: Bs 50");
    expect(l({ monto: 50, estado: "DEVUELTO", montoDevuelto: 20 })).toBe(
      "Devuelto Bs 20 de Bs 50 · el negocio se quedó con Bs 30",
    );
    expect(l({ monto: 50, estado: "A_RESOLVER" })).toBe("Anticipo de Bs 50 sin resolver");
    expect(l({ monto: 50, estado: "RECHAZADO" })).toBe("Solicitud rechazada: el anticipo de Bs 50 se devuelve");
  });

  it("esperando pago o vencido no agregan línea; sólo A_RESOLVER pide acción", () => {
    expect(lineaAnticipo({ monto: 50, estado: "ESPERANDO_PAGO" })).toBeNull();
    expect(lineaAnticipo({ monto: 50, estado: "VENCIDO" })).toBeNull();
    expect(lineaAnticipo({ monto: 50, estado: "A_RESOLVER" })?.pendiente).toBe(true);
    expect(lineaAnticipo({ monto: 50, estado: "APROBADO" })?.pendiente).toBe(false);
  });

  it("el cierre dice cuánto sobra, y sin cifras no las inventa", () => {
    expect(textoSobrante({ anticipo: 50, aplicado: 40, sobrante: 10 })).toBe(
      "Del anticipo de Bs 50 la venta descontó Bs 40: sobran Bs 10 del cliente.",
    );
    expect(textoSobrante(null)).not.toMatch(/\d/);
  });
});
