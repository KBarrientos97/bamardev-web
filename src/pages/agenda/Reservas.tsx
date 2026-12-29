import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Buscador, Chips, EncabezadoPagina } from "../../components/filtros";
import { Icon } from "../../components/Icon";
import { Boton, Cargando, ErrorMsg, Select, Vacio } from "../../components/ui";
import { lineaAnticipo } from "../../lib/agenda/anticipoCita";
import { apiAgenda } from "../../lib/agenda/apiAgenda";
import {
  capitalizar,
  diaCorto,
  duracionTexto,
  fechaLarga,
  fechaNegocio,
  horaNegocio,
  minutosEntre,
  sumarDias,
} from "../../lib/agenda/horaAgenda";
import { useReglasAgenda } from "../../lib/agenda/modoAgenda";
import {
  cercania,
  coincide,
  conCitaCambiada,
  cuantas,
  diasDelCalendario,
  mesDe,
  pasaFiltro,
  porDia,
  type FiltroReservas,
} from "../../lib/agenda/reservas";
import type { Cita, ReservasRespuesta } from "../../lib/agenda/tiposAgenda";
import { useConsultaPeriodica } from "../../lib/agenda/useConsultaPeriodica";
import { useConsultaMedia } from "../../lib/agenda/useEsCelular";
import { useSucursalAgenda } from "../../lib/agenda/useSucursalAgenda";
import { fmtMoney } from "../../lib/format";
import { useAuth } from "../../store/AuthContext";
import DetalleCita from "./DetalleCita";
import { BadgeEstado } from "./piezas";

/**
 * Hasta cuándo se traen las próximas (días). «Ver más adelante» pasa al
 * siguiente, y sólo se ofrece si el backend dice que hay alguna después.
 */
const ALCANCES = [60, 180, 366];

/** Todavía no se puede (o no hace falta) pedir: no resuelve nunca. */
const enEspera = () =>
  new Promise<ReservasRespuesta>(() => {
    /* espera a saber la sucursal, o la vista no la usa */
  });

const FILTROS: [FiltroReservas, string][] = [
  ["todas", "Todas"],
  ["aprobar", "Por aprobar"],
  ["pago", "Esperando pago"],
  ["canceladas", "Canceladas"],
];

const NADA: Record<FiltroReservas, string> = {
  todas: "No hay reservas",
  aprobar: "Nada por aprobar",
  pago: "Ninguna espera el pago",
  canceladas: "Ninguna cancelada",
};

/** «Domingo 27 de diciembre», con el año si no es éste. */
function tituloDia(fecha: string, hoy: string): string {
  const anio = fecha.slice(0, 4);
  return capitalizar(fechaLarga(fecha)) + (anio === hoy.slice(0, 4) ? "" : ` de ${anio}`);
}

/**
 * Todas las reservas en una pantalla (pedido del dueño, 26-dic): la agenda va
 * de a un día y para saber qué hay la semana que viene había que ir pasando
 * fecha por fecha. Acá van juntas, por día —«Domingo 27 · 3 reservas»—, y al
 * tocar una se abre el mismo detalle de la agenda.
 *
 * En la computadora, el mes a la izquierda y la lista a la derecha; en el
 * celular, una u otra. Tocar un día del mes deja sólo las de ese día.
 */
export default function Reservas() {
  const { puede } = useAuth();
  const suc = useSucursalAgenda();
  const { simple } = useReglasAgenda(suc.sucursalId, suc.listo);
  const dosColumnas = useConsultaMedia("(min-width: 1024px)");
  const hoy = fechaNegocio();

  const [vista, setVista] = useState<"lista" | "calendario">("lista");
  const [mes, setMes] = useState(() => mesDe(hoy));
  const [dia, setDia] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<FiltroReservas>("todas");
  const [buscado, setBuscado] = useState("");
  const [alcance, setAlcance] = useState(0);
  const [abierta, setAbierta] = useState<Cita | null>(null);
  const refMes = useRef<HTMLDivElement>(null);
  const refLista = useRef<HTMLDivElement>(null);

  const conMes = dosColumnas || vista === "calendario";
  const conProximas = dosColumnas || vista === "lista";
  const dias = useMemo(() => diasDelCalendario(mes), [mes]);

  const proximas = useConsultaPeriodica(
    () =>
      suc.listo && conProximas
        ? apiAgenda.reservas(hoy, sumarDias(hoy, ALCANCES[alcance]), suc.sucursalId)
        : enEspera(),
    [hoy, alcance, suc.listo, suc.sucursalId, conProximas],
    { pausado: abierta !== null, clave: suc.sucursalId },
  );
  const delMes = useConsultaPeriodica(
    () =>
      suc.listo && conMes ? apiAgenda.reservas(dias[0], dias[dias.length - 1], suc.sucursalId) : enEspera(),
    [dias, suc.listo, suc.sucursalId, conMes],
    { pausado: abierta !== null, clave: `${suc.sucursalId}|${mes}` },
  );

  /** ¿La lista sale del mes que se mira? Con un día elegido o en el calendario del celular. */
  const listaDelMes = dia !== null || !conProximas;
  const fuente = listaDelMes ? delMes : proximas;
  const buscadas = (fuente.datos?.citas ?? []).filter((c) => {
    const f = c.inicio ? fechaNegocio(c.inicio) : "";
    if (listaDelMes && (dia ? f !== dia : mesDe(f) !== mes)) return false;
    return coincide(c, buscado);
  });
  const grupos = porDia(buscadas.filter((c) => pasaFiltro(c, filtro)));

  const porFecha = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of delMes.datos?.citas ?? []) {
      if (!c.inicio || !pasaFiltro(c, filtro) || !coincide(c, buscado)) continue;
      const f = fechaNegocio(c.inicio);
      n.set(f, (n.get(f) ?? 0) + 1);
    }
    return n;
  }, [delMes.datos?.citas, filtro, buscado]);

  // Los filtros aparecen sólo cuando hay algo que mirar con ellos.
  const chips = FILTROS.map(
    ([id, texto]) => [id, texto, buscadas.filter((c) => pasaFiltro(c, id)).length] as const,
  ).filter(([id, , n]) => id === "todas" || id === filtro || n > 0);

  const despues = !listaDelMes && !buscado && filtro === "todas" ? (proximas.datos?.despues ?? 0) : 0;
  const puedeAprobar = puede("solicitudes");

  function cambiar(c: Cita) {
    proximas.setDatos((d) => conCitaCambiada(d, c));
    delMes.setDatos((d) => conCitaCambiada(d, c));
  }

  /** En el celular la lista queda debajo del mes: tocar un día tiene que llevar a sus reservas. */
  function mostrar(donde: { current: HTMLElement | null }) {
    if (dosColumnas) return;
    requestAnimationFrame(() => donde.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function elegirDia(f: string) {
    if (f === dia) return setDia(null);
    setDia(f);
    mostrar(refLista);
  }

  function irAMes(m: string) {
    setMes(m);
    setDia(null);
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-3 p-3 sm:space-y-4 sm:p-5">
      <EncabezadoPagina
        titulo="Reservas"
        subtitulo="Todas juntas, por día. Tocá una para ver el detalle."
        accion={
          suc.elegir ? (
            <Select
              value={suc.sucursalId ?? ""}
              onChange={(e) => {
                suc.setSucursalId(Number(e.target.value));
                setDia(null);
              }}
              aria-label="Sucursal"
            >
              {suc.sucursales.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </Select>
          ) : undefined
        }
      />

      {!dosColumnas && (
        <div role="group" aria-label="Cómo verlas" className="flex rounded-xl border border-borde bg-white p-1">
          {(
            [
              ["lista", "Lista", "lista"],
              ["calendario", "Calendario", "calendar"],
            ] as const
          ).map(([v, texto, icono]) => (
            <button
              key={v}
              type="button"
              aria-pressed={vista === v}
              onClick={() => {
                setVista(v);
                setDia(null);
              }}
              className={`flex h-10 flex-1 items-center justify-center gap-2 rounded-lg text-sm font-semibold ${
                vista === v ? "bg-primary-50 text-primary-700" : "text-texto-2"
              }`}
            >
              <Icon name={icono} size={17} />
              {texto}
            </button>
          ))}
        </div>
      )}

      <div className="gap-5 space-y-3 lg:flex lg:items-start lg:space-y-0">
        {conMes && (
          <div ref={refMes} className="scroll-mt-3 lg:sticky lg:top-5 lg:w-[340px] lg:shrink-0">
            <Mes
              mes={mes}
              dias={dias}
              hoy={hoy}
              elegido={dia}
              porFecha={porFecha}
              onMes={irAMes}
              onDia={elegirDia}
            />
            {dosColumnas && <ErrorMsg onReintentar={delMes.recargar}>{delMes.error}</ErrorMsg>}
          </div>
        )}

        <div ref={refLista} className="min-w-0 flex-1 scroll-mt-3 space-y-3">
          <div className="flex">
            <Buscador
              valor={buscado}
              onChange={setBuscado}
              placeholder="Cliente, teléfono o servicio"
              etiqueta="Buscar una reserva"
            />
          </div>
          {chips.length > 1 && (
            <Chips
              valor={filtro}
              opciones={chips.map(([id, texto, n]) => [id, `${texto} · ${n}`] as const)}
              onChange={setFiltro}
            />
          )}

          {dia && (
            <button
              type="button"
              onClick={() => {
                setDia(null);
                mostrar(refMes);
              }}
              className="flex min-h-11 items-center gap-1 text-sm font-semibold text-primary-700"
            >
              <Icon name="chevronLeft" size={16} />
              {dosColumnas ? "Ver todas las próximas" : "Volver al calendario"}
            </button>
          )}

          <ErrorMsg onReintentar={fuente.recargar}>{fuente.error}</ErrorMsg>

          {fuente.cargando && !fuente.datos ? (
            <Cargando texto="Cargando las reservas…" />
          ) : fuente.datos && grupos.length === 0 ? (
            <div className="card">
              <Vacio
                icono="calendar"
                titulo={buscado ? "No encontramos esa reserva" : NADA[filtro]}
                texto={
                  buscado
                    ? "Probá con el nombre, el teléfono o el servicio."
                    : dia
                      ? tituloDia(dia, hoy)
                      : listaDelMes
                        ? "En este mes no hay ninguna."
                        : "Cuando agendes una o reserven por tu página, aparece acá."
                }
              />
            </div>
          ) : (
            grupos.map((g) => (
              <section key={g.fecha} aria-label={tituloDia(g.fecha, hoy)} className="space-y-2">
                <header className="sticky top-0 z-10 flex items-baseline justify-between gap-3 bg-fondo py-2">
                  <h2 className="min-w-0 text-[15px] font-bold text-texto">
                    {tituloDia(g.fecha, hoy)}
                    {cercania(g.fecha, hoy) && (
                      <span className="ml-2 text-[13px] font-semibold text-primary-700">{cercania(g.fecha, hoy)}</span>
                    )}
                  </h2>
                  <span className="shrink-0 text-[13px] font-semibold text-texto-2">
                    {filtro === "canceladas" ? g.citas.length : cuantas(g.citas.length)}
                  </span>
                </header>
                <ul className="card divide-y divide-borde-soft overflow-hidden">
                  {g.citas.map((c) => (
                    <FilaReserva
                      key={c.id}
                      cita={c}
                      onAbrir={() => setAbierta(c)}
                      aprobar={puedeAprobar && c.estado === "SOLICITADA"}
                    />
                  ))}
                </ul>
              </section>
            ))
          )}

          {despues > 0 &&
            (alcance < ALCANCES.length - 1 ? (
              <Boton variante="ghost" className="min-h-11 w-full" onClick={() => setAlcance((n) => n + 1)}>
                Ver más adelante ({cuantas(despues)})
              </Boton>
            ) : (
              <p className="text-center text-[13px] text-texto-3">
                {cuantas(despues)} para después de un año: buscalas en el calendario.
              </p>
            ))}
        </div>
      </div>

      {abierta && (
        <DetalleCita
          cita={abierta}
          sucursal={suc.nombre}
          simple={simple}
          onClose={() => setAbierta(null)}
          onCambio={cambiar}
        />
      )}
    </div>
  );
}

/** El mes con cuántas reservas tiene cada día. */
function Mes({
  mes,
  dias,
  hoy,
  elegido,
  porFecha,
  onMes,
  onDia,
}: {
  mes: string;
  dias: string[];
  hoy: string;
  elegido: string | null;
  porFecha: Map<string, number>;
  onMes: (mes: string) => void;
  onDia: (fecha: string) => void;
}) {
  const nombre = capitalizar(fechaLarga(mes).split(" de ")[1]);
  const flecha = (dir: -1 | 1) => (
    <button
      type="button"
      aria-label={dir < 0 ? "Mes anterior" : "Mes siguiente"}
      onClick={() => onMes(mesDe(mes, dir))}
      className="flex h-11 w-11 items-center justify-center rounded-xl text-texto-2 hover:bg-muted"
    >
      <Icon name={dir < 0 ? "chevronLeft" : "chevronRight"} size={20} />
    </button>
  );
  return (
    <section aria-label={`Reservas de ${nombre}`} className="card p-2.5">
      <div className="flex items-center justify-between">
        {flecha(-1)}
        <div className="text-center">
          <p className="text-[15px] font-bold text-texto">
            {nombre} {mes.slice(0, 4)}
          </p>
          {mes !== mesDe(hoy) && (
            <button type="button" onClick={() => onMes(mesDe(hoy))} className="text-[13px] font-semibold text-primary-700">
              Volver a este mes
            </button>
          )}
        </div>
        {flecha(1)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {dias.slice(0, 7).map((f) => (
          <span key={f} aria-hidden="true" className="py-1 text-center text-[11px] font-semibold text-texto-3">
            {diaCorto(f)}
          </span>
        ))}
        {dias.map((f) => {
          const n = porFecha.get(f) ?? 0;
          const activo = f === elegido;
          const deOtroMes = mesDe(f) !== mes;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={activo}
              aria-label={`${capitalizar(fechaLarga(f))}, ${n ? cuantas(n) : "sin reservas"}`}
              onClick={() => onDia(f)}
              className={`flex h-[46px] min-w-0 flex-col items-center justify-start rounded-xl border pt-1 text-sm lg:h-[52px] lg:gap-0.5 lg:pt-1.5 ${
                activo
                  ? "border-primary-boton bg-primary-boton text-white"
                  : `${f === hoy ? "border-primary" : "border-transparent"} ${
                      n > 0 ? "bg-primary-50 text-primary-700" : "text-texto-2 hover:bg-muted"
                    } ${deOtroMes ? "opacity-45" : ""}`
              }`}
            >
              <span className={n > 0 || f === hoy ? "font-bold" : ""}>{Number(f.slice(8))}</span>
              {n > 0 && (
                <span
                  className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold leading-[18px] ${
                    activo ? "bg-white text-primary-700" : "bg-primary-boton text-white"
                  }`}
                >
                  {n}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function FilaReserva({ cita, onAbrir, aprobar }: { cita: Cita; onAbrir: () => void; aprobar: boolean }) {
  const servicios = [...new Set(cita.lineas.map((l) => l.servicio))].join(" + ");
  const quienes = [...new Set(cita.lineas.map((l) => l.recurso))].join(", ");
  const anticipo = lineaAnticipo(cita.anticipo);
  return (
    <li>
      <button
        type="button"
        onClick={onAbrir}
        aria-label={`Ver la reserva de ${cita.cliente.nombre}, ${horaNegocio(cita.inicio)}`}
        className="flex w-full items-start gap-3 px-3.5 py-3 text-left hover:bg-muted"
      >
        <span className="flex w-[52px] shrink-0 flex-col items-center">
          <strong className="text-base text-texto">{horaNegocio(cita.inicio)}</strong>
          {cita.inicio && cita.fin && (
            <span className="text-[12px] text-texto-3">{duracionTexto(minutosEntre(cita.inicio, cita.fin))}</span>
          )}
        </span>
        <span className="min-w-0 flex-1 space-y-0.5">
          <span className="block break-words text-[15px] font-bold text-texto">{cita.cliente.nombre}</span>
          <span className="block text-[13px] text-texto-2">{servicios || "Sin servicios"}</span>
          <span className="block text-[13px] text-texto-3">
            {[quienes && `Con ${quienes}`, cita.origen === "ONLINE" ? "reservó online" : ""].filter(Boolean).join(" · ")}
          </span>
          {cita.nota && <span className="line-clamp-2 text-[13px] text-texto-2">“{cita.nota}”</span>}
          {cita.cliente.alergias && (
            <span className="block text-[13px] font-semibold text-danger-text">Alergia: {cita.cliente.alergias}</span>
          )}
          {anticipo && (
            <span className={`block text-[13px] ${anticipo.pendiente ? "font-semibold text-warning-text" : "text-texto-3"}`}>
              {anticipo.texto}
            </span>
          )}
          <span className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <BadgeEstado estado={cita.estado} />
            {cita.total > 0 && <span className="text-sm font-semibold text-texto">{fmtMoney(cita.total)}</span>}
          </span>
        </span>
        <Icon name="chevronRight" size={18} className="mt-1 shrink-0 text-texto-4" />
      </button>
      {aprobar && (
        <Link
          to="/solicitudes"
          className="mx-3.5 mb-3 flex min-h-11 items-center justify-center rounded-xl bg-primary-boton px-4 text-sm font-semibold text-white hover:bg-primary-boton-hover"
        >
          Aprobar o rechazar
        </Link>
      )}
    </li>
  );
}
