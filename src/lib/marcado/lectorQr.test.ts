import { describe, expect, it } from "vitest";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { esQrDeMarcado } from "./marcar";

/**
 * El QR que dibuja la pantalla (`qrcode`, corrección M) lo lee `jsqr`, el
 * lector del iPhone. Se dibuja a mano en un bitmap como lo vería la cámara: 6
 * píxeles por módulo y el margen blanco de la tarjeta.
 */
function bitmap(texto: string) {
  const qr = QRCode.create(texto, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const px = 6;
  const margen = 4 * px;
  const lado = n * px + margen * 2;
  const datos = new Uint8ClampedArray(lado * lado * 4).fill(255);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!qr.modules.get(y, x)) continue;
      for (let dy = 0; dy < px; dy++) {
        for (let dx = 0; dx < px; dx++) {
          const i = ((margen + y * px + dy) * lado + margen + x * px + dx) * 4;
          datos[i] = datos[i + 1] = datos[i + 2] = 0;
        }
      }
    }
  }
  return { datos, lado, version: qr.version };
}

describe("el QR de la pantalla se lee con el lector de la app", () => {
  it("ida y vuelta, y es un QR chico (se lee al instante)", () => {
    // Un token real del backend: prefijo + ~22 caracteres base64url.
    const token = "BMDM1.AYEAAAJ8kZ3x_q-Lb9Yt0A";
    const { datos, lado, version } = bitmap(token);
    const leido = jsQR(datos, lado, lado, { inversionAttempts: "dontInvert" });
    expect(leido?.data).toBe(token);
    expect(esQrDeMarcado(leido?.data)).toBe(true);
    expect(version).toBeLessThanOrEqual(3);
  });
});
