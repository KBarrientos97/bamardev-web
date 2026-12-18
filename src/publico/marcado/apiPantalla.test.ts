import { describe, expect, it } from "vitest";
import { nuevas, qrVigente } from "./apiPantalla";

/** La pantalla del QR cambia con el reloj del servidor, sin esperar la red (§5.2). */

const estado = {
  actual: { qr: "BMDM1.uno", desde: 30_000, hasta: 60_000 },
  siguiente: { qr: "BMDM1.dos", desde: 60_000, hasta: 90_000 },
};

describe("qué QR mostrar", () => {
  it("el actual, con lo que le queda", () => {
    expect(qrVigente(estado, 45_000, 0)).toEqual({ qr: "BMDM1.uno", restanMs: 15_000, totalMs: 30_000 });
  });
  it("cambia al siguiente justo a tiempo", () => {
    expect(qrVigente(estado, 60_000, 0)?.qr).toBe("BMDM1.dos");
  });
  it("usa la hora del servidor, no la de la tablet", () => {
    // La tablet atrasa 20 s: para el servidor ya es la ventana siguiente.
    expect(qrVigente(estado, 45_000, 20_000)?.qr).toBe("BMDM1.dos");
  });
  it("con los dos vencidos (sin red) no muestra ninguno", () => {
    expect(qrVigente(estado, 95_000, 0)).toBeNull();
  });
});

describe("el cartel de confirmación", () => {
  it("anuncia sólo las nuevas, de la más vieja a la más nueva", () => {
    const recientes = [{ id: 3 }, { id: 2 }, { id: 1 }];
    expect(nuevas(recientes, new Set([1]))).toEqual([{ id: 2 }, { id: 3 }]);
    expect(nuevas(recientes, new Set([1, 2, 3]))).toEqual([]);
  });
});
