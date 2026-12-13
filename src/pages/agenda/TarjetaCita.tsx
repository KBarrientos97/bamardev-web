import { etiquetaAccion, type Rapida } from "../../lib/agenda/estadosCita";
import { duracionTexto, horaNegocio, minutosEntre } from "../../lib/agenda/horaAgenda";
import type { AccionCita, Cita } from "../../lib/agenda/tiposAgenda";
import { fmtMoney } from "../../lib/format";
import { textoCabinaYPose } from "../../lib/agenda/spa";
import { BadgeEstado } from "./piezas";

/**
 * Una cita en una lista (Hoy.dc y MiAgenda.dc del lienzo): la hora grande a la
 * izquierda, el cliente y lo que se hace, el estado, y hasta dos botones
 * rápidos. Tocar la tarjeta abre el detalle; tocar un botón NO (por eso los
 * botones cortan la propagación).
 */
export default function TarjetaCita({
  cita,
  rapidas,
  onAbrir,
  onAccion,
  onCobrar,
  ocupado = false,
  mostrarRecurso = true,
  destacada = false,
  simple = false,
  delProfesional = false,
  sucursal = null,
}: {
  cita: Cita;
  rapidas: Rapida[];
  onAbrir: () => void;
  onAccion: (accion: AccionCita) => void;
  /** Abre el POS con la cita. Sin esto (quien mira no tiene caja) el botón se ve apagado. */
  onCobrar?: () => void;
  ocupado?: boolean;
  mostrarRecurso?: boolean;
  destacada?: boolean;
  /** Modo simple: "Cobrar Bs 30" con el monto, que es lo que se le dice al cliente. */
  simple?: boolean;
  /** La mira quien atiende: «Empezar» y «Terminé». */
  delProfesional?: boolean;
  /**
   * El local de la cita, sólo cuando la lista mezcla citas de 2+ locales (Mi
   * agenda de quien atiende en varios): con uno solo no se repite en cada tarjeta.
   */
  sucursal?: string | null;
}) {
  const servicios = [...new Set(cita.lineas.map((l) => l.servicio))].join(" + ");
  const recursos = [...new Set(cita.lineas.map((l) => l.recurso))].join(", ");
  const detalle = [servicios, mostrarRecurso ? recursos : "", cita.origen === "ONLINE" ? "online" : "", sucursal ?? ""]
    .filter(Boolean)
    .join(" · ");
  const duracion = cita.inicio && cita.fin ? duracionTexto(minutosEntre(cita.inicio, cita.fin)) : "";
  // Spa: a qué cabina ir y cuándo queda libre por la pose (QA S2-14).
  const cabinaYPose = textoCabinaYPose(cita.lineas);
  // Lo que recepción tiene que ver antes de que la clienta se siente.
  const avisos: [string, string][] = [];
  if (cita.noShowSugerido) avisos.push(["No llegó", "font-semibold text-warning-text"]);
  if (cita.cliente.alergias) avisos.push([`Alergia: ${cita.cliente.alergias}`, "font-semibold text-danger-text"]);
  if (cita.cliente.noShows > 0)
    avisos.push([
      `${cita.cliente.noShows} ${cita.cliente.noShows === 1 ? "inasistencia" : "inasistencias"}`,
      "text-danger-text",
    ]);
  if (cita.cliente.nuevo) avisos.push(["Primera vez", "text-texto-3"]);

  // Un "Cobrar" de costado sin caja no suma: sería un botón apagado más en
  // cada tarjeta. Como principal sí se ve ("Cobrar en caja"): dice quién sigue.
  const botones = rapidas.filter((r) => r.accion !== "COBRAR" || r.principal || onCobrar);

  return (
    <article
      className={`card flex flex-col gap-2.5 p-3.5 ${
        cita.noShowSugerido ? "border-warning" : destacada ? "border-primary" : ""
      }`}
    >
      <button
        type="button"
        onClick={onAbrir}
        aria-label={`Ver la cita de ${cita.cliente.nombre}`}
        className="flex items-start gap-3 text-left"
      >
        <div className="flex min-w-[52px] flex-col items-center">
          <strong className="text-base text-texto">{horaNegocio(cita.inicio)}</strong>
          <span className="text-[11px] text-texto-3">{duracion}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold text-texto">{cita.cliente.nombre}</p>
          <p className="text-[13px] text-texto-2">{detalle}</p>
          {cabinaYPose && <p className="text-[12px] font-semibold text-primary-700">{cabinaYPose}</p>}
          {avisos.length > 0 && (
            <p className="mt-0.5 flex flex-wrap gap-x-2 text-[12px]">
              {avisos.map(([texto, clase]) => (
                <span key={texto} className={clase}>
                  {texto}
                </span>
              ))}
            </p>
          )}
        </div>
        <BadgeEstado estado={cita.estado} />
      </button>

      {botones.length > 0 && (
        <div className="flex gap-2">
          {botones.map((r) =>
            r.accion === "COBRAR" ? (
              // Cobrar no es una transición: abre el POS con el carrito de la
              // cita, y la venta la completa (§10).
              <button
                key="cobrar"
                type="button"
                disabled={!onCobrar}
                onClick={onCobrar}
                title={onCobrar ? "Abrir el punto de venta con esta cita" : "La cobra quien tiene la caja abierta"}
                className={`h-11 flex-1 rounded-xl text-sm font-bold hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-70 ${
                  !r.principal
                    ? "border border-borde bg-white text-texto-2"
                    : simple
                      ? "bg-primary-boton text-white"
                      : "bg-warning-bg text-warning-text"
                }`}
              >
                {!onCobrar ? "Cobrar en caja" : simple && cita.total > 0 ? `Cobrar ${fmtMoney(cita.total)}` : "Cobrar"}
              </button>
            ) : (
              <button
                key={r.accion}
                type="button"
                disabled={ocupado}
                onClick={() => onAccion(r.accion as AccionCita)}
                className={`h-11 flex-1 rounded-xl text-sm font-bold transition-colors disabled:opacity-50 ${
                  r.principal
                    ? r.accion === "NO_ASISTIO"
                      ? "bg-danger text-white"
                      : "bg-primary-boton text-white hover:bg-primary-boton-hover"
                    : "border border-borde bg-white text-texto-2 hover:bg-muted"
                }`}
              >
                {etiquetaAccion(r.accion as AccionCita, delProfesional)}
              </button>
            ),
          )}
        </div>
      )}
    </article>
  );
}
