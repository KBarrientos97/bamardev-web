import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Chips, EncabezadoPagina } from "../../components/filtros";
import { AvisoOk, Cargando, ErrorMsg, useAviso } from "../../components/ui";
import { api } from "../../lib/api";
import { cierreMesDe } from "../../lib/cierreMes";
import { apiDiaADia, apiMetas } from "../../lib/diaADia/api";
import {
  comprasYGastosDelDia,
  diaDeLaDireccion,
  esDia,
  hoyDelNegocio,
  rangoDelPeriodo,
  type PeriodoDiaADia,
} from "../../lib/diaADia/diaADia";
import type { ListaDiaADia } from "../../lib/diaADia/tipos";
import { enfocaSolo } from "../../lib/nutricion/foco";
import { useAlVolver } from "../../lib/useAlVolver";
import { useApi } from "../../lib/useApi";
import { useSucursales } from "../../lib/useSucursales";
import { useAuth } from "../../store/AuthContext";
import { FormGasto } from "../Gastos";
import { CifrasDelDia } from "./diaADia/CifrasDelDia";
import { EnQueSeFue } from "./diaADia/EnQueSeFue";
import { MetasDeAhorro } from "./diaADia/MetasDeAhorro";
import { NavegadorDia } from "./diaADia/NavegadorDia";
import { PorDia } from "./diaADia/PorDia";

/** El día que se mira va en la dirección (`/dia-a-dia?dia=2026-11-28`); hoy, sin nada. */
const PARAM_DIA = "dia";

/**
 * Los días de un chip de «Por día». «7 días» va sin fechas: el backend da los
 * últimos 7 con SU hoy. Los otros se arman con el hoy del negocio; si todavía
 * no se sabe (el chip se tocó antes de la primera respuesta), se le pregunta
 * primero. Nunca con el reloj del equipo.
 */
async function diasDelPeriodo(
  periodo: PeriodoDiaADia,
  hoy: string | null,
  sucursalId: number | null,
  cierre: number,
): Promise<ListaDiaADia> {
  if (periodo === "SEMANA") return apiDiaADia.dias({ sucursalId });
  const elHoy = hoy ?? (await apiDiaADia.dias({ sucursalId })).hoy;
  return apiDiaADia.dias({ ...rangoDelPeriodo(periodo, elHoy, cierre), sucursalId });
}

/**
 * Finanzas › «Día a día» (CONTRATO-dia-a-dia-tablero-movil-2dic §5.2): lo que
 * ENTRÓ (ventas), lo que SALIÓ (compras de mercadería + gastos anotados) y lo
 * que QUEDA cada día, y cuánto hay que guardar por día para las metas. Vista de
 * caja: los números son los mismos de Reportes › Resumen, Gastos operativos y
 * el Reporte de compras para ese día (los calcula el backend).
 *
 * De arriba abajo: el día (con su navegador y sus tres cifras), en qué se fue
 * la plata ese día, el gráfico por día y las metas de ahorro.
 *
 * El día de referencia es el del NEGOCIO, el `hoy` que manda el backend (2-dic:
 * con el equipo en otra zona, «7 días» traía 6 y «Este mes» pedía un rango al
 * revés). El día que se mira vive en la dirección: navegar los días la
 * actualiza sin llenar el historial, y si la dirección cambia desde afuera (el
 * menú, «atrás») la pantalla la sigue.
 *
 * Existe sólo en el restaurante, para quien gestiona los gastos y además ve
 * costos y ganancia (ver `dia_a_dia` en `lib/permisos.ts`). La sucursal, con
 * el selector de siempre a quien ve más de una; las metas son del negocio.
 */
export default function DiaADia() {
  const { puede, negocio } = useAuth();
  const cierre = cierreMesDe(negocio);
  const suc = useSucursales();
  const sucursalId = suc.elegirSucursal ? suc.sucursalId : null;
  const [params, setParams] = useSearchParams();
  const [periodo, setPeriodo] = useState<PeriodoDiaADia>("SEMANA");
  // El último hoy que dijo el backend: no se pierde mientras se vuelve a pedir.
  const [hoySabido, setHoySabido] = useState<string | null>(null);

  // «7 días» no depende de hoy; los otros sí (pasada la medianoche son otros días).
  const claveDias = `${periodo}:${periodo === "SEMANA" ? "" : (hoySabido ?? "")}:${sucursalId ?? ""}:${cierre}`;
  const porDia = useApi(() => diasDelPeriodo(periodo, hoySabido, sucursalId, cierre), [claveDias], { clave: claveDias });
  const metas = useApi(() => apiMetas.listar(), []);
  // Null hasta la primera respuesta.
  const hoy = hoyDelNegocio(hoySabido, porDia.datos?.hoy, metas.datos?.hoy);

  // null = hoy. Desde el tablero se llega con un día (`?dia=`).
  const enLaDireccion = params.get(PARAM_DIA);
  const dia = diaDeLaDireccion(enLaDireccion, hoy);
  const claveDetalle = `${dia ?? "hoy"}:${sucursalId ?? ""}`;
  const detalle = useApi(() => apiDiaADia.detalle({ fecha: dia, sucursalId }), [claveDetalle], { clave: claveDetalle });
  const elDetalle = detalle.datos;

  // Se guarda el último hoy del backend. Si cambia con la pantalla abierta
  // (pasó la medianoche del negocio, 3-dic), lo que se ve es del día viejo: si
  // se miraba hoy, la pantalla sigue al hoy nuevo, y se vuelve a pedir lo que
  // todavía no lo sabe (el detalle de hoy, los días y las metas). Con otro
  // período que «7 días», los días se piden solos: su rango depende de hoy.
  useEffect(() => {
    if (hoy == null || hoy === hoySabido) return;
    setHoySabido(hoy);
    if (hoySabido == null) return;
    if (enLaDireccion == null && detalle.datos?.fecha !== hoy) detalle.recargar();
    if (periodo === "SEMANA" && porDia.datos?.hoy !== hoy) porDia.recargar();
    if (metas.datos?.hoy !== hoy) metas.recargar();
  }, [hoy, hoySabido, enLaDireccion, periodo, detalle, porDia, metas]);

  // Al volver a la pestaña (o a la ventana) se vuelven a pedir los días, y con ellos el hoy del backend.
  useAlVolver(() => porDia.recargar());
  // Lo que quedó hoy en el negocio entero, para «Guardé plata» (con un local elegido no es eso).
  const hoyQueda =
    sucursalId == null && hoy != null ? (porDia.datos?.dias.find((d) => d.fecha === hoy)?.queda ?? null) : null;

  // Hoy, un día futuro o uno mal escrito no quedan en la dirección: hoy va sin parámetro.
  useEffect(() => {
    if (enLaDireccion == null) return;
    if (esDia(enLaDireccion) && (hoy == null || enLaDireccion < hoy)) return;
    setParams(
      (p) => {
        const sin = new URLSearchParams(p);
        sin.delete(PARAM_DIA);
        return sin;
      },
      { replace: true },
    );
  }, [enLaDireccion, hoy, setParams]);

  /** Mirar otro día (null = hoy): cambia la dirección, sin sumar una entrada al historial. */
  function irAlDia(nuevo: string | null) {
    const aHoy = nuevo == null || (hoy != null && nuevo >= hoy);
    // «Hoy» siempre vuelve a pedir, aunque ya se esté en hoy (3-dic): de un día
    // para el otro el hoy del backend pudo cambiar y la flecha de adelante seguía apagada.
    if (aHoy) porDia.recargar();
    if (aHoy && enLaDireccion == null) {
      detalle.recargar();
      return;
    }
    setParams(
      (p) => {
        const sigue = new URLSearchParams(p);
        if (nuevo != null && (hoy == null || nuevo < hoy)) sigue.set(PARAM_DIA, nuevo);
        else sigue.delete(PARAM_DIA);
        return sigue;
      },
      { replace: true },
    );
  }

  /** La fecha del día que se miraba al tocar «Anotar un gasto» (la que dijo el backend). */
  const [anotando, setAnotando] = useState<string | null>(null);
  const [aviso, setAviso] = useAviso();
  const elDia = useRef<HTMLElement>(null);

  /** Un día tocado en el gráfico o en la tabla pasa a «El día» (y se lo trae a la vista si quedó arriba). */
  function elegirDia(fecha: string) {
    irAlDia(fecha);
    elDia.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-5">
      <EncabezadoPagina titulo="Día a día" subtitulo="Lo que entró, lo que salió y cuánto podés guardar" />

      {suc.elegirSucursal && (
        <Chips titulo="Sucursal" valor={suc.valorChip} opciones={suc.opciones} onChange={suc.alElegir} envolver grande />
      )}

      <AvisoOk>{aviso}</AvisoOk>

      <section ref={elDia} aria-label="El día" className="scroll-mt-4 space-y-3">
        {/* Hasta saber hoy (la primera respuesta) no hay flechas: el reloj del equipo puede ser otro día. */}
        {hoy != null ? (
          <NavegadorDia dia={dia ?? hoy} hoy={hoy} onCambiar={irAlDia} />
        ) : (
          <div aria-hidden="true" className="h-11" />
        )}
        {detalle.error && !elDetalle ? (
          <ErrorMsg onReintentar={detalle.recargar}>{detalle.error}</ErrorMsg>
        ) : !elDetalle ? (
          <Cargando />
        ) : (
          <CifrasDelDia dia={elDetalle} conteo={comprasYGastosDelDia(elDetalle)} />
        )}
      </section>

      {elDetalle && (
        <EnQueSeFue
          key={claveDetalle}
          detalle={elDetalle}
          registraCompras={puede("movimientos")}
          onAnotarGasto={() => setAnotando(elDetalle.fecha)}
        />
      )}

      <PorDia periodo={periodo} onPeriodo={setPeriodo} lista={porDia} elegido={dia ?? hoy} onElegir={elegirDia} />

      <MetasDeAhorro metas={metas} hoy={hoy} hoyQueda={hoyQueda} />

      {anotando != null && (
        <AnotarGasto
          fecha={anotando}
          sucursalId={sucursalId}
          onCerrar={() => setAnotando(null)}
          onGuardado={(texto) => {
            setAnotando(null);
            setAviso(texto);
            detalle.recargar();
            porDia.recargar();
            // Un gasto de un día cerrado cambia lo que viene quedando por día.
            metas.recargar();
          }}
        />
      )}
    </div>
  );
}

/**
 * «Anotar un gasto»: el formulario de Gastos operativos, el mismo, con la fecha
 * del día que se mira. Las categorías se piden al abrirlo (y se pueden crear
 * desde ahí, como en Gastos).
 */
function AnotarGasto({
  fecha,
  sucursalId,
  onCerrar,
  onGuardado,
}: {
  fecha: string;
  sucursalId: number | null;
  onCerrar: () => void;
  onGuardado: (texto: string) => void;
}) {
  const categorias = useApi(() => api.getCategoriasGasto(), []);
  return (
    <FormGasto
      gasto={null}
      categorias={categorias.datos ?? []}
      sucursalSugerida={sucursalId}
      fechaInicial={fecha}
      enfocar={enfocaSolo()}
      onCerrar={onCerrar}
      onGuardado={onGuardado}
      onCatalogo={(lista) => categorias.setDatos(lista)}
    />
  );
}
