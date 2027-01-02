import { Link } from "react-router-dom";
import { mesAnterior, mesDeDia, mesSiguiente, primerDiaDelMes, tramoCorto, ultimoDiaDelMes } from "../lib/cierreMes";
import { useAuth } from "../store/AuthContext";
import { Icon } from "./Icon";

/**
 * El mes que se mira cuando el del negocio no cierra a fin de mes (billar,
 * `lib/cierreMes`): «‹ 11 dic – 10 ene ›». El campo «enero de 2027» de siempre
 * no sirve ahí: no dice que enero empezó en diciembre.
 */
export function MesDelNegocio({
  mes,
  cierre,
  hoy,
  onCambio,
}: {
  /** El mes por donde cierra, `yyyy-MM`. */
  mes: string;
  cierre: number;
  hoy: string;
  onCambio: (mes: string) => void;
}) {
  const { puede } = useAuth();
  const actual = mesDeDia(hoy, cierre);
  const boton = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-borde bg-white text-texto-2 hover:bg-muted";
  return (
    <div className="w-full sm:w-auto">
      <p className="mb-1 text-[13px] font-semibold text-texto-2">
        {mes === actual ? "Este mes" : mes === mesAnterior(actual) ? "Mes pasado" : "Mes"}
        {puede("cierre_mes") && (
          <Link to="/configuracion/cierre-mes" className="ml-2 text-xs font-semibold text-primary-700 hover:underline">
            Cambiar el cierre
          </Link>
        )}
      </p>
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Mes anterior" className={boton} onClick={() => onCambio(mesAnterior(mes))}>
          <Icon name="chevronLeft" size={18} />
        </button>
        <p className="min-w-[170px] flex-1 text-center text-[15px] font-bold text-texto sm:flex-none" aria-live="polite">
          {tramoCorto(primerDiaDelMes(mes, cierre), ultimoDiaDelMes(mes, cierre))} {mes.slice(0, 4)}
        </p>
        <button type="button" aria-label="Mes siguiente" className={boton} onClick={() => onCambio(mesSiguiente(mes))}>
          <Icon name="chevronRight" size={18} />
        </button>
      </div>
    </div>
  );
}
