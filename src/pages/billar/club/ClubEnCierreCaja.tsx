import { useEffect, useState } from "react";
import { fmtMoney } from "../../../lib/format";
import { Nota } from "../ui";
import { apiClub } from "./apiClub";

/**
 * Una línea informativa en el cierre de caja: lo que se dejó de cobrar por
 * recompensas del Club en el turno. NO entra en el arqueo (el descuento es real:
 * la venta ya se registró por lo cobrado); sólo explica por qué el total de las
 * mesas es menor que lo que dice la tarifa. Si la consulta falla, avisa chico y
 * sigue: nunca debe trabar el cierre.
 */
export function useClubDeCaja(cajaId: number | undefined) {
  const [d, setD] = useState<{ cantidad: number; bs: number } | null>(null);
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    if (!cajaId) return;
    let vivo = true;
    apiClub
      .deCaja(cajaId)
      .then((r) => vivo && setD(r))
      .catch(() => vivo && setFallo(true));
    return () => {
      vivo = false;
    };
  }, [cajaId]);
  return { d, fallo };
}

export default function ClubEnCierreCaja({ d, fallo }: { d: { cantidad: number; bs: number } | null; fallo: boolean }) {
  if (fallo) {
    return (
      <p className="px-4 pt-2 text-[12px] text-texto-3">No se pudo traer lo del Club de jugadores; no afecta el cierre.</p>
    );
  }
  if (!d || d.cantidad === 0) return null;
  return (
    <div className="px-4 pt-3">
      <Nota tono="gris" icono="userHeart">
        Club de jugadores: se dejó de cobrar {fmtMoney(d.bs)} ({d.cantidad}{" "}
        {d.cantidad === 1 ? "recompensa" : "recompensas"}).
      </Nota>
    </div>
  );
}
