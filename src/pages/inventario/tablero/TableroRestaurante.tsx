import { useId, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "../../../components/Icon";
import { Cargando, ErrorMsg } from "../../../components/ui";
import { apiDiaADia, apiMetas } from "../../../lib/diaADia/api";
import { fmtPlata } from "../../../lib/format";
import { recetasActivas } from "../../../lib/recetas/donde";
import { apiReponer } from "../../../lib/reponer/api";
import {
  TOPE_EN_EL_TABLERO,
  avisosPorUrgencia,
  textoPlato,
  textoPorque,
  textoQueda,
  type AvisoReponer,
} from "../../../lib/reponer/reponer";
import { useAlVolver } from "../../../lib/useAlVolver";
import { useApi } from "../../../lib/useApi";
import { useAuth } from "../../../store/AuthContext";
import { BarrasEntroSalio } from "../../finanzas/diaADia/BarrasEntroSalio";
import { CifrasDelDia } from "../../finanzas/diaADia/CifrasDelDia";
import { RUTA_PRODUCCION } from "../InsumosReceta";
import { RUTA_REGISTRAR_COMPRA } from "../Movimientos";

/** «Día a día» (`/dia-a-dia`), y con un día elegido. */
const RUTA_DIA_A_DIA = "/dia-a-dia";

/**
 * Lo que el tablero del restaurante suma arriba de lo de siempre
 * (CONTRATO-dia-a-dia-tablero-movil-2dic §5.3):
 *  - «Hoy» (con «Día a día»): las tres cifras del día y, si hay metas con
 *    fecha, lo que hay que guardar por día;
 *  - «Para reponer» (con las recetas prendidas): lo que se acaba, por urgencia;
 *  - «Últimos 7 días» (con «Día a día»): lo que entró y salió cada día.
 *
 * El tablero lo dibuja sólo en el restaurante (`Dashboard.tsx`); sin ninguna
 * de las dos cosas no dibuja nada.
 */
export function TableroRestaurante({ sucursalId }: { sucursalId: number | null }) {
  const { puede, negocio } = useAuth();
  const reponer = recetasActivas(negocio) ? <ParaReponer sucursalId={sucursalId} /> : null;
  if (puede("dia_a_dia")) return <DiaADiaEnElTablero sucursalId={sucursalId} entre={reponer} />;
  return reponer;
}

/** «Hoy» y «Últimos 7 días»: una sola consulta (los últimos 7 días con hoy) para las dos. */
function DiaADiaEnElTablero({ sucursalId, entre }: { sucursalId: number | null; entre: ReactNode }) {
  const id = useId();
  const navigate = useNavigate();
  const clave = sucursalId ?? "";
  const dias = useApi(() => apiDiaADia.dias({ sucursalId }), [clave], { clave });
  // Lo que hay que guardar por día es del negocio entero: no depende de la sucursal.
  const metas = useApi(() => apiMetas.listar(), []);
  // Abierto de un día para el otro (3-dic): al volver a la pestaña, «Hoy» y los 7 días se vuelven a pedir.
  useAlVolver(() => {
    dias.recargar();
    metas.recargar();
  });
  const datos = dias.datos;
  const hoy = datos ? (datos.dias.find((d) => d.fecha === datos.hoy) ?? datos.dias[datos.dias.length - 1]) : null;
  const necesita = metas.datos?.necesitaPorDia ?? 0;

  return (
    <>
      <section aria-labelledby={`${id}-hoy`} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={`${id}-hoy`} className="text-[15px] font-bold text-texto">
            Hoy
          </h2>
          <Link
            to={RUTA_DIA_A_DIA}
            className="flex min-h-11 items-center gap-1 text-[13px] font-semibold text-primary-700 hover:underline"
          >
            Ver el día a día <Icon name="chevronRight" size={15} />
          </Link>
        </div>
        {dias.error && !datos ? (
          <ErrorMsg onReintentar={dias.recargar}>{dias.error}</ErrorMsg>
        ) : !datos ? (
          <Cargando />
        ) : (
          hoy && <CifrasDelDia dia={hoy} />
        )}
        {necesita > 0 && (
          <p className="text-[13px] font-semibold text-texto-2">Para tus metas: {fmtPlata(necesita)} por día</p>
        )}
      </section>

      {entre}

      {datos && (
        <section aria-labelledby={`${id}-semana`} className="card min-w-0 space-y-3 p-5">
          <h2 id={`${id}-semana`} className="text-[15px] font-bold text-texto">
            Últimos 7 días
          </h2>
          <BarrasEntroSalio
            dias={datos.dias}
            hoy={datos.hoy}
            onElegir={(fecha) => navigate(fecha >= datos.hoy ? RUTA_DIA_A_DIA : `${RUTA_DIA_A_DIA}?dia=${fecha}`)}
          />
        </section>
      )}
    </>
  );
}

/**
 * «Para reponer»: hasta 6 renglones por urgencia y «Ver todos (N)». Cada uno
 * dice lo que queda, por qué y qué hacer: «Preparar» (a Producción) un
 * preparado, «Comprar» (a Movimientos) un insumo. Los platos que ya no
 * alcanzan, con lo que los limita. Es un aviso: no frena nada.
 */
function ParaReponer({ sucursalId }: { sucursalId: number | null }) {
  const id = useId();
  const { puede } = useAuth();
  const clave = sucursalId ?? "";
  const lista = useApi(() => apiReponer.listar(sucursalId), [clave], { clave });
  const [todos, setTodos] = useState(false);
  const datos = lista.datos;
  // Con una sesión vieja las recetas pueden estar apagadas en el negocio: no hay qué avisar.
  if (datos && !datos.activo) return null;
  const avisos = datos ? avisosPorUrgencia(datos) : [];
  const visibles = todos ? avisos : avisos.slice(0, TOPE_EN_EL_TABLERO);

  return (
    <section aria-labelledby={`${id}-titulo`} className="card p-5">
      <h2 id={`${id}-titulo`} className="mb-2 text-[15px] font-bold text-texto">
        Para reponer
      </h2>
      {lista.error && !datos ? (
        <ErrorMsg onReintentar={lista.recargar}>{lista.error}</ErrorMsg>
      ) : !datos ? (
        <Cargando />
      ) : avisos.length === 0 ? (
        <p className="py-3 text-center text-[13px] text-texto-3">Todo alcanza por ahora.</p>
      ) : (
        <>
          <ul className="divide-y divide-borde-soft">
            {visibles.map((a) => (
              <FilaReponer key={a.clave} aviso={a} prepara={puede("produccion")} compra={puede("movimientos")} />
            ))}
          </ul>
          {avisos.length > TOPE_EN_EL_TABLERO && (
            <button
              type="button"
              onClick={() => setTodos((v) => !v)}
              className="mt-1 min-h-11 text-[13px] font-semibold text-primary-700 hover:underline"
            >
              {todos ? "Ver menos" : `Ver todos (${datos.total})`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

/**
 * «Preparar» / «Comprar»: a la derecha, en la misma fila que el nombre (2-dic:
 * a 360 px bajaba siempre a su renglón y 6 avisos ocupaban ~700 px). En el
 * teléfono, compacto; desde 640 px, el de siempre.
 */
const ACCION =
  "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-primary-50 px-3 text-[13px] font-semibold text-primary-700 transition-colors hover:bg-primary-100 sm:gap-2 sm:px-4 sm:text-sm";

/** Un renglón: lo que se acaba (con qué hacer) o un plato que no alcanza. */
function FilaReponer({ aviso, prepara, compra }: { aviso: AvisoReponer; prepara: boolean; compra: boolean }) {
  if (aviso.tipo === "PLATO") {
    return (
      <li className="flex items-center gap-3 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-danger-bg text-danger-text">
          <Icon name="cubiertos" size={17} />
        </span>
        <p className="min-w-0 flex-1 break-words text-sm font-semibold text-texto">{textoPlato(aviso.plato)}</p>
      </li>
    );
  }
  const r = aviso.renglon;
  const sinStock = r.stock <= 0;
  const porque = textoPorque(r);
  // A la izquierda el nombre y, debajo, el motivo en una línea (lo que queda · por qué); el botón al lado.
  return (
    <li className="flex items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-bold text-texto">{r.nombre}</p>
        <p className="break-words text-[13px]">
          <span className={`font-semibold ${sinStock ? "text-danger-text" : "text-warning-text"}`}>{textoQueda(r)}</span>
          {porque && <span className="text-texto-3"> · {porque}</span>}
        </p>
      </div>
      {aviso.tipo === "PREPARADO"
        ? prepara && (
            <Link to={RUTA_PRODUCCION} aria-label={`Preparar ${r.nombre}`} className={ACCION}>
              <Icon name="fuego" size={16} />
              Preparar
            </Link>
          )
        : compra && (
            <Link to={RUTA_REGISTRAR_COMPRA} aria-label={`Comprar ${r.nombre}`} className={ACCION}>
              <Icon name="cart" size={16} />
              Comprar
            </Link>
          )}
    </li>
  );
}
