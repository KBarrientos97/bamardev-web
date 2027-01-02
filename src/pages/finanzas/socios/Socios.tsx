import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { EncabezadoPagina } from "../../../components/filtros";
import { AvisoOk, Boton, Campo, Cargando, Confirmar, ErrorMsg, Select, useAviso, Vacio } from "../../../components/ui";
import { cierreMesDe, primerDiaDelMes, ultimoDiaDelMes } from "../../../lib/cierreMes";
import { esCero, esPositivo } from "../../../lib/dinero";
import { fmtMoney } from "../../../lib/format";
import { useApi } from "../../../lib/useApi";
import { useAuth } from "../../../store/AuthContext";
import { CLAVE_PERIODO } from "../../reportes/usePeriodo";
import { apiSocios, type MesSocios } from "./apiSocios";
import { ConfigSocios } from "./ConfigSocios";
import { repartir, type FilaSocio } from "./reparto";
import { RetirosSocio, type PrecargaRetiro } from "./RetirosSocio";
import { cambioDesdeElCierre, estadoSuma, etiquetaMes, hoyIso, mesesParaElegir, mesPorDefecto, mesTerminado, opcionDeMes, sumaActivos, tonoDelSaldo } from "./socios.datos";
import { useGananciaDelMes } from "./useGananciaDelMes";

/** Lo que se dibuja del reparto, venga de un mes cerrado (la foto) o del cálculo de hoy. */
interface VistaReparto {
  utilidadNeta: number;
  perdidaAnterior: number;
  reservaPct: number;
  reservaBs: number;
  aRepartir: number;
  /** Lo que queda de pérdida para los meses que vienen (0 si no se arrastra). */
  perdidaQueSigue: number;
  filas: FilaSocio[];
}

/**
 * Finanzas › «Reparto entre socios» (CONTRATO-billar-club-12dic §E): cuánto le
 * toca a cada dueño de la ganancia de un mes. Sólo el dueño.
 *
 * La ganancia es LA del Estado de resultado (`useGananciaDelMes`, la misma
 * carga y la misma cuenta del reporte): acá no hay un segundo cálculo. Lo único
 * que se calcula es el reparto (`reparto.ts`, espejo del backend).
 *
 * Primero se pagan las cuentas: alquiler, sueldos y todo gasto ya están antes
 * de la ganancia neta. Si el mes da pérdida no se reparte nada y la pérdida se
 * descuenta de los meses siguientes. Un mes se cierra una vez terminado y
 * guarda la foto de lo que el dueño vio; sólo el último cerrado se reabre.
 */
export default function Socios() {
  const { puede, negocio } = useAuth();
  const hoy = hoyIso();
  const cierreMes = cierreMesDe(negocio);
  const [mes, setMes] = useState(() => mesPorDefecto(hoy, cierreMes));
  const [configurando, setConfigurando] = useState(false);
  const [confirmando, setConfirmando] = useState<"cerrar" | "reabrir" | null>(null);
  const [procesando, setProcesando] = useState(false);
  const [errorAccion, setErrorAccion] = useState("");
  const [precarga, setPrecarga] = useState<PrecargaRetiro | null>(null);
  const [aviso, setAviso] = useAviso();

  const config = useApi(() => apiSocios.leer(), []);
  const datosMes = useApi(() => apiSocios.mes(mes), [mes], { clave: mes });
  const ganancia = useGananciaDelMes(mes);
  const conRetiros = config.datos?.ajustes.registrarRetiros ?? false;
  const retiros = useApi(() => (conRetiros ? apiSocios.retiros(mes) : Promise.resolve([])), [mes, conRetiros], { clave: mes });

  const terminado = mesTerminado(mes, hoy, cierreMes);

  if (config.error && !config.datos) {
    return (
      <Pagina onConfigurar={null}>
        <ErrorMsg onReintentar={config.recargar}>{config.error}</ErrorMsg>
      </Pagina>
    );
  }
  if (!config.datos) {
    return (
      <Pagina onConfigurar={null}>
        <Cargando />
      </Pagina>
    );
  }

  const { ajustes, socios } = config.datos;
  const activos = socios.filter((s) => s.activo);

  // Sin socios cargados no hay nada que repartir: se empieza por cargarlos.
  if (activos.length === 0) {
    return (
      <Pagina onConfigurar={() => setConfigurando(true)}>
        <div className="rounded-2xl border border-borde bg-white">
          <Vacio
            icono="percent"
            titulo="Todavía no cargaste a tus socios"
            texto="Poné quiénes son y qué porcentaje de la ganancia le toca a cada uno."
            accion={
              <Boton className="min-h-11" onClick={() => setConfigurando(true)}>
                Cargar socios
              </Boton>
            }
          />
        </div>
        {configurando && <ConfigSocios config={config.datos} onClose={() => setConfigurando(false)} onGuardado={() => alGuardarConfig()} />}
      </Pagina>
    );
  }

  function alGuardarConfig() {
    setConfigurando(false);
    setAviso("Guardado.");
    config.recargar();
    datosMes.recargar();
    retiros.recargar();
  }

  const suma = sumaActivos(activos);
  const estadoDeSuma = estadoSuma(suma, true);
  const cierre = datosMes.datos?.cerrado ?? null;

  // La vista: la foto si el mes está cerrado; si no, el reparto de hoy con la
  // ganancia del Estado de resultado. Si la ganancia no llegó no se muestra
  // NADA de la cuenta: un reparto sobre un número incompleto miente peor que
  // uno que no carga.
  let vista: VistaReparto | null = null;
  if (cierre) {
    vista = { utilidadNeta: cierre.utilidadNeta, perdidaAnterior: cierre.perdidaAnterior, reservaPct: cierre.reservaPct, reservaBs: cierre.reservaBs, aRepartir: cierre.aRepartir, perdidaQueSigue: cierre.perdidaQueSigue, filas: cierre.detalle };
  } else if (datosMes.datos && ganancia.datos && estadoDeSuma.ok) {
    vista = calcular(datosMes.datos, ganancia.datos.utilidadNeta, ajustes, activos);
  }

  async function ejecutar() {
    if (!confirmando || procesando) return;
    const que = confirmando;
    const utilidad = ganancia.datos?.utilidadNeta;
    setProcesando(true);
    setErrorAccion("");
    try {
      if (que === "cerrar") {
        if (utilidad == null) throw new Error("Todavía no se cargó la ganancia del mes.");
        await apiSocios.cerrar(mes, utilidad);
        setAviso(`Cerraste ${etiquetaMes(mes)}.`);
      } else {
        await apiSocios.reabrir(mes);
        setAviso(`Reabriste ${etiquetaMes(mes)}.`);
      }
      setConfirmando(null);
      datosMes.recargar();
      retiros.recargar();
    } catch (e) {
      setErrorAccion(e instanceof Error ? e.message : "No se pudo completar.");
      setConfirmando(null);
      // Otro dispositivo pudo cerrarlo o reabrirlo: se vuelve a leer lo que hay.
      datosMes.recargar();
    } finally {
      setProcesando(false);
    }
  }

  function verEstadoDeResultado() {
    // El reporte recuerda su período en la pestaña: se lo dejamos en este mes
    // para que el link muestre el número que se está repartiendo.
    try {
      sessionStorage.setItem(CLAVE_PERIODO, JSON.stringify({ preset: "rango", desde: primerDiaDelMes(mes, cierreMes), hasta: ultimoDiaDelMes(mes, cierreMes) }));
    } catch {
      // Sin almacenamiento: el reporte abre en su mes de siempre.
    }
  }

  const datosDelMes = datosMes.datos;
  const puedeCerrar = terminado && !cierre && vista != null && ganancia.datos != null;
  const enPerdida = vista != null && !esPositivo(vista.utilidadNeta) && !esCero(vista.utilidadNeta);

  return (
    <Pagina onConfigurar={() => setConfigurando(true)}>
      <AvisoOk>{aviso}</AvisoOk>
      {errorAccion && <ErrorMsg>{errorAccion}</ErrorMsg>}

      <div className="max-w-xs">
        <Campo label="Mes">
          <Select value={mes} onChange={(e) => setMes(e.target.value)}>
            {mesesParaElegir(hoy, 12, cierreMes).map((m) => (
              <option key={m} value={m}>
                {opcionDeMes(m, cierreMes)}
              </option>
            ))}
          </Select>
        </Campo>
      </div>

      {!estadoDeSuma.ok && (
        <Aviso tono="ambar">
          Los porcentajes de los socios no suman 100 % ({estadoDeSuma.texto}). Arreglalo en «Socios y reparto» para ver el reparto.
        </Aviso>
      )}
      {!terminado && <Aviso tono="gris">Este mes todavía no terminó: es una vista previa con lo que va. Se cierra cuando termine.</Aviso>}
      {datosDelMes && datosDelMes.mesesSinCerrar.length > 0 && !cierre && (
        <Aviso tono="ambar">
          Hay meses sin cerrar antes de éste: {datosDelMes.mesesSinCerrar.map(etiquetaMes).join(", ")}. Su ganancia todavía no se repartió; lo que los socios retiraron en ellos se descuenta acá.
        </Aviso>
      )}
      {cierre && ganancia.datos && cambioDesdeElCierre(cierre.utilidadNeta, ganancia.datos.utilidadNeta) && (
        <Aviso tono="ambar">
          Desde que se cerró, la ganancia de ese mes cambió: era {fmtMoney(cierre.utilidadNeta)}, hoy da {fmtMoney(ganancia.datos.utilidadNeta)}. Lo repartido queda como se cerró.
        </Aviso>
      )}

      {!cierre && ganancia.error && !ganancia.datos ? (
        <ErrorMsg onReintentar={ganancia.recargar}>{ganancia.error}</ErrorMsg>
      ) : !cierre && datosMes.error && !datosMes.datos ? (
        <ErrorMsg onReintentar={datosMes.recargar}>{datosMes.error}</ErrorMsg>
      ) : vista == null ? (
        estadoDeSuma.ok ? <Cargando texto="Calculando la ganancia del mes…" /> : null
      ) : (
        <>
          <section aria-label="La cuenta del mes" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Cifra
              titulo={enPerdida ? "Pérdida del mes" : "Ganancia neta del mes"}
              valor={fmtMoney(vista.utilidadNeta)}
              tono={enPerdida ? "rojo" : esCero(vista.utilidadNeta) ? "neutro" : "verde"}
              extra={
                puede("reportes") ? (
                  <Link to="/reportes/resultado" onClick={verEstadoDeResultado} className="text-xs font-semibold text-primary-700 underline">
                    Ver estado de resultado
                  </Link>
                ) : null
              }
            />
            {esPositivo(vista.perdidaAnterior) && <Cifra titulo="Pérdida que viene de antes" valor={fmtMoney(vista.perdidaAnterior)} tono="rojo" />}
            {esPositivo(vista.reservaBs) && <Cifra titulo={`Reserva (${vista.reservaPct.toLocaleString("es-BO")} %)`} valor={fmtMoney(vista.reservaBs)} tono="neutro" />}
            <Cifra titulo="A repartir" valor={fmtMoney(vista.aRepartir)} tono={esPositivo(vista.aRepartir) ? "verde" : "neutro"} />
          </section>

          {!esPositivo(vista.aRepartir) && (
            <Aviso tono="gris">
              {/* Un mes en cero no es pérdida: el probador vio «la pérdida se descuenta» con
                  Bs 0,00 de ganancia. El texto sale sólo si de verdad queda pérdida para adelante. */}
              Este mes no hay ganancia para repartir{esPositivo(vista.perdidaQueSigue) ? ": la pérdida se descuenta de los próximos meses" : ""}.
            </Aviso>
          )}

          <ul aria-label="Lo que le toca a cada socio" className="space-y-3">
            {vista.filas.map((f) => (
              <TarjetaSocio
                key={f.socioId}
                fila={f}
                conRetiros={ajustes.registrarRetiros}
                onEntregar={
                  cierre && ajustes.registrarRetiros && esPositivo(f.saldo)
                    ? () => setPrecarga({ socioId: f.socioId, monto: f.saldo, nota: `Entrega de la ganancia de ${etiquetaMes(mes)}` })
                    : undefined
                }
              />
            ))}
          </ul>

          {(puedeCerrar || (cierre && datosMes.datos?.reabrible)) && (
            <div className="flex flex-wrap gap-2">
              {puedeCerrar && (
                <Boton className="min-h-11" onClick={() => setConfirmando("cerrar")}>
                  Cerrar el mes
                </Boton>
              )}
              {cierre && datosMes.datos?.reabrible && (
                <Boton variante="ghost" className="min-h-11" onClick={() => setConfirmando("reabrir")}>
                  Reabrir el mes
                </Boton>
              )}
            </div>
          )}
        </>
      )}

      {ajustes.registrarRetiros && (
        <RetirosSocio
          mes={mes}
          retiros={retiros.datos ?? []}
          socios={activos}
          cerrado={cierre != null}
          puedeRegistrar
          precarga={precarga}
          onPrecargaUsada={() => setPrecarga(null)}
          onCambio={(texto) => {
            setAviso(texto);
            retiros.recargar();
            datosMes.recargar();
          }}
        />
      )}

      {configurando && <ConfigSocios config={config.datos} onClose={() => setConfigurando(false)} onGuardado={alGuardarConfig} />}

      <Confirmar
        abierto={confirmando === "cerrar"}
        titulo={`Cerrar ${etiquetaMes(mes)}`}
        texto={`Se guarda el reparto tal como lo ves, con una ganancia de ${fmtMoney(ganancia.datos?.utilidadNeta ?? 0)}. Después no se tocan los retiros de ese mes (se puede reabrir mientras sea el último cerrado).`}
        etiquetaOk="Cerrar el mes"
        procesando={procesando}
        onCancel={() => setConfirmando(null)}
        onOk={() => void ejecutar()}
      />
      <Confirmar
        abierto={confirmando === "reabrir"}
        titulo={`Reabrir ${etiquetaMes(mes)}`}
        texto="Se borra la foto del cierre y el mes vuelve a calcularse con la ganancia de hoy."
        etiquetaOk="Reabrir"
        peligroso
        procesando={procesando}
        onCancel={() => setConfirmando(null)}
        onOk={() => void ejecutar()}
      />
    </Pagina>
  );
}

/** El reparto de hoy con los datos del mes: la misma función que recalcula el backend al cerrar. */
function calcular(
  mes: MesSocios,
  utilidadNeta: number,
  ajustes: { reservaPct: number; arrastrarPerdidas: boolean; registrarRetiros: boolean },
  activos: { id: number; nombre: string; porcentaje: number }[],
): VistaReparto {
  const retiros: Record<number, number> = {};
  for (const r of mes.retiros) retiros[r.socioId] = (retiros[r.socioId] ?? 0) + r.monto;
  const saldos: Record<number, number> = {};
  for (const [id, saldo] of Object.entries(mes.anterior.saldos)) saldos[Number(id)] = saldo;
  const r = repartir({
    utilidadNeta,
    perdidaAnterior: mes.anterior.perdidaQueSigue,
    reservaPct: ajustes.reservaPct,
    arrastrar: ajustes.arrastrarPerdidas,
    registrarRetiros: ajustes.registrarRetiros,
    socios: activos.map((s) => ({ id: s.id, nombre: s.nombre, pct: s.porcentaje })),
    saldosAnteriores: saldos,
    retiros,
  });
  return {
    utilidadNeta,
    perdidaAnterior: ajustes.arrastrarPerdidas ? mes.anterior.perdidaQueSigue : 0,
    reservaPct: ajustes.reservaPct,
    reservaBs: r.reservaBs,
    aRepartir: r.aRepartir,
    perdidaQueSigue: r.perdidaQueSigue,
    filas: r.socios,
  };
}

function Pagina({ children, onConfigurar }: { children: ReactNode; onConfigurar: (() => void) | null }) {
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-5">
      <EncabezadoPagina
        titulo="Reparto entre socios"
        subtitulo="Cuánto le toca a cada socio de la ganancia del mes"
        accion={
          onConfigurar && (
            <Boton variante="ghost" icono="settings" className="min-h-11" onClick={onConfigurar}>
              Socios y reparto
            </Boton>
          )
        }
      />
      {children}
    </div>
  );
}

const TONO_AVISO = {
  ambar: "bg-warning-bg text-warning-text",
  gris: "bg-slate-100 text-texto-2",
} as const;

function Aviso({ tono, children }: { tono: keyof typeof TONO_AVISO; children: ReactNode }) {
  return <p className={`rounded-xl px-3.5 py-2.5 text-[13px] ${TONO_AVISO[tono]}`}>{children}</p>;
}

const TONO_CIFRA = { verde: "text-primary-700", rojo: "text-danger-text", neutro: "text-texto" } as const;

function Cifra({ titulo, valor, tono, extra }: { titulo: string; valor: string; tono: keyof typeof TONO_CIFRA; extra?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-borde bg-white px-4 py-3">
      <p className="text-xs font-semibold text-texto-3">{titulo}</p>
      <p className={`mt-0.5 break-words text-xl font-bold tabular-nums ${TONO_CIFRA[tono]}`}>{valor}</p>
      {extra && <div className="mt-1">{extra}</div>}
    </div>
  );
}

function TarjetaSocio({ fila, conRetiros, onEntregar }: { fila: FilaSocio; conRetiros: boolean; onEntregar?: () => void }) {
  const tono = tonoDelSaldo(fila.saldo);
  return (
    <li className="rounded-2xl border border-borde bg-white px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-[15px] font-bold text-texto">{fila.nombre}</p>
        <span className="shrink-0 text-xs font-semibold text-texto-3">{fila.pct.toLocaleString("es-BO")} %</span>
      </div>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
        <dt className="text-texto-2">Le toca</dt>
        <dd className="text-right font-bold tabular-nums text-texto">{fmtMoney(fila.leToca)}</dd>
        {conRetiros && (
          <>
            <dt className="text-texto-2">Saldo de antes</dt>
            <dd className="text-right tabular-nums text-texto">{fmtMoney(fila.saldoAnterior)}</dd>
            <dt className="text-texto-2">Retiró</dt>
            <dd className="text-right tabular-nums text-texto">{fmtMoney(fila.retirado)}</dd>
          </>
        )}
      </dl>
      {conRetiros && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-borde pt-2">
          <p
            className={`min-w-0 flex-1 basis-48 text-sm font-semibold ${tono === "entrega" ? "text-primary-700" : tono === "demas" ? "text-danger-text" : "text-texto-3"}`}
          >
            {tono === "entrega" && `Se le entrega ${fmtMoney(fila.saldo)}`}
            {tono === "demas" && `Retiró ${fmtMoney(-fila.saldo)} de más: se descuenta el mes que viene`}
            {tono === "cero" && "Está al día"}
          </p>
          {onEntregar && (
            <Boton variante="ghost" className="min-h-11" onClick={onEntregar}>
              Registrar la entrega
            </Boton>
          )}
        </div>
      )}
    </li>
  );
}
