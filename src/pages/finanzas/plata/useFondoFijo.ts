import { useEffect, useState } from "react";
import { fmtMoney } from "../../../lib/format";
import { apiPlata } from "./apiPlata";

/**
 * El fondo fijo de la caja (Mi plata, 20-dic): la apertura del billar lo
 * propone y el cierre dice cuánto dejar. null mientras carga, si no hay fondo
 * fijo o si no se pudo leer (un servidor anterior, sin permiso): la caja queda
 * como siempre.
 */
export function useFondoFijo(activo = true): number | null {
  const [fondo, setFondo] = useState<number | null>(null);
  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    apiPlata
      .fondo()
      .then((r) => vivo && setFondo(r.fondoFijo))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [activo]);
  return fondo;
}

/**
 * Lo que dice el cierre con fondo fijo, según lo contado: cuánto dejar en la
 * caja y cuánto va al QR.
 */
export function textoFondoAlCerrar(contado: number, fondo: number): string {
  const pasar = Math.round((contado - fondo) * 100) / 100;
  if (pasar < 0) return `Contaste menos que el fondo fijo (${fmtMoney(fondo)}): dejá todo en la caja.`;
  if (pasar === 0) return `Dejá los ${fmtMoney(fondo)} en la caja para el próximo turno.`;
  return `Dejá ${fmtMoney(fondo)} en la caja para el próximo turno. El resto, ${fmtMoney(pasar)}, va al QR.`;
}
