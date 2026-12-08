import QRCode from "qrcode";

/** Lo que se muestra debajo del QR: sin `https://`, que nadie lo tipea. */
export function textoEnlace(url: string): string {
  return url.replace(/^https?:\/\//, "");
}

/** Luminancia relativa (WCAG) de un color `#rrggbb`: 0 = negro, 1 = blanco. */
function luminancia(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Oscurece un color hasta que el QR se lea con cualquier cámara: un amarillo o
 * un celeste «de marca» no tienen contraste contra el papel. Se queda con el
 * tono del negocio siempre que alcance.
 */
export function colorLegibleParaQr(hex: string): string {
  let c = hex;
  for (let i = 0; i < 12 && luminancia(c) > 0.1; i++) {
    const h = c.replace("#", "");
    c =
      "#" +
      [0, 2, 4]
        .map((k) =>
          Math.round(parseInt(h.slice(k, k + 2), 16) * 0.88)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("");
  }
  return c;
}

/** Cuánto del lado del QR ocupa la insignia del centro (el logo del negocio). */
export const LADO_INSIGNIA_QR = 0.22;

export interface OpcionesQrMarca {
  /** Color de los módulos; se oscurece si no tiene contraste. */
  color: string;
  /** `redondo`: puntos suaves y ojos redondeados. `cuadrado`: el clásico, con ojos redondeados. */
  forma?: "redondo" | "cuadrado";
  /** Deja libre el centro para poner el logo encima (el cartel lo dibuja aparte). */
  hueco?: boolean;
}

/**
 * El QR con la mano de la marca: módulos del color del negocio, puntos
 * redondeados, ojos propios y, si se pide, el centro libre para el logo. Mismo
 * nivel de corrección (Q) que el QR liso: el hueco del logo es el 4,8 % del
 * área, muy por debajo del 25 % que ese nivel repara, así que lee igual.
 */
export function svgDeQrMarca(url: string, { color, forma = "redondo", hueco = false }: OpcionesQrMarca): string {
  const qr = QRCode.create(url, { errorCorrectionLevel: "Q" });
  const n = qr.modules.size;
  const tinta = colorLegibleParaQr(color);
  const centro = n / 2;
  // Un poco más grande que la insignia, para que ningún módulo asome por el borde.
  const mitad = (n * LADO_INSIGNIA_QR) / 2 + 0.6;
  const enOjo = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  const enHueco = (r: number, c: number) =>
    hueco && Math.abs(r + 0.5 - centro) < mitad && Math.abs(c + 0.5 - centro) < mitad;

  let modulos = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.modules.get(r, c) || enOjo(r, c) || enHueco(r, c)) continue;
      modulos +=
        forma === "redondo"
          ? `<rect x="${c + 0.04}" y="${r + 0.04}" width="0.92" height="0.92" rx="0.34"/>`
          : `<rect x="${c}" y="${r}" width="1.02" height="1.02" rx="0.12"/>`;
    }
  }

  const ojo = (x: number, y: number) =>
    `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="${forma === "redondo" ? 2.2 : 1.4}" fill="none" stroke="${tinta}" stroke-width="1"/>` +
    `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="${forma === "redondo" ? 1.2 : 0.7}" fill="${tinta}"/>`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${n} ${n}" shape-rendering="geometricPrecision">` +
    `<g fill="${tinta}">${modulos}</g>${ojo(0, 0)}${ojo(n - 7, 0)}${ojo(0, n - 7)}</svg>`
  );
}

/** El QR en SVG, con la corrección del cartel. */
export function svgDeQr(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: "svg",
    errorCorrectionLevel: "Q",
    margin: 0,
    color: { dark: "#111827", light: "#ffffff" },
  }).then((svg) => svg.replace("<svg ", '<svg width="100%" height="100%" '));
}
