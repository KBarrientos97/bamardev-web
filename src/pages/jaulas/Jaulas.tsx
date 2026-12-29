import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { EncabezadoPagina } from "../../components/filtros";
import { Icon } from "../../components/Icon";
import { AvisoOk, Boton, Cargando, Confirmar, ErrorMsg, Vacio, useAviso } from "../../components/ui";
import { useConsultaPeriodica } from "../../lib/agenda/useConsultaPeriodica";
import { useSucursalAgenda } from "../../lib/agenda/useSucursalAgenda";
import {
  apiJaulas,
  type CitaDeHoy,
  type Estadia,
  type EstadoAbierto,
  type JaulaDelTablero,
} from "../../lib/jaulas/apiJaulas";
import {
  claseBordeEstado,
  ESTADOS,
  horaDe,
  queHacerCon,
  textoEstado,
  textoHace,
  textoTamanoJaula,
  textoTamanoMascota,
} from "../../lib/jaulas/jaulas";
import { creaClientes, tienePermiso } from "../../lib/permisos";
import { useAuth } from "../../store/AuthContext";
import IngresarMascota, { type InicioIngreso } from "./IngresarMascota";
import MoverMascota from "./MoverMascota";
import { ChipEstado, IconoMascota, PestanasJaulas, SelectorSucursal } from "./piezas";

/** Cada cuánto se vuelve a pedir el tablero con la pantalla abierta (como el del billar). */
export const REFRESCO_JAULAS_MS = 20_000;

/**
 * Las jaulas de espera (rubro Mascotas, 26-dic-2026): de un vistazo, qué
 * jaula está libre, quién espera, quién está en el baño y quién ya se puede
 * retirar, y al costado lo que llega hoy con cita para meterlo en una jaula
 * con un toque.
 *
 * Es por sucursal, como la agenda: quien está atado a una ve la suya; el de
 * toda la organización arranca en la principal y puede cambiar.
 */
export default function Jaulas() {
  const suc = useSucursalAgenda();
  // Sin saber todavía qué sucursal mira no se pide nada: con la lista en
  // camino se pediría la principal y, al llegar, otra vez la misma.
  if (!suc.listo) return <Cargando />;
  return (
    <TableroJaulas
      sucursalId={suc.sucursalId}
      selector={
        suc.elegir ? (
          <SelectorSucursal sucursales={suc.sucursales} valor={suc.sucursalId} onCambiar={suc.setSucursalId} />
        ) : null
      }
    />
  );
}

type Abierto =
  | { tipo: "ingresar"; inicio?: InicioIngreso }
  | { tipo: "mover"; estadia: Estadia }
  | { tipo: "retirar"; estadia: Estadia };

export function TableroJaulas({ sucursalId, selector }: { sucursalId: number | null; selector?: ReactNode }) {
  const { usuario, negocio, puede } = useAuth();
  const gestiona = tienePermiso(usuario, "jaulas.gestionar");
  const configura = puede("jaulas_config");
  const creaDuenos = creaClientes(usuario) && !!negocio?.features?.includes("clientes");

  const [abierto, setAbierto] = useState<Abierto | null>(null);
  const [error, setError] = useState("");
  const [aviso, mostrarAviso] = useAviso();
  const [ocupado, setOcupado] = useState<number | null>(null);

  // Con una hoja abierta el refresco se frena: no se mueve el piso mientras
  // alguien elige la jaula.
  const tablero = useConsultaPeriodica(() => apiJaulas.tablero(sucursalId), [sucursalId], {
    cadaMs: REFRESCO_JAULAS_MS,
    pausado: abierto != null,
    clave: sucursalId,
  });
  const datos = tablero.datos;
  const jaulas = useMemo(() => datos?.jaulas ?? [], [datos]);

  const resumen = useMemo(() => {
    const ocupadas = jaulas.filter((j) => j.estadia);
    return {
      libres: jaulas.length - ocupadas.length,
      ocupadas: ocupadas.length,
      listas: ocupadas.filter((j) => j.estadia?.estado === "LISTO").length,
    };
  }, [jaulas]);

  const listo = (texto: string) => {
    setAbierto(null);
    setError("");
    mostrarAviso(texto);
    tablero.refrescar();
  };

  const cambiarEstado = async (estadia: Estadia, estado: EstadoAbierto) => {
    if (estadia.estado === estado) return;
    setError("");
    setOcupado(estadia.id);
    try {
      await apiJaulas.cambiarEstadia(estadia.id, { estado });
    } catch (e) {
      const que = queHacerCon(e, "No se pudo cambiar el estado");
      // Ya la retiraron desde otra PC: no es un error para quien mira.
      if (que.tipo !== "RETIRADA") setError(que.mensaje);
    } finally {
      setOcupado(null);
      tablero.refrescar();
    }
  };

  const retirar = async (estadia: Estadia) => {
    setError("");
    setOcupado(estadia.id);
    try {
      await apiJaulas.retirar(estadia.id);
      listo(`${estadia.mascota.nombre} se retiró. La jaula quedó libre.`);
    } catch (e) {
      const que = queHacerCon(e, "No se pudo retirar");
      // Dos toques, u otra PC que la retiró antes: ya está hecho.
      setAbierto(null);
      if (que.tipo === "RETIRADA") tablero.refrescar();
      else setError(que.mensaje);
    } finally {
      setOcupado(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      <EncabezadoPagina
        titulo="Jaulas de espera"
        subtitulo={datos ? `${datos.sucursal.nombre} · se actualiza solo` : "Quién espera, quién está en el baño y quién ya se puede retirar."}
        accion={
          gestiona ? (
            <Boton icono="plus" onClick={() => setAbierto({ tipo: "ingresar" })} disabled={!datos || jaulas.length === 0}>
              Ingresar mascota
            </Boton>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <PestanasJaulas />
        <div className="flex flex-wrap items-center gap-2">
          {selector}
          {configura && (
            <Link
              to="/configuracion/jaulas"
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold text-primary-700 hover:bg-primary-50"
            >
              <Icon name="settings" size={15} />
              Configurar jaulas
            </Link>
          )}
        </div>
      </div>

      <AvisoOk>{aviso}</AvisoOk>
      <ErrorMsg>{error}</ErrorMsg>
      <ErrorMsg onReintentar={tablero.recargar}>{tablero.error}</ErrorMsg>

      {!datos ? (
        tablero.cargando && <Cargando />
      ) : jaulas.length === 0 ? (
        <div className="card">
          <Vacio
            icono="jaula"
            titulo="Todavía no hay jaulas"
            texto={
              configura
                ? "Cargá las jaulas de esta sucursal, con su tamaño, para empezar a usarlas."
                : "Pedile al dueño o al encargado que cargue las jaulas de esta sucursal."
            }
            accion={
              configura ? (
                <Link to="/configuracion/jaulas" className="text-sm font-semibold text-primary-700 hover:underline">
                  Cargar jaulas
                </Link>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5">
          <section aria-label="Jaulas" className="space-y-3">
            <p className="text-[13px] text-texto-3">
              {resumen.ocupadas} ocupada{resumen.ocupadas === 1 ? "" : "s"} · {resumen.libres} libre
              {resumen.libres === 1 ? "" : "s"}
              {resumen.listas > 0 && (
                <strong className="text-primary-700">
                  {" "}
                  · {resumen.listas} lista{resumen.listas === 1 ? "" : "s"} para retirar
                </strong>
              )}
            </p>
            {/* Las que entren de 17rem, y no tres fijas: con el menú abierto en
                una portátil quedaban de 230 px, con el dueño cortado y «Lista
                para retirar» en tres renglones. */}
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-3">
              {jaulas.map((j) => (
                <TarjetaJaula
                  key={j.id}
                  jaula={j}
                  gestiona={gestiona}
                  ocupado={ocupado != null && ocupado === j.estadia?.id}
                  onEstado={(estado) => j.estadia && void cambiarEstado(j.estadia, estado)}
                  onMover={() => j.estadia && setAbierto({ tipo: "mover", estadia: j.estadia })}
                  onRetirar={() => j.estadia && setAbierto({ tipo: "retirar", estadia: j.estadia })}
                />
              ))}
            </ul>
          </section>
          <LleganHoy
            citas={datos.citasHoy}
            gestiona={gestiona}
            onMeter={(inicio) => setAbierto({ tipo: "ingresar", inicio })}
          />
        </div>
      )}

      {abierto?.tipo === "ingresar" && (
        <IngresarMascota
          jaulas={jaulas}
          inicio={abierto.inicio}
          creaDuenos={creaDuenos}
          onClose={() => setAbierto(null)}
          onListo={listo}
        />
      )}
      {abierto?.tipo === "mover" && (
        <MoverMascota
          estadia={abierto.estadia}
          jaulas={jaulas}
          onClose={() => setAbierto(null)}
          onListo={listo}
          onYaRetirada={() => {
            setAbierto(null);
            tablero.refrescar();
          }}
        />
      )}
      <Confirmar
        abierto={abierto?.tipo === "retirar"}
        titulo={abierto?.tipo === "retirar" ? `¿Retirar a ${abierto.estadia.mascota.nombre}?` : "Retirar"}
        texto="Se la llevan y la jaula queda libre. Queda anotada en el historial del día."
        etiquetaOk="Retirar"
        procesando={abierto?.tipo === "retirar" && ocupado === abierto.estadia.id}
        onCancel={() => setAbierto(null)}
        onOk={() => abierto?.tipo === "retirar" && void retirar(abierto.estadia)}
      />
    </div>
  );
}

function TarjetaJaula({
  jaula,
  gestiona,
  ocupado,
  onEstado,
  onMover,
  onRetirar,
}: {
  jaula: JaulaDelTablero;
  gestiona: boolean;
  ocupado: boolean;
  onEstado: (e: EstadoAbierto) => void;
  onMover: () => void;
  onRetirar: () => void;
}) {
  const e = jaula.estadia;
  const cabecera = (
    <div className="flex items-baseline justify-between gap-2">
      <h3 className="truncate text-[14px] font-bold text-texto">{jaula.nombre}</h3>
      <span className="shrink-0 text-[12px] text-texto-3">{textoTamanoJaula(jaula.tamano)}</span>
    </div>
  );

  if (!e) {
    return (
      <li
        data-jaula={jaula.id}
        className="flex min-h-[7.5rem] flex-col justify-between rounded-2xl border-2 border-dashed border-borde bg-white/60 p-3.5"
      >
        {cabecera}
        <p className="text-[13px] font-semibold text-texto-4">Libre</p>
      </li>
    );
  }

  return (
    <li data-jaula={jaula.id} className={`flex flex-col gap-2.5 rounded-2xl border-2 bg-white p-3.5 ${claseBordeEstado(e.estado)}`}>
      {cabecera}
      <div className="flex items-center gap-3">
        <IconoMascota especie={e.mascota.especie} />
        <div className="min-w-0">
          <p className="break-words text-[16px] font-bold leading-tight text-texto">{e.mascota.nombre}</p>
          <p className="mt-0.5 break-words text-[12px] text-texto-3">
            {[e.mascota.raza, textoTamanoMascota(e.mascota.tamano), e.cliente.nombre].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ChipEstado estado={e.estado} />
        <span className="text-[12px] text-texto-3">{textoHace(e.minutos)}</span>
      </div>
      {(e.mascota.notas || e.notas) && (
        <div className="space-y-1 text-[12px]">
          {/* La de la mascota es de siempre («muerde»): va primero y en ámbar. */}
          {e.mascota.notas && (
            <p className="flex items-start gap-1.5 rounded-lg bg-warning-bg px-2 py-1 text-warning-text">
              <Icon name="alert" size={14} className="mt-px shrink-0" />
              <span>{e.mascota.notas}</span>
            </p>
          )}
          {e.notas && <p className="px-0.5 text-texto-2">Hoy: {e.notas}</p>}
        </div>
      )}
      {gestiona && (
        <div className="mt-auto space-y-2 border-t border-borde-soft pt-2.5">
          <div role="group" aria-label={`Estado de ${e.mascota.nombre}`} className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
            {ESTADOS.map((est) => (
              <button
                key={est}
                type="button"
                aria-pressed={e.estado === est}
                disabled={ocupado}
                onClick={() => onEstado(est)}
                className={`rounded-lg px-1.5 py-1.5 text-[12px] font-semibold leading-tight transition-colors disabled:opacity-60 ${
                  e.estado === est ? "bg-white text-texto shadow-sm" : "text-texto-3 hover:text-texto"
                }`}
              >
                {textoEstado(est)}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <Boton variante="ghost" className="flex-1 !px-3 !py-2" onClick={onMover} disabled={ocupado}>
              Mover
            </Boton>
            <Boton variante="soft" className="flex-1 !px-3 !py-2" onClick={onRetirar} disabled={ocupado}>
              Retirar
            </Boton>
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * Lo que llega hoy con cita, con sus mascotas: la que ya está en una jaula lo
 * dice, la que ya se fue también, y las demás tienen «Meter en jaula» con la
 * jaula que sugiere el servidor ya marcada (se puede cambiar).
 */
function LleganHoy({
  citas,
  gestiona,
  onMeter,
}: {
  citas: CitaDeHoy[];
  gestiona: boolean;
  onMeter: (inicio: InicioIngreso) => void;
}) {
  const ordenadas = [...citas].sort((a, b) => a.inicio - b.inicio);
  return (
    <section aria-labelledby="llegan-hoy" className="card mt-5 p-4 lg:sticky lg:top-4 lg:mt-0">
      <h2 id="llegan-hoy" className="text-[15px] font-bold text-texto">
        Llegan hoy
      </h2>
      {ordenadas.length === 0 ? (
        <p className="mt-2 text-[13px] text-texto-3">No hay más citas para hoy en esta sucursal.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {ordenadas.map((c) => (
            <li key={c.id} className="rounded-xl border border-borde p-3">
              <p className="text-[13px] text-texto-2">
                <strong className="text-texto">{horaDe(c.inicio)}</strong> · {c.cliente.nombre}
              </p>
              {c.mascotas.length === 0 ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] text-texto-3">Sin mascotas cargadas</span>
                  {gestiona && (
                    <button
                      type="button"
                      onClick={() => onMeter({ paso: "mascota", dueno: c.cliente, citaId: c.id })}
                      className="rounded-lg px-2 py-1 text-[13px] font-semibold text-primary-700 hover:bg-primary-50"
                    >
                      + Agregar mascota
                    </button>
                  )}
                </div>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {c.mascotas.map((m) => (
                    <li key={m.id} className="flex items-center gap-2">
                      <IconoMascota especie={m.especie} chico />
                      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-texto">{m.nombre}</span>
                      {m.enJaula ? (
                        <span className="shrink-0 text-[12px] font-semibold text-primary-700">En {m.enJaula}</span>
                      ) : m.yaPaso ? (
                        <span className="shrink-0 text-[12px] text-texto-3">Ya se retiró</span>
                      ) : gestiona ? (
                        <button
                          type="button"
                          onClick={() =>
                            onMeter({
                              paso: "jaula",
                              mascota: { id: m.id, nombre: m.nombre, especie: m.especie, tamano: m.tamano, dueno: c.cliente.nombre },
                              citaId: c.id,
                              sugerida: m.sugerida,
                            })
                          }
                          className="shrink-0 rounded-lg bg-primary-50 px-2 py-1 text-[12px] font-semibold text-primary-700 hover:bg-primary-100"
                        >
                          Meter en jaula
                        </button>
                      ) : (
                        <span className="shrink-0 text-[12px] text-texto-3">Sin jaula</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
