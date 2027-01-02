import { useState, type ReactNode } from "react";
import { Chips, EncabezadoPagina } from "../../../components/filtros";
import { Icon, type NombreIcono } from "../../../components/Icon";
import InputMonto from "../../../components/InputMonto";
import { AvisoOk, Boton, Campo, Cargando, Confirmar, ErrorMsg, useAviso } from "../../../components/ui";
import { cierreMesDe } from "../../../lib/cierreMes";
import { fmtFecha, fmtFechaHora, fmtMoney } from "../../../lib/format";
import { leerMonto } from "../../../lib/montoTecleado";
import { useApi } from "../../../lib/useApi";
import { useAuth } from "../../../store/AuthContext";
import { BarraPeriodo } from "../../reportes/BarraPeriodo";
import { usePeriodo } from "../../reportes/usePeriodo";
import { apiPlata, type CuadrePlata, type EstadoPlata, type HechoPlata, type TipoHecho, type TotalPeriodo } from "./apiPlata";
import { ComprasPorAnotar } from "./ComprasPorAnotar";
import CuentasClaras from "./CuentasClaras";
import { BotonPagarPersonal } from "../../billar/sueldos/BotonPagarPersonal";
import { DialogoCuadre, DialogoFondo, DialogoMovimiento, type PrecargaMovimiento } from "./DialogosPlata";
import { conSigno, cuandoDe, NOMBRE_BOLSILLO, partesDe, textoDiferencia } from "./plata.datos";
import { AvisoTurno } from "./TurnoAbierto";
import { QrDelTurno } from "./QrDelTurno";
import { TeDeben } from "./TeDeben";

/**
 * Finanzas › «Mi plata» (billar, Kevin, 20-dic-2026): cuánto tiene el negocio
 * en el QR y en efectivo, y que cuadre con el sistema.
 *
 * Se empieza diciendo cuánto hay hoy (el punto de partida). Desde ahí el
 * sistema suma solo lo que ya sabe: lo cobrado por QR, lo que se abre y se
 * cierra en la caja, los gastos operativos según cómo se pagaron y los
 * retiros de socio desde el banco. Las compras cargadas en Inventario se
 * anotan con un toque («¿Cómo la pagaste?») y lo demás, a mano. Cuadrar con el
 * banco (o contar el efectivo) muestra la diferencia y vuelve a empezar desde
 * el número de verdad. Nada de esto es venta ni gasto: la ganancia de
 * Reportes no cambia.
 *
 * Lo que se vende con la caja abierta no suma hasta que se cierra (Kevin,
 * 27-dic): se ve aparte, en gris.
 *
 * «Lo que movió la plata» va por período, como Reportes (Hoy, Semana, Mes,
 * Personalizado), con los totales por tipo: «en diciembre, compras Bs 450 ·
 * saqué para mí Bs 100» (Kevin, 20-dic). Es la historia: no depende de los
 * cuadres.
 *
 * Dos vistas (Kevin, 25-dic): «Cuánto hay», que es todo lo de arriba, y
 * «Cuentas claras», para mirar entre socios de dónde sale la plata y para qué
 * es (`CuentasClaras.tsx`).
 */
export default function MiPlata() {
  const [vista, setVista] = useState<Vista>("hay");
  const datos = useApi(() => apiPlata.estado(), []);
  const estado = datos.datos;
  const [aviso, setAviso] = useAviso();
  // Cada cambio (anotar, anular, cuadrar) vuelve a pedir la lista del período.
  const [version, setVersion] = useState(0);
  const [dialogo, setDialogo] = useState<Dialogo>(null);

  // Cada acción devuelve el estado nuevo: se muestra ése sin volver a pedirlo.
  function anotado(e: EstadoPlata, texto: string) {
    datos.setDatos(e);
    setVersion((v) => v + 1);
    setAviso(texto);
  }
  function listo(e: EstadoPlata, texto: string) {
    anotado(e, texto);
    setDialogo(null);
  }

  if (datos.error && !estado) {
    return (
      <Pagina onFondo={null}>
        <ErrorMsg onReintentar={datos.recargar}>{datos.error}</ErrorMsg>
      </Pagina>
    );
  }
  if (!estado) {
    return (
      <Pagina onFondo={null}>
        <Cargando />
      </Pagina>
    );
  }

  const e = estado;
  return (
    <Pagina onFondo={() => setDialogo({ tipo: "fondo" })} fondoFijo={e.fondoFijo}>
      <Chips valor={vista} opciones={VISTAS} onChange={setVista} envolver grande />
      <AvisoOk>{aviso}</AvisoOk>

      {vista === "cuentas" ? (
        <CuentasClaras version={version} compras={e.comprasPorAnotar} onAnotada={anotado} />
      ) : !e.iniciado ? (
        <PuntoDePartida estado={e} onListo={(x) => listo(x, "Listo: desde ahora se suma desde acá.")} />
      ) : (
        <>
          <Saldos
            estado={e}
            onCuadrar={(bolsillo) => setDialogo({ tipo: "cuadre", bolsillo })}
          />

          {e.aPasar != null && (
            <AvisoPase
              estado={e}
              aPasar={e.aPasar}
              onPasar={(monto) => setDialogo({ tipo: "movimiento", precarga: { clave: "pase-al-qr", monto } })}
              onDejado={(x) => listo(x, "Listo: queda en efectivo. Cuando lo pases al QR, anotalo con «Ya lo pasé al QR».")}
            />
          )}

          <ComprasPorAnotar compras={e.comprasPorAnotar} onListo={anotado} />
          <TeDeben deudas={e.teDeben} onListo={anotado} />

          <div className="flex flex-wrap gap-2">
            <Boton icono="plus" className="min-h-11" onClick={() => setDialogo({ tipo: "movimiento" })}>
              Anotar un movimiento
            </Boton>
            <BotonPagarPersonal
              className="min-h-11"
              onPagado={() => {
                datos.recargar();
                setVersion((v) => v + 1);
              }}
            />
          </div>

          <ListaPeriodo corteMin={e.corteMin} version={version} onAnulado={(x) => listo(x, "Anulado.")} />
          <ListaCuadres cuadres={e.cuadres} onAnulado={(x) => listo(x, "Cuadre anulado: manda el anterior.")} />

          <ul className="space-y-1.5 px-1 text-xs text-texto-3">
            <li>Nada de esto es venta ni gasto: la ganancia de Reportes no cambia.</li>
            <li>Lo que sale del cajón en el turno (sueldo, cena, un gasto) ya está en lo contado al cerrar: no se resta otra vez.</li>
            <li>Los gastos operativos se restan solos según cómo los pagaste (efectivo, o QR, transferencia y tarjeta del banco).</li>
          </ul>
        </>
      )}

      {dialogo?.tipo === "movimiento" && (
        <DialogoMovimiento
          precarga={dialogo.precarga}
          onClose={() => setDialogo(dialogo.volverA ?? null)}
          onListo={(x) => {
            anotado(x, "Anotado.");
            setDialogo(dialogo.volverA ?? null);
          }}
        />
      )}
      {dialogo?.tipo === "cuadre" && (
        <DialogoCuadre
          bolsillo={dialogo.bolsillo}
          sistema={(dialogo.bolsillo === "QR" ? e.qr.saldo : e.efectivo.guardado) ?? 0}
          hayCajaAbierta={e.cajasAbiertas.length > 0}
          qrDelTurno={e.turno?.qr ?? 0}
          compras={e.comprasPorAnotar}
          deudas={e.teDeben}
          realInicial={dialogo.real}
          onClose={() => setDialogo(null)}
          onListo={(x) => listo(x, "Cuadre guardado.")}
          onAnotado={anotado}
          onAnotar={(real) => setDialogo({ tipo: "movimiento", volverA: { ...dialogo, real } })}
        />
      )}
      {dialogo?.tipo === "fondo" && (
        <DialogoFondo actual={e.fondoFijo} onClose={() => setDialogo(null)} onListo={(x) => listo(x, "Fondo fijo guardado.")} />
      )}
    </Pagina>
  );
}

type DialogoDeCuadre = { tipo: "cuadre"; bolsillo: "QR" | "EFECTIVO"; real?: string };
type Dialogo =
  | { tipo: "movimiento"; precarga?: PrecargaMovimiento; volverA?: DialogoDeCuadre }
  | DialogoDeCuadre
  | { tipo: "fondo" }
  | null;

type Vista = "hay" | "cuentas";
const VISTAS = [
  ["hay", "Cuánto hay"],
  ["cuentas", "Cuentas claras"],
] as const;

function Pagina({
  children,
  onFondo,
  fondoFijo,
}: {
  children: ReactNode;
  onFondo: (() => void) | null;
  fondoFijo?: number | null;
}) {
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-5">
      <EncabezadoPagina
        titulo="Mi plata"
        subtitulo="Cuánto tiene el negocio en el QR y en efectivo"
        accion={
          onFondo && (
            <Boton variante="ghost" icono="settings" className="min-h-11" onClick={onFondo}>
              {fondoFijo != null ? `Fondo fijo: ${fmtMoney(fondoFijo)}` : "Fondo fijo"}
            </Boton>
          )
        }
      />
      {children}
    </div>
  );
}

// ───────────────────────── Punto de partida ─────────────────────────

function PuntoDePartida({ estado, onListo }: { estado: EstadoPlata; onListo: (e: EstadoPlata) => void }) {
  const [qr, setQr] = useState("");
  const [efectivo, setEfectivo] = useState("");
  const [fondo, setFondo] = useState(estado.fondoFijo != null ? String(estado.fondoFijo).replace(".", ",") : "");
  const [yaEnElBanco, setYaEnElBanco] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const qrDelTurno = estado.turno?.qr ?? 0;
  const qrNum = leerMonto(qr);
  const efNum = leerMonto(efectivo);
  const fondoNum = fondo.trim() === "" ? null : leerMonto(fondo);
  const valido = qrNum != null && qrNum >= 0 && efNum != null && efNum >= 0 && (fondo.trim() === "" || (fondoNum != null && fondoNum >= 0));

  async function empezar() {
    if (!valido || enviando) return;
    setEnviando(true);
    setError("");
    try {
      // El fondo primero: si falla, no queda un punto de partida a medias.
      if (fondoNum !== estado.fondoFijo) await apiPlata.guardarFondo(fondoNum);
      onListo(
        await apiPlata.cuadrar(
          [
            { bolsillo: "QR", saldoReal: qrNum!, ...(yaEnElBanco && qrDelTurno > 0 ? { turnoIncluido: true } : {}) },
            { bolsillo: "EFECTIVO", saldoReal: efNum! },
          ],
          "Punto de partida",
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="card space-y-4 p-5">
      <div>
        <h2 className="text-base font-bold text-texto">Empezá diciendo cuánto tenés hoy</h2>
        <p className="mt-1 text-[13px] text-texto-3">
          Desde acá el sistema suma solo lo que deja cada caja al cerrarse (QR y efectivo) y resta los gastos que cargás.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="En el QR" hint="Lo que dice hoy la app de tu banco">
          <InputMonto value={qr} onChange={setQr} placeholder="0,00" className="text-lg font-bold" />
        </Campo>
        <Campo
          label="En efectivo"
          hint={
            estado.cajasAbiertas.length > 0
              ? "Lo guardado, sin la caja abierta: lo que tiene adentro lo cuenta su cierre"
              : "Lo guardado, con el fondo que dejaste en la caja"
          }
        >
          <InputMonto value={efectivo} onChange={setEfectivo} placeholder="0,00" className="text-lg font-bold" />
        </Campo>
      </div>
      {estado.cajasAbiertas.length > 0 && (
        <p className="rounded-xl bg-warning-bg px-3.5 py-2.5 text-[13px] text-warning-text">
          Ahora hay {estado.cajasAbiertas.length === 1 ? "una caja abierta" : `${estado.cajasAbiertas.length} cajas abiertas`} (
          {estado.cajasAbiertas.map((c) => `turno de ${c.cajero}`).join(", ")}): no cuentes lo que está adentro.
        </p>
      )}
      {qrDelTurno > 0 && <QrDelTurno monto={qrDelTurno} yaEstan={yaEnElBanco} onCambio={setYaEnElBanco} />}
      <div className="max-w-xs">
        <Campo label="Fondo fijo de la caja (opcional)" hint="Lo que queda siempre en la caja para el próximo turno">
          <InputMonto value={fondo} onChange={setFondo} placeholder="Ej. 55" />
        </Campo>
      </div>
      <ErrorMsg>{error}</ErrorMsg>
      <Boton icono="check" className="min-h-11 w-full sm:w-auto" onClick={() => void empezar()} disabled={!valido || enviando}>
        {enviando ? "Guardando…" : "Empezar"}
      </Boton>
    </section>
  );
}

// ───────────────────────── Los saldos ─────────────────────────

function Saldos({ estado: e, onCuadrar }: { estado: EstadoPlata; onCuadrar: (b: "QR" | "EFECTIVO") => void }) {
  return (
    <section className="space-y-3">
      <div className="rounded-2xl bg-marca p-5 text-white shadow-lg shadow-primary/20">
        <p className="text-xs font-semibold uppercase tracking-wide text-white/80">Plata del negocio ahora</p>
        <p className="mt-1 text-3xl font-bold">{fmtMoney(e.total)}</p>
        <p className="mt-1 text-[13px] text-white/80">
          {e.cajasAbiertas.length === 0
            ? "QR + efectivo"
            : e.cajasAbiertas.length === 1
              ? "QR + efectivo, con el cambio de la caja abierta"
              : "QR + efectivo, con el cambio de las cajas abiertas"}
        </p>
      </div>
      <AvisoTurno turno={e.turno} className="rounded-xl" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Bolsillo
          icono="qr"
          titulo="En el QR"
          saldo={e.qr.saldo}
          cuadradoEn={e.qr.cuadre?.en ?? null}
          boton="Cuadrar con el banco"
          onCuadrar={() => onCuadrar("QR")}
        />
        <Bolsillo
          icono="billetera"
          titulo="En efectivo"
          saldo={e.efectivo.saldo}
          cuadradoEn={e.efectivo.cuadre?.en ?? null}
          boton="Contar el efectivo"
          onCuadrar={() => onCuadrar("EFECTIVO")}
        >
          <dl className="mt-2 space-y-1 text-[13px]">
            <div className="flex justify-between gap-3">
              <dt className="text-texto-3">Guardado</dt>
              <dd className="font-semibold text-texto-2">{fmtMoney(e.efectivo.guardado)}</dd>
            </div>
            {e.cajasAbiertas.map((c) => (
              <div key={c.cajaId} className="flex justify-between gap-3">
                <dt className="text-texto-3">Cambio en la caja · {c.cajero}</dt>
                <dd className="font-semibold text-texto-2">{fmtMoney(c.cambio)}</dd>
              </div>
            ))}
          </dl>
        </Bolsillo>
      </div>
    </section>
  );
}

function Bolsillo({
  icono,
  titulo,
  saldo,
  cuadradoEn,
  boton,
  onCuadrar,
  children,
}: {
  icono: NombreIcono;
  titulo: string;
  saldo: number | null;
  cuadradoEn: string | null;
  boton: string;
  onCuadrar: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="card flex flex-col p-4">
      <div className="flex items-center gap-2 text-texto-2">
        <Icon name={icono} size={18} />
        <span className="text-sm font-semibold">{titulo}</span>
      </div>
      <p className="mt-1 text-2xl font-bold text-texto">{fmtMoney(saldo)}</p>
      {cuadradoEn && <p className="text-xs text-texto-4">Cuadrado el {fmtFechaHora(cuadradoEn)}</p>}
      {children}
      <div className="mt-auto pt-3">
        <Boton variante="ghost" className="min-h-11 w-full" onClick={onCuadrar}>
          {boton}
        </Boton>
      </div>
    </div>
  );
}

// ───────────────────────── Pasá al QR / Lo dejo en efectivo ─────────────────────────

/**
 * Lo que sobra del efectivo: «Pasá Bs X al QR». Si el dueño lo deja en
 * efectivo («tal vez lo mantengo en efectivo», Kevin, 20-dic), el pase deja de
 * pedirse y queda un recordatorio con cuánto hay y el botón para anotar el
 * pase cuando lo haga. Se va solo cuando ya no sobra nada.
 */
function AvisoPase({
  estado: e,
  aPasar,
  onPasar,
  onDejado,
}: {
  estado: EstadoPlata;
  aPasar: number;
  onPasar: (monto: number) => void;
  onDejado: (e: EstadoPlata) => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const hayCajaAbierta = e.cajasAbiertas.length > 0;

  async function dejar() {
    if (enviando) return;
    setEnviando(true);
    setError("");
    try {
      onDejado(await apiPlata.dejarEnEfectivo());
    } catch (x) {
      setError(x instanceof Error ? x.message : "No se pudo guardar.");
    } finally {
      setEnviando(false);
    }
  }

  if (e.dejadoEnEfectivoEn) {
    return (
      <section className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-texto-2">
            <Icon name="billetera" size={18} />
          </span>
          <div>
            <p className="text-base font-bold text-texto">Quedan {fmtMoney(aPasar)} en efectivo</p>
            <p className="mt-0.5 text-[13px] text-texto-3">
              Lo dejaste en efectivo el {fmtFecha(e.dejadoEnEfectivoEn)}
              {hayCajaAbierta || e.fondoFijo == null ? "" : ` (sin contar el fondo de ${fmtMoney(e.fondoFijo)})`}. Cuando
              lo pases al QR, anotalo acá.
            </p>
          </div>
        </div>
        <Boton variante="ghost" icono="qr" className="min-h-11" onClick={() => onPasar(aPasar)}>
          Ya lo pasé al QR
        </Boton>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-primary/30 bg-primary-50 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex-1">
          <p className="text-base font-bold text-primary-700">Pasá {fmtMoney(aPasar)} al QR</p>
          <p className="mt-0.5 text-[13px] text-texto-2">
            {hayCajaAbierta
              ? "El fondo ya está en la caja abierta: todo lo guardado puede ir al QR."
              : `Tenés ${fmtMoney(e.efectivo.guardado)} de efectivo guardado. Dejá ${fmtMoney(e.fondoFijo)} de fondo para el próximo turno.`}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Boton icono="check" className="min-h-11" onClick={() => onPasar(aPasar)} disabled={enviando}>
            Ya lo pasé
          </Boton>
          <Boton variante="ghost" icono="billetera" className="min-h-11" onClick={() => void dejar()} disabled={enviando}>
            {enviando ? "Guardando…" : "Lo dejo en efectivo"}
          </Boton>
        </div>
      </div>
      <ErrorMsg>{error}</ErrorMsg>
    </section>
  );
}

// ───────────────────────── Lo que movió la plata ─────────────────────────

const ICONO_HECHO: Record<TipoHecho, NombreIcono> = {
  COBROS: "qr",
  APERTURA: "lock",
  CIERRE: "lock",
  TURNO: "clock",
  GASTO: "archive",
  RETIRO_SOCIO: "percent",
  MANUAL: "edit",
};

/** Lo guardado de la pestaña: el período de Mi plata no pisa el de Reportes. */
const CLAVE_PERIODO_PLATA = "bamardev_mi_plata_periodo";

function ListaPeriodo({
  corteMin,
  version,
  onAnulado,
}: {
  corteMin: number;
  version: number;
  onAnulado: (e: EstadoPlata) => void;
}) {
  // El mes de «Lo que movió la plata» es el del negocio, como en Reportes.
  const cierre = cierreMesDe(useAuth().negocio);
  const [periodo, setPeriodo] = usePeriodo(corteMin, CLAVE_PERIODO_PLATA, cierre);
  // Con otro período lo anterior no se muestra como si fuera lo nuevo (`clave`);
  // después de anotar algo, sí, mientras llega la lista nueva.
  const lista = useApi(() => apiPlata.movimientos(periodo.desde, periodo.hasta), [periodo.desde, periodo.hasta, version], {
    clave: `${periodo.desde}|${periodo.hasta}`,
  });
  const [anulando, setAnulando] = useState<HechoPlata | null>(null);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");

  async function anular() {
    if (!anulando?.movimientoId) return;
    setProcesando(true);
    setError("");
    try {
      onAnulado(await apiPlata.anularMovimiento(anulando.movimientoId));
      setAnulando(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo anular.");
      setAnulando(null);
    } finally {
      setProcesando(false);
    }
  }

  return (
    <section className="card overflow-hidden">
      <h2 className="px-4 pb-2 pt-3 text-sm font-bold text-texto sm:px-6">Lo que movió la plata</h2>
      <BarraPeriodo periodo={periodo} onCambio={setPeriodo} corteMin={corteMin} cierre={cierre} enGrilla />
      <ErrorMsg>{error}</ErrorMsg>
      {lista.error && !lista.datos ? (
        <div className="px-4 pb-4 sm:px-6">
          <ErrorMsg onReintentar={lista.recargar}>{lista.error}</ErrorMsg>
        </div>
      ) : !lista.datos ? (
        <Cargando />
      ) : lista.datos.hechos.length === 0 ? (
        <p className="border-t border-borde px-4 py-6 text-center text-[13px] text-texto-3">No pasó nada en este período.</p>
      ) : (
        <>
          <Totales totales={lista.datos.totales} />
          <ul className="divide-y divide-borde border-t border-borde">
            {lista.datos.hechos.map((h) => (
              <li key={h.clave} className={`flex items-start gap-3 px-4 py-3 sm:px-6 ${h.anulado ? "opacity-60" : ""}`}>
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-texto-3">
                  <Icon name={ICONO_HECHO[h.tipo]} size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-semibold text-texto ${h.anulado ? "line-through" : ""}`}>{h.titulo}</p>
                  <p className="text-xs text-texto-3">
                    {cuandoDe(h)}
                    {h.detalle ? ` · ${h.detalle}` : ""}
                    {h.anulado ? " · Anulado" : ""}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {partesDe(h).map((p) => (
                    <span
                      key={p.bolsillo}
                      className={`whitespace-nowrap text-sm font-bold ${
                        h.anulado
                          ? "text-texto-4 line-through"
                          : h.turnoAbierto
                            ? "text-texto-4"
                            : p.monto < 0
                              ? "text-danger-text"
                              : "text-primary-700"
                      }`}
                    >
                      {NOMBRE_BOLSILLO[p.bolsillo]} {conSigno(p.monto)}
                    </span>
                  ))}
                  {h.turnoAbierto && (
                    <span className="text-xs text-texto-4">
                      {h.tipo === "TURNO" ? "Entra al cerrar la caja" : "Cuenta al cerrar la caja"}
                    </span>
                  )}
                  {h.movimientoId != null && !h.anulado && (
                    <button
                      type="button"
                      className="min-h-8 text-xs font-semibold text-texto-3 underline-offset-2 hover:text-danger-text hover:underline"
                      onClick={() => setAnulando(h)}
                    >
                      Anular
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {lista.datos.recortado && (
            <p className="border-t border-borde px-4 py-3 text-center text-xs text-texto-3">
              Se ven los movimientos más nuevos. Los totales de arriba suman todo el período.
            </p>
          )}
        </>
      )}
      <Confirmar
        abierto={anulando != null}
        titulo="Anular este movimiento"
        texto={anulando ? `«${anulando.titulo}» deja de contar. Se sigue viendo tachado.` : ""}
        etiquetaOk="Anular"
        peligroso
        procesando={procesando}
        onCancel={() => setAnulando(null)}
        onOk={() => void anular()}
      />
    </section>
  );
}

/** «En este período»: lo que movió la plata, sumado por tipo. */
function Totales({ totales }: { totales: TotalPeriodo[] }) {
  if (totales.length === 0) return null;
  return (
    <div className="mx-4 mb-3 rounded-xl bg-slate-100 px-3.5 py-2.5 sm:mx-6">
      <p className="text-xs font-semibold uppercase tracking-wide text-texto-3">En este período</p>
      <dl className="mt-1 divide-y divide-borde">
        {totales.map((t) => {
          const partes = partesDe(t);
          return (
            <div key={t.grupo} className="flex items-start justify-between gap-3 py-1.5">
              <dt className="text-[13px] text-texto-2">
                {t.titulo} <span className="text-texto-4">· {t.cantidad}</span>
              </dt>
              <dd className="flex shrink-0 flex-col items-end">
                {partes.length === 0 ? (
                  <span className="whitespace-nowrap text-[13px] font-bold text-texto-2">{fmtMoney(0)}</span>
                ) : (
                  partes.map((p) => (
                    <span
                      key={p.bolsillo}
                      className={`whitespace-nowrap text-[13px] font-bold ${p.monto < 0 ? "text-danger-text" : "text-primary-700"}`}
                    >
                      {NOMBRE_BOLSILLO[p.bolsillo]} {conSigno(p.monto)}
                    </span>
                  ))
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function ListaCuadres({ cuadres, onAnulado }: { cuadres: CuadrePlata[]; onAnulado: (e: EstadoPlata) => void }) {
  const [anulando, setAnulando] = useState<CuadrePlata | null>(null);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  if (cuadres.length === 0) return null;

  async function anular() {
    if (!anulando) return;
    setProcesando(true);
    setError("");
    try {
      onAnulado(await apiPlata.anularCuadre(anulando.id));
      setAnulando(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo anular.");
      setAnulando(null);
    } finally {
      setProcesando(false);
    }
  }

  return (
    <section className="card overflow-hidden">
      <h2 className="border-b border-borde px-4 py-3 text-sm font-bold text-texto">Cuadres</h2>
      <ErrorMsg>{error}</ErrorMsg>
      <ul className="divide-y divide-borde">
        {cuadres.map((c) => (
          <li key={c.id} className={`flex items-start gap-3 px-4 py-3 ${c.anulado ? "opacity-60" : ""}`}>
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-semibold text-texto ${c.anulado ? "line-through" : ""}`}>
                {NOMBRE_BOLSILLO[c.bolsillo]}: {fmtMoney(c.saldoReal)}
                {c.saldoSistema == null ? " · punto de partida" : ""}
              </p>
              <p className="text-xs text-texto-3">
                {fmtFechaHora(c.en)}
                {c.quien ? ` · ${c.quien}` : ""}
                {c.saldoSistema != null ? ` · el sistema decía ${fmtMoney(c.saldoSistema)}` : ""}
                {c.nota ? ` · ${c.nota}` : ""}
                {c.anulado ? " · Anulado" : ""}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              {c.diferencia != null && (
                <span
                  className={`whitespace-nowrap rounded-lg px-2 py-0.5 text-xs font-bold ${
                    Math.abs(c.diferencia) < 0.005
                      ? "bg-primary-50 text-primary-700"
                      : c.diferencia > 0
                        ? "bg-info-bg text-info-text"
                        : "bg-danger-bg text-danger-text"
                  }`}
                >
                  {textoDiferencia(c.diferencia)}
                </span>
              )}
              {!c.anulado && (
                <button
                  type="button"
                  className="min-h-8 text-xs font-semibold text-texto-3 underline-offset-2 hover:text-danger-text hover:underline"
                  onClick={() => setAnulando(c)}
                >
                  Anular
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Confirmar
        abierto={anulando != null}
        titulo="Anular este cuadre"
        texto="Deja de contar y se vuelve a sumar desde el cuadre anterior de ese bolsillo."
        etiquetaOk="Anular"
        peligroso
        procesando={procesando}
        onCancel={() => setAnulando(null)}
        onOk={() => void anular()}
      />
    </section>
  );
}
