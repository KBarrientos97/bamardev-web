import { useEffect, useRef, useState, type RefObject } from "react";
import { esQrDeMarcado, problemaDeCamara } from "./marcar";

/** Cuántas veces por segundo se mira el cuadro: más gasta batería sin leer antes. */
const CADA_MS = 150;

interface Detector {
  detect(fuente: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

/**
 * El lector de QR de la app (PLAN-MARCADO-QR M4): la cámara trasera en vivo y
 * nada más. No ofrece «leer desde la galería» a propósito (§0.7 S3): la foto
 * que llegó por WhatsApp no se puede cargar directo en la app.
 *
 * Lee con `BarcodeDetector` donde el navegador lo trae (Chrome de Android) y
 * con `jsqr` donde no (el Safari del iPhone); `jsqr` se baja sólo si hace
 * falta. Sólo devuelve QR de marcado: cualquier otro se ignora y sigue
 * buscando, así un cartel con otro QR al lado no estorba.
 */
export function useLectorQr(
  video: RefObject<HTMLVideoElement | null>,
  activo: boolean,
  alLeer: (texto: string) => void,
): { error: string | null; otroQr: boolean } {
  const [error, setError] = useState<string | null>(null);
  const [otroQr, setOtroQr] = useState(false);
  const alLeerRef = useRef(alLeer);
  alLeerRef.current = alLeer;

  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    let flujo: MediaStream | null = null;
    let elemento: HTMLVideoElement | null = null;
    let reloj: ReturnType<typeof setTimeout> | undefined;
    setError(null);
    setOtroQr(false);

    const lienzo = document.createElement("canvas");
    const ctx = lienzo.getContext("2d", { willReadFrequently: true });

    const arrancar = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Este navegador no deja usar la cámara. Abrí la app BamarDev en Chrome o Safari.");
        return;
      }
      try {
        flujo = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
      } catch (e) {
        if (vivo) setError(problemaDeCamara(e));
        return;
      }
      if (!vivo || !video.current) {
        flujo.getTracks().forEach((t) => t.stop());
        return;
      }
      elemento = video.current;
      elemento.srcObject = flujo;
      video.current.setAttribute("playsinline", "true");
      await video.current.play().catch(() => undefined);

      const Nativo = (globalThis as unknown as { BarcodeDetector?: new (o: object) => Detector }).BarcodeDetector;
      let detector: Detector | null = null;
      if (Nativo) {
        try {
          detector = new Nativo({ formats: ["qr_code"] });
        } catch {
          detector = null;
        }
      }
      const jsQR = detector ? null : (await import("jsqr")).default;

      const mirar = async () => {
        if (!vivo) return;
        const v = video.current;
        if (v && v.readyState >= 2 && v.videoWidth > 0) {
          let texto: string | null = null;
          try {
            if (detector) {
              texto = (await detector.detect(v))[0]?.rawValue ?? null;
            } else if (jsQR && ctx) {
              // Un cuadro chico alcanza para un QR de versión 3 y es mucho más rápido.
              const escala = Math.min(1, 640 / v.videoWidth);
              lienzo.width = Math.round(v.videoWidth * escala);
              lienzo.height = Math.round(v.videoHeight * escala);
              ctx.drawImage(v, 0, 0, lienzo.width, lienzo.height);
              const img = ctx.getImageData(0, 0, lienzo.width, lienzo.height);
              texto = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? null;
            }
          } catch {
            texto = null;
          }
          if (texto && esQrDeMarcado(texto)) {
            alLeerRef.current(texto.trim());
            return;
          }
          if (texto) setOtroQr(true);
        }
        reloj = setTimeout(() => void mirar(), CADA_MS);
      };
      void mirar();
    };
    void arrancar();

    return () => {
      vivo = false;
      if (reloj) clearTimeout(reloj);
      flujo?.getTracks().forEach((t) => t.stop());
      if (elemento) elemento.srcObject = null;
    };
  }, [activo, video]);

  return { error, otroQr };
}
