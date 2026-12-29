import { useState } from "react";
import { Boton } from "../../../components/ui";
import { esBillar } from "../../../lib/rubro";
import { useAuth } from "../../../store/AuthContext";
import PagarPersonal from "./PagarPersonal";

/**
 * «Pagar al personal», en Gastos operativos y en Mi plata. Sólo en el billar: en
 * los demás rubros no dibuja nada y Gastos operativos queda como siempre.
 */
export function BotonPagarPersonal({ onPagado, className = "" }: { onPagado: () => void; className?: string }) {
  const { rubro, puede } = useAuth();
  const [abierto, setAbierto] = useState(false);
  if (!esBillar(rubro) || !puede("mesas_billar") || !puede("gastos")) return null;
  return (
    <>
      <Boton variante="ghost" icono="users" className={className} onClick={() => setAbierto(true)}>
        Pagar al personal
      </Boton>
      {abierto && <PagarPersonal onClose={() => setAbierto(false)} onPagado={onPagado} />}
    </>
  );
}
