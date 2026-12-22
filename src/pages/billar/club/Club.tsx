import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Boton, Cargando, ErrorMsg, Input, Kpi, Vacio } from "../../../components/ui";
import { fmtFecha, fmtMoney } from "../../../lib/format";
import { tienePermiso } from "../../../lib/permisos";
import { useAuth } from "../../../store/AuthContext";
import { ChipFiltro, Nota } from "../ui";
import { apiClub, type AjustesClub, type MiembroLista, type ResumenClub } from "./apiClub";
import { fmtTiempoClub } from "./calculoClub";
import DetalleMiembro from "./DetalleMiembro";
import ReporteClub from "./ReporteClub";
import SelectorMiembro from "./SelectorMiembro";

/**
 * El Club de jugadores frecuentes: los clientes con su avance hacia la próxima
 * recompensa. Lo opera quien atiende (`billar.operar`); la plata del club (lo
 * descontado, el reporte, ajustar horas) es del administrador (`billar.admin`).
 */
export default function Club() {
  const { usuario } = useAuth();
  const admin = tienePermiso(usuario, "billar.admin");
  const [pestana, setPestana] = useState<"clientes" | "reporte">("clientes");
  const [ajustes, setAjustes] = useState<AjustesClub | null>(null);
  const [resumen, setResumen] = useState<ResumenClub | null>(null);
  const [q, setQ] = useState("");
  const [estado, setEstado] = useState<"activos" | "inactivos">("activos");
  const [lista, setLista] = useState<MiembroLista[] | null>(null);
  const [error, setError] = useState("");
  const [abierto, setAbierto] = useState<number | null>(null);
  const [registrando, setRegistrando] = useState(false);

  const cargar = useCallback(() => {
    setError("");
    apiClub.ajustes().then(setAjustes).catch((e) => setError(e instanceof Error ? e.message : "No se pudo cargar el club."));
    if (admin) apiClub.resumen().then(setResumen).catch(() => setResumen(null));
    apiClub
      .miembros(q.trim(), estado)
      .then(setLista)
      .catch((e) => setError(e instanceof Error ? e.message : "No se pudo cargar la lista."));
  }, [q, estado, admin]);

  useEffect(() => {
    const t = setTimeout(cargar, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [cargar, q]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-6">
      <header className="flex flex-wrap items-center gap-3">
        {/* `basis-48` y no `truncate`: a 360 px el título se achicaba a "Club de jugad…"; así reserva su ancho y el botón baja de renglón (como EncabezadoPagina). */}
        <h1 className="min-w-0 flex-1 basis-48 text-xl font-bold text-texto">Club de jugadores</h1>
        <Boton icono="plus" onClick={() => setRegistrando(true)}>
          Registrar cliente
        </Boton>
      </header>

      {ajustes && !ajustes.activo && (
        <Nota tono="ambar" icono="info">
          El club está apagado: nadie acumula horas ni canjea recompensas.{" "}
          {admin && (
            <Link className="font-semibold underline" to="/mesas-billar?tab=tarifas">
              Prenderlo en Mesas de billar › Tarifas
            </Link>
          )}
        </Nota>
      )}

      {admin && (
        <div className="flex gap-2">
          <ChipFiltro activo={pestana === "clientes"} etiqueta="Clientes" onClick={() => setPestana("clientes")} />
          <ChipFiltro activo={pestana === "reporte"} etiqueta="Reporte" onClick={() => setPestana("reporte")} />
        </div>
      )}

      {pestana === "reporte" && admin ? (
        <ReporteClub />
      ) : (
        <>
          {admin && resumen && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi etiqueta="Clientes" valor={String(resumen.activos)} icono="users" />
              {/* Etiquetas cortas: la tarjeta (components/ui) no deja aire entre la etiqueta y el ícono, y a 1366 px
                  «RECOMPENSAS DISPONIBLES» se pegaba al regalo. El pie dice de qué se trata. */}
              <Kpi etiqueta="Disponibles" pie="recompensas" valor={String(resumen.recompensasDisponibles)} icono="gift" tono="amarillo" />
              <Kpi etiqueta="Usadas" pie="recompensas" valor={String(resumen.recompensasCanjeadas)} icono="checkCirculo" />
              <Kpi etiqueta="Descontado" valor={fmtMoney(resumen.descuentosBs)} icono="tag" tono="rojo" />
            </div>
          )}
          {/* El buscador ocupa su fila y Activos/Inactivos van juntos en la de abajo: antes «Activos» quedaba al lado del buscador e «Inactivos» solo en otra fila. */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-[12rem] flex-1 max-sm:basis-full">
              <Input
                type="search"
                placeholder="Buscar por celular o nombre"
                aria-label="Buscar cliente del club"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <ChipFiltro activo={estado === "activos"} etiqueta="Activos" onClick={() => setEstado("activos")} />
            <ChipFiltro activo={estado === "inactivos"} etiqueta="Inactivos" onClick={() => setEstado("inactivos")} />
          </div>
          {error ? (
            <ErrorMsg onReintentar={cargar}>{error}</ErrorMsg>
          ) : !lista ? (
            <Cargando />
          ) : lista.length === 0 ? (
            <Vacio titulo="Todavía no hay clientes" texto="Registrá al primero con «Registrar cliente»." />
          ) : (
            <ul className="space-y-2">
              {lista.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => setAbierto(m.id)}
                    className="card w-full space-y-2 px-4 py-3 text-left hover:bg-muted"
                  >
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-texto">{m.nombre}</span>
                        <span className="block truncate text-[12px] text-texto-3">
                          {m.celular}
                          {m.ultimaVisita ? ` · última vez ${fmtFecha(m.ultimaVisita)}` : ""}
                        </span>
                      </span>
                      {m.porSuCuenta && (
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-texto-3">
                          Se registró solo
                        </span>
                      )}
                      {m.recompensasDisponibles > 0 && (
                        <span className="shrink-0 rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-bold text-primary-700">
                          {m.recompensasDisponibles} {m.recompensasDisponibles === 1 ? "recompensa" : "recompensas"}
                        </span>
                      )}
                    </div>
                    <Barra horas={m.horas} meta={m.metaHoras} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <SelectorMiembro
        abierto={registrando}
        titulo="Registrar cliente"
        onClose={() => setRegistrando(false)}
        onElegir={(m) => {
          setRegistrando(false);
          setAbierto(m.id);
          cargar();
        }}
      />
      <DetalleMiembro id={abierto} admin={admin} diasCanje={ajustes?.diasCanje ?? null} onClose={() => setAbierto(null)} onCambio={cargar} />
    </div>
  );
}

/** La barra de avance 0 → meta, con "7,5 de 10 h". */
export function Barra({ horas, meta }: { horas: number; meta: number }) {
  const pct = meta > 0 ? Math.min(100, Math.max(0, (horas / meta) * 100)) : 0;
  return (
    <div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={Math.round(pct)}>
        <div className="h-full rounded-full bg-primary-boton" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-[12px] tabular-nums text-texto-3">
        {fmtTiempoClub(horas)} de {fmtTiempoClub(meta)}
      </p>
    </div>
  );
}
