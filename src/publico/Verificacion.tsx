import { useEffect, useRef } from "react";
import Captcha from "./Captcha";
import type { EstadoDeVerificacion } from "./useVerificacion";

/**
 * El widget de `useVerificacion`: invisible salvo que Cloudflare dude. Recién
 * ahí aparece el recuadro (y se lleva la pantalla hasta él), o el botón para
 * reintentar si la verificación falló.
 */
export default function Verificacion({ v, color }: { v: EstadoDeVerificacion; color: string }) {
  const caja = useRef<HTMLDivElement>(null);
  const pide = v.estado === "pide" && !v.token;
  const fallo = v.estado === "fallo" && !v.token;

  useEffect(() => {
    if (pide) caja.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [pide]);

  if (!v.siteKey) return null;
  return (
    // Sin nada que mostrar no ocupa lugar: ni siquiera el margen del formulario.
    <div ref={caja} className={pide || fallo ? "space-y-2" : "!mt-0 space-y-2"}>
      {pide && (
        <p role="status" className="rounded-xl bg-[#FFFBEB] px-3.5 py-2.5 text-[13px] font-semibold text-[#92400E]">
          Tildá el recuadro para seguir: así sabemos que no sos un robot.
        </p>
      )}
      <Captcha key={v.vuelta} siteKey={v.siteKey} onToken={v.alToken} onEstado={v.alEstado} discreto />
      {fallo && (
        <div role="alert" className="rounded-xl bg-[#FEE2E2] px-3.5 py-2.5 text-sm text-[#B91C1C]">
          No pudimos verificar que no sos un robot.{" "}
          <button type="button" onClick={v.reiniciar} className="font-bold underline" style={{ color }}>
            Reintentar
          </button>
        </div>
      )}
    </div>
  );
}
