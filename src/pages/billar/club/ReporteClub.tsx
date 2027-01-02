import { useEffect, useState } from "react";
import { Cargando, ErrorMsg, Input, Kpi } from "../../../components/ui";
import { cierreMesDe, mesDeDia, primerDiaDelMes } from "../../../lib/cierreMes";
import { fmtMoney } from "../../../lib/format";
import { useAuth } from "../../../store/AuthContext";
import { apiClub, type ReporteClubApi } from "./apiClub";
import { fmtTiempoClub } from "./calculoClub";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * El reporte del club (sólo administrador): cuántas recompensas se ganaron,
 * se usaron y están pendientes, y lo que costaron en tiempo de mesa. El rango
 * arranca en el mes en curso.
 */
export default function ReporteClub() {
  const { negocio } = useAuth();
  const hoy = new Date();
  const [desde, setDesde] = useState(() => {
    const cierre = cierreMesDe(negocio);
    return primerDiaDelMes(mesDeDia(iso(hoy), cierre), cierre);
  });
  const [hasta, setHasta] = useState(iso(hoy));
  const [r, setR] = useState<ReporteClubApi | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!desde || !hasta || desde > hasta) return;
    setR(null);
    setError("");
    apiClub.reporte(desde, hasta).then(setR).catch((e) => setError(e instanceof Error ? e.message : "No se pudo cargar."));
  }, [desde, hasta]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-[13px] font-semibold text-texto-2">
          Desde
          <Input className="mt-1" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label className="text-[13px] font-semibold text-texto-2">
          Hasta
          <Input className="mt-1" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
      </div>
      {desde > hasta ? (
        <ErrorMsg>La fecha de inicio es posterior a la final.</ErrorMsg>
      ) : error ? (
        <ErrorMsg>{error}</ErrorMsg>
      ) : !r ? (
        <Cargando />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi etiqueta="Ganadas" valor={String(r.generadas.cantidad)} pie={fmtMoney(r.generadas.bs)} icono="gift" />
            <Kpi etiqueta="Usadas" valor={String(r.canjeadas.cantidad)} pie={fmtMoney(r.canjeadas.bs)} icono="checkCirculo" tono="rojo" />
            <Kpi etiqueta="Pendientes" valor={String(r.pendientes.cantidad)} pie={fmtMoney(r.pendientes.bs)} icono="clock" tono="amarillo" />
            <Kpi etiqueta="Vencidas" valor={String(r.vencidas.cantidad)} pie={fmtMoney(r.vencidas.bs)} icono="alert" tono="rojo" />
          </div>
          <div className="card space-y-1 px-4 py-3 text-[13px]">
            <p className="font-semibold text-texto">Horas acumuladas: {fmtTiempoClub(r.horasAcumuladas)}</p>
            <p className="text-texto-2">
              Se dejó de cobrar {fmtMoney(r.impacto.descuentosBs)} en {r.impacto.sesionesMiembros} sesiones de clientes del
              club (vendieron {fmtMoney(r.impacto.ventasMiembrosBs)}).
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="card px-4 py-3 text-[13px]">
              <p className="mb-2 font-semibold text-texto">Más horas</p>
              {r.topHoras.length === 0 && <p className="text-texto-3">Sin datos en el período</p>}
              <ul className="space-y-1">
                {r.topHoras.map((x) => (
                  <li key={x.miembroId} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate">{x.nombre}</span>
                    <span className="shrink-0 tabular-nums">{fmtTiempoClub(x.horas)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="card px-4 py-3 text-[13px]">
              <p className="mb-2 font-semibold text-texto">Más visitas</p>
              {r.topVisitas.length === 0 && <p className="text-texto-3">Sin datos en el período</p>}
              <ul className="space-y-1">
                {r.topVisitas.map((x) => (
                  <li key={x.miembroId} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate">{x.nombre}</span>
                    <span className="shrink-0 tabular-nums">{x.visitas}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
