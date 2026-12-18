import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../store/AuthContext";
import { apiMarcado, type AsistenciaDelDia, type PersonaDelDia } from "../../lib/marcado/apiMarcado";
import { minutos, resumenDePersona } from "../../lib/marcado/asistencia";
import { Tarjeta } from "../billar/ui";

/** Cada cuánto se refresca: la Supervisión queda abierta toda la mañana. */
const CADA_MS = 60_000;

/**
 * «Asistencia de hoy» dentro de la Supervisión (17-dic-2026): quién entró, a
 * qué hora, quién ya se fue, quién llegó tarde y quién falta. Sólo con el
 * marcado prendido y `marcado.ver` (la sección `marcado_hoy`): sin eso no se
 * pide nada ni se dibuja nada. Si el pedido falla, tampoco: la Supervisión es
 * de la caja, y esto es un agregado.
 *
 * `sucursalId`: la que se está mirando; sin ella, todas las que ve.
 */
export default function TarjetaAsistenciaHoy({ sucursalId }: { sucursalId?: number | null }) {
  const { puede } = useAuth();
  const ve = puede("marcado_hoy");
  const [datos, setDatos] = useState<AsistenciaDelDia | null>(null);

  useEffect(() => {
    if (!ve) return;
    let vigente = true;
    const traer = () =>
      apiMarcado.hoy().then(
        (d) => vigente && setDatos(d),
        () => undefined,
      );
    void traer();
    const t = setInterval(() => void traer(), CADA_MS);
    return () => {
      vigente = false;
      clearInterval(t);
    };
  }, [ve]);

  if (!ve || !datos) return null;
  const sucursales = sucursalId != null && datos.sucursales.some((s) => s.id === sucursalId)
    ? datos.sucursales.filter((s) => s.id === sucursalId)
    : datos.sucursales;
  // Con la clave de la sucursal: quien marcó en dos aparece en las dos.
  const filas = sucursales.flatMap((s) => s.personas.map((p) => ({ clave: `${s.id}-${p.personalId}`, p })));
  const marcaron = filas.filter((f) => f.p.estado !== "SIN_MARCAR").length;
  const faltan = filas.filter((f) => f.p.falta).length;

  return (
    <Tarjeta
      icono="clock"
      titulo="Asistencia de hoy"
      extra={`${marcaron} marcaron${faltan ? ` · ${faltan} ${faltan === 1 ? "falta" : "faltan"}` : ""}`}
      cuerpo="p-0"
    >
      {filas.length === 0 ? (
        <p className="px-4 py-3 text-[13px] text-texto-3 sm:px-5">Nadie marcó todavía.</p>
      ) : (
        <ul className="divide-y divide-borde-soft">
          {filas.map((f) => (
            <FilaPersona key={f.clave} p={f.p} />
          ))}
        </ul>
      )}
      <div className="border-t border-borde-soft px-4 py-2.5 text-right sm:px-5">
        <Link to="/asistencia" className="text-[13px] font-semibold text-primary-700 hover:underline">
          Ver la asistencia completa
        </Link>
      </div>
    </Tarjeta>
  );
}

function FilaPersona({ p }: { p: PersonaDelDia }) {
  const r = resumenDePersona(p);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-[13px] sm:px-5">
      <span className="min-w-0 flex-1 truncate font-semibold text-texto">{p.nombre}</span>
      {r.entrada ? (
        <span className="tabular-nums text-texto-2">
          Entró {r.entrada}
          {r.salida ? ` · Salió ${r.salida}` : r.trabajando ? " · Trabajando" : ""}
        </span>
      ) : r.falta ? null : (
        <span className="text-texto-4">Todavía no marcó</span>
      )}
      {r.atrasoMin > 0 && (
        <span className="rounded-lg bg-danger-bg px-2 py-0.5 text-[12px] font-semibold text-danger-text">
          Atraso {minutos(r.atrasoMin)}
        </span>
      )}
      {r.falta && (
        <span className="rounded-lg bg-danger-bg px-2 py-0.5 text-[12px] font-semibold text-danger-text">Falta</span>
      )}
    </li>
  );
}
