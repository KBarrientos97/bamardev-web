/**
 * Las fotos de referencia de un pedido se achican en el navegador antes de
 * subirlas, hasta el límite del servidor: 600 KB y de 64 a 4096 px (contrato
 * §10). Redibujarlas en un canvas además deja atrás los metadatos de la cámara.
 */

export const TOPE_FOTO = 600 * 1024;
export const TOPE_ORIGINAL = 15 * 1024 * 1024;
export const LADO_MINIMO = 64;
/** El primer intento; si no entra, se baja la calidad y después la medida. */
export const LADOS = [1600, 1280, 960, 720];
const CALIDADES = [0.85, 0.7, 0.55];

/** A qué medida se redibuja: nunca se agranda una foto chica. */
export function medidasDeFoto(ancho: number, alto: number, lado: number): { ancho: number; alto: number } {
  const escala = Math.min(1, lado / Math.max(ancho, alto));
  return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)) };
}

/** Prueba medidas y calidades hasta que `generar` dé algo que entre en el tope. */
export async function achicarHastaEntrar(
  ancho: number,
  alto: number,
  generar: (m: { ancho: number; alto: number }, calidad: number) => Promise<Blob | null>,
): Promise<Blob> {
  for (const lado of LADOS) {
    const m = medidasDeFoto(ancho, alto, lado);
    for (const calidad of CALIDADES) {
      const blob = await generar(m, calidad);
      if (!blob) throw new Error("Tu navegador no pudo procesar la foto.");
      if (blob.size <= TOPE_FOTO) return blob;
    }
  }
  throw new Error("No se pudo achicar la foto lo suficiente. Probá con otra.");
}

function cargar(archivo: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No se pudo leer la foto. Probá con un JPG o un PNG."));
    };
    img.src = url;
  });
}

export async function prepararFotoDePedido(archivo: File): Promise<Blob> {
  if (!archivo.type.startsWith("image/")) throw new Error("Elegí una foto (JPG, PNG o WebP).");
  if (archivo.size > TOPE_ORIGINAL) throw new Error("La foto pesa más de 15 MB.");
  const img = await cargar(archivo);
  const { naturalWidth: ancho, naturalHeight: alto } = img;
  if (ancho < LADO_MINIMO || alto < LADO_MINIMO) throw new Error("La foto es demasiado chica.");
  const canvas = document.createElement("canvas");
  return achicarHastaEntrar(ancho, alto, async (m, calidad) => {
    canvas.width = m.ancho;
    canvas.height = m.alto;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    // Fondo blanco: un PNG transparente pasado a JPG quedaría negro.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, m.ancho, m.alto);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, m.ancho, m.alto);
    const aBlob = (tipo: string) => new Promise<Blob | null>((ok) => canvas.toBlob(ok, tipo, calidad));
    const webp = await aBlob("image/webp");
    // Un navegador sin WebP devuelve PNG: ahí va JPG.
    return webp?.type === "image/webp" ? webp : await aBlob("image/jpeg");
  });
}
