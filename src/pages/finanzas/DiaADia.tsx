import { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Chips, EncabezadoPagina } from "../../components/filtros";
import { AvisoOk, Cargando, ErrorMsg, useAviso } from "../../components/ui";
import { api } from "../../lib/api";
import { apiDiaADia, apiMetas } from "../../lib/diaADia/api";
import {
  comprasYGastosDelDia,
  diaDeLaDireccion,
  rangoDelPeriodo,
  type PeriodoDiaADia,
} from "../../lib/diaADia/diaADia";
import { isoDia } from "../../lib/format";
import { enfocaSolo } from "../../lib/nutricion/foco";
import { useApi } from "../../lib/useApi";
import { useSucursales } from "../../lib/useSucursales";
import { useAuth } from "../../store/AuthContext";
import { FormGasto } from "../Gastos";
import { CifrasDelDia } from "./diaADia/CifrasDelDia";
import { EnQueSeFue } from "./diaADia/EnQueSeFue";
import { MetasDeAhorro } from "./diaADia/MetasDeAhorro";
import { NavegadorDia } from "./diaADia/NavegadorDia";
import { PorDia } from "./diaADia/PorDia";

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
 * Existe sólo en el restaurante, para quien gestiona los gastos y además ve
 * costos y ganancia (ver `dia_a_dia` en `lib/permisos.ts`). La sucursal, con
 * el selector de siempre a quien ve más de una; las metas son del negocio.
 */
export default function DiaADia() {
  const { puede } = useAuth();
  const suc = useSucursales();
  const sucursalId = suc.elegirSucursal ? suc.sucursalId : null;
  const [params] = useSearchParams();
  // Hoy del equipo sólo para armar los días que se piden; el de verdad lo dice el backend.
  const hoyLocal = isoDia(new Date());
  // null = hoy. Desde el tablero se puede llegar con un día (`?dia=`).
  const [dia, setDia] = useState<string | null>(() => diaDeLaDireccion(params.get("dia"), hoyLocal));
  const [periodo, setPeriodo] = useState<PeriodoDiaADia>("SEMANA");
  const rango = rangoDelPeriodo(periodo, hoyLocal);
  const claveDias = `${rango.desde}:${rango.hasta}:${sucursalId ?? ""}`;
  const porDia = useApi(() => apiDiaADia.dias({ ...rango, sucursalId }), [claveDias], { clave: claveDias });
  const claveDetalle = `${dia ?? "hoy"}:${sucursalId ?? ""}`;
  const detalle = useApi(() => apiDiaADia.detalle({ fecha: dia, sucursalId }), [claveDetalle], { clave: claveDetalle });
  const metas = useApi(() => apiMetas.listar(), []);
  const hoy = porDia.datos?.hoy ?? metas.datos?.hoy ?? hoyLocal;
  const diaVisto = dia ?? hoy;
  // Lo que quedó hoy en el negocio entero, para «Guardé plata» (con un local elegido no es eso).
  const hoyQueda = sucursalId == null ? (porDia.datos?.dias.find((d) => d.fecha === hoy)?.queda ?? null) : null;

  const [anotando, setAnotando] = useState(false);
  const [aviso, setAviso] = useAviso();
  const elDia = useRef<HTMLElement>(null);

  /** Un día tocado en el gráfico o en la tabla pasa a «El día» (y se lo trae a la vista si quedó arriba). */
  function elegirDia(fecha: string) {
    setDia(fecha >= hoy ? null : fecha);
    elDia.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-5">
      <EncabezadoPagina titulo="Día a día" subtitulo="Lo que entró, lo que salió y cuánto podés guardar" />

      {suc.elegirSucursal && (
        <Chips titulo="Sucursal" valor={suc.valorChip} opciones={suc.opciones} onChange={suc.alElegir} envolver />
      )}

      <AvisoOk>{aviso}</AvisoOk>

      <section ref={elDia} aria-label="El día" className="scroll-mt-4 space-y-3">
        <NavegadorDia dia={diaVisto} hoy={hoy} onCambiar={setDia} />
        {detalle.error && !detalle.datos ? (
          <ErrorMsg onReintentar={detalle.recargar}>{detalle.error}</ErrorMsg>
        ) : !detalle.datos ? (
          <Cargando />
        ) : (
          <CifrasDelDia dia={detalle.datos} conteo={comprasYGastosDelDia(detalle.datos)} />
        )}
      </section>

      {detalle.datos && (
        <EnQueSeFue
          key={claveDetalle}
          detalle={detalle.datos}
          registraCompras={puede("movimientos")}
          onAnotarGasto={() => setAnotando(true)}
        />
      )}

      <PorDia
        periodo={periodo}
        onPeriodo={setPeriodo}
        lista={porDia}
        hoy={hoy}
        elegido={diaVisto}
        onElegir={elegirDia}
      />

      <MetasDeAhorro metas={metas} hoy={hoy} hoyQueda={hoyQueda} />

      {anotando && (
        <AnotarGasto
          fecha={diaVisto}
          sucursalId={sucursalId}
          onCerrar={() => setAnotando(false)}
          onGuardado={(texto) => {
            setAnotando(false);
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
