import { useRef, useState, type ReactNode } from "react";
import { Icon } from "../../../components/Icon";
import InputMonto from "../../../components/InputMonto";
import { AvisoOk, Boton, Campo, Cargando, ErrorMsg, Input, Modal, useAviso } from "../../../components/ui";
import { fmtCantidad, fmtCosto, fmtFecha, fmtMoney } from "../../../lib/format";
import { leerMonto, montoParaEditar } from "../../../lib/montoTecleado";
import { bajarPdf } from "../../../lib/pdf/tablaPdf";
import { useApi } from "../../../lib/useApi";
import { useAuth } from "../../../store/AuthContext";
import { apiPlata, type CuentasClaras as Cuentas, type GastoPorVenir, type LineaCuentas, type ProductoAReponer } from "./apiPlata";
import {
  diaLargo,
  documentoCuentas,
  estadoDe,
  fmtVariacion,
  hayCostoRedondeado,
  montoDe,
  NOTA_REDONDEO,
  textoStock,
  tituloPorCostos,
  unidades,
} from "./cuentas.datos";
import { conSigno } from "./plata.datos";
import { AvisoTurno } from "./TurnoAbierto";

/**
 * Finanzas › Mi plata › «Cuentas claras» (billar, Kevin, 25-dic-2026): la
 * pantalla para mirar entre socios. Cuánta plata hay, si cuadra con lo que se
 * vendió, y para qué es: reponer lo vendido, los sueldos y gastos por pagar,
 * el cambio de la caja y lo que queda libre.
 *
 * Los costos suben y bajan: lo que falta se cuenta a lo que cuesta HOY y se
 * muestra como una suma (a los costos del inicio + lo que subió), para que el
 * número de antes y el de ahora se expliquen solos.
 */
export default function CuentasClaras({
  version,
  onAnotarCompra,
}: {
  /** Cambia con cada cosa que se anota en Mi plata: se vuelve a pedir. */
  version: number;
  /** «Anotarlo»: abre la compra de mercadería con ese monto. */
  onAnotarCompra: (monto: number) => void;
}) {
  const datos = useApi(() => apiPlata.cuentas(), [version]);
  const [aviso, setAviso] = useAviso();
  const [cambiando, setCambiando] = useState(false);
  const c = datos.datos;

  if (datos.error && !c) return <ErrorMsg onReintentar={datos.recargar}>{datos.error}</ErrorMsg>;
  if (!c) return <Cargando />;

  return (
    <div className="space-y-4">
      <AvisoOk>{aviso}</AvisoOk>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-56 text-[13px] text-texto-2">
          Desde el <strong className="text-texto">{diaLargo(c.desde)}</strong>
          {c.desdeElegido ? "" : ", el día de la primera venta"}.{" "}
          <button
            type="button"
            className="min-h-8 font-semibold text-primary-700 underline underline-offset-2"
            onClick={() => setCambiando(true)}
          >
            Cambiar
          </button>
        </p>
        <BotonPdf cuentas={c} />
      </div>

      <LaPlata cuentas={c} onAnotarCompra={onAnotarCompra} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <DeDondeSale cuentas={c} />
        <ParaQueEs cuentas={c} />
      </div>
      <Reponer cuentas={c} />
      <Costos cuentas={c} />

      {cambiando && (
        <DialogoInicio
          cuentas={c}
          onClose={() => setCambiando(false)}
          onListo={(x) => {
            datos.setDatos(x);
            setCambiando(false);
            setAviso(`Listo: se cuenta desde el ${diaLargo(x.desde)}.`);
          }}
        />
      )}
    </div>
  );
}

// ───────────────────────── La plata y si cuadra ─────────────────────────

const TONO_ESTADO = {
  bien: "bg-primary-50 text-primary-700",
  sobra: "bg-info-bg text-info-text",
  falta: "bg-danger-bg text-danger-text",
  sin: "bg-warning-bg text-warning-text",
} as const;

function LaPlata({ cuentas: c, onAnotarCompra }: { cuentas: Cuentas; onAnotarCompra: (monto: number) => void }) {
  const estado = estadoDe(c);
  return (
    <section className="card overflow-hidden">
      <div className="bg-marca p-5 text-white">
        <p className="text-xs font-semibold uppercase tracking-wide text-white/80">
          {c.hay.total != null ? "Plata que hay ahora" : "Plata que debería haber"}
        </p>
        <p className="mt-1 text-3xl font-bold">{fmtMoney(c.hay.total ?? c.deberia)}</p>
        {c.hay.total != null && (
          <p className="mt-1 text-[13px] text-white/80">
            QR {fmtMoney(c.hay.qr)} + efectivo {fmtMoney(c.hay.efectivo)}
          </p>
        )}
      </div>
      <div role="status" className={`flex items-start gap-2.5 px-4 py-3 sm:px-5 ${TONO_ESTADO[estado.tono]}`}>
        <Icon name={estado.tono === "bien" ? "checkCirculo" : estado.tono === "sin" ? "info" : "alert"} size={18} className="mt-0.5 shrink-0" />
        <p className="text-[13px]">
          <strong className="text-sm">{estado.titulo}.</strong> {estado.texto}
        </p>
      </div>
      <AvisoTurno turno={c.turno} className="border-t border-borde sm:px-5" />
      {c.sinAnotar > 0 && (
        <div className="flex flex-col gap-3 border-t border-borde px-4 py-3 sm:flex-row sm:items-center sm:px-5">
          <p className="flex-1 text-[13px] text-texto-2">
            Entró mercadería por <strong className="text-texto">{fmtMoney(c.sinAnotar)}</strong> después de la última vez que
            contaste la plata, y no está anotado de dónde se pagó.
          </p>
          <Boton variante="soft" icono="plus" className="min-h-11" onClick={() => onAnotarCompra(c.sinAnotar)}>
            Anotar el pago
          </Boton>
        </div>
      )}
      {c.sinCargar > 0 && (
        <p className="border-t border-borde px-4 py-3 text-[13px] text-texto-2 sm:px-5">
          Hay compras pagadas por <strong className="text-texto">{fmtMoney(c.sinCargar)}</strong> que no entraron al
          inventario: cargalas en Inventario › Movimientos.
        </p>
      )}
    </section>
  );
}

// ───────────────────────── De dónde sale ─────────────────────────

function Tarjeta({ titulo, texto, children }: { titulo: string; texto?: string; children: ReactNode }) {
  return (
    <section className="card overflow-hidden">
      <div className="px-4 pb-2 pt-3.5 sm:px-5">
        <h2 className="text-sm font-bold text-texto">{titulo}</h2>
        {texto && <p className="mt-0.5 text-xs text-texto-3">{texto}</p>}
      </div>
      {children}
    </section>
  );
}

/** Un renglón con su cifra a la derecha. */
function Renglon({
  titulo,
  detalle,
  monto,
  fuerte = false,
  rojo = false,
  punto,
}: {
  titulo: ReactNode;
  detalle?: ReactNode;
  monto: string;
  fuerte?: boolean;
  rojo?: boolean;
  punto?: string;
}) {
  return (
    <div className={`flex items-start justify-between gap-3 px-4 py-2.5 sm:px-5 ${fuerte ? "bg-slate-100" : ""}`}>
      <div className="flex min-w-0 items-start gap-2.5">
        {punto && <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${punto}`} />}
        <div className="min-w-0">
          <p className={`text-[13px] ${fuerte ? "font-bold text-texto" : "text-texto-2"}`}>{titulo}</p>
          {detalle && <p className="text-xs text-texto-4">{detalle}</p>}
        </div>
      </div>
      <span className={`shrink-0 whitespace-nowrap text-sm font-bold ${rojo ? "text-danger-text" : "text-texto"}`}>{monto}</span>
    </div>
  );
}

function DeDondeSale({ cuentas: c }: { cuentas: Cuentas }) {
  return (
    <Tarjeta titulo="De dónde sale" texto="Lo que entró y lo que salió, según lo que está cargado">
      <div className="divide-y divide-borde border-t border-borde">
        {c.lineas.length === 0 && <p className="px-4 py-4 text-[13px] text-texto-3 sm:px-5">Todavía no se movió plata.</p>}
        {c.lineas.map((l) => (
          <LineaConDetalle key={l.clave} linea={l} />
        ))}
        <Renglon titulo="Debería haber" monto={fmtMoney(c.deberia)} fuerte />
      </div>
    </Tarjeta>
  );
}

/** Una línea que se abre: qué ventas, qué compra, qué sueldo. */
function LineaConDetalle({ linea: l }: { linea: LineaCuentas }) {
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 hover:bg-muted sm:px-5 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-texto-2">
          <Icon name="chevronRight" size={14} className="shrink-0 text-texto-4 transition-transform group-open:rotate-90" />
          {l.titulo}
        </span>
        <span className={`shrink-0 whitespace-nowrap text-sm font-bold ${l.monto < 0 ? "text-danger-text" : "text-primary-700"}`}>
          {conSigno(l.monto)}
        </span>
      </summary>
      <ul className="space-y-1 pb-3 pl-9 pr-4 sm:pl-10 sm:pr-5">
        {l.detalle.map((d, i) => (
          <li key={i} className="flex justify-between gap-3 text-xs text-texto-3">
            <span className="min-w-0">
              {d.dia ? `${fmtFecha(d.dia)} · ` : ""}
              {d.titulo}
            </span>
            <span className="shrink-0 whitespace-nowrap font-semibold">{fmtMoney(Math.abs(d.monto))}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

// ───────────────────────── Para qué es ─────────────────────────

function ParaQueEs({ cuentas: c }: { cuentas: Cuentas }) {
  const d = c.destino;
  const partes = [
    { clave: "reponer", color: "bg-primary", monto: d.reponer },
    { clave: "pagar", color: "bg-warning", monto: d.porPagar },
    { clave: "fondo", color: "bg-slate-400", monto: d.fondo },
    { clave: "libre", color: "bg-info-text", monto: Math.max(0, d.libre) },
  ].filter((p) => p.monto > 0);
  return (
    <Tarjeta titulo="Para qué es esa plata" texto="Lo que hay que guardar antes de repartir">
      {partes.length > 0 && (
        <div aria-hidden className="mx-4 mb-3 mt-1 flex h-3 gap-0.5 overflow-hidden rounded-full sm:mx-5">
          {partes.map((p) => (
            <span key={p.clave} className={p.color} style={{ flexGrow: p.monto, flexBasis: 0, minWidth: 4 }} />
          ))}
        </div>
      )}
      <div className="divide-y divide-borde border-t border-borde">
        <Renglon
          punto="bg-primary"
          titulo="Reponer la mercadería"
          detalle={c.reposicion.unidades > 0 ? `${unidades(c.reposicion.unidades)}, a lo que cuestan hoy` : "No falta nada"}
          monto={fmtMoney(d.reponer)}
        />
        <Renglon
          punto="bg-warning"
          titulo="Sueldos y gastos por pagar"
          detalle={c.porPagar.length > 0 ? <Gastos lista={c.porPagar} /> : "Nada pendiente"}
          monto={fmtMoney(d.porPagar)}
        />
        <Renglon
          punto="bg-slate-400"
          titulo="Cambio que queda en la caja"
          detalle={d.fondo === 0 ? "Sin fondo fijo" : undefined}
          monto={fmtMoney(d.fondo)}
        />
        <Renglon
          punto="bg-info-text"
          titulo={d.libre < 0 ? "No alcanza: faltan" : "Queda libre"}
          monto={fmtMoney(Math.abs(d.libre))}
          fuerte
          rojo={d.libre < 0}
        />
      </div>
      {c.viene.length > 0 && (
        <div className="border-t border-borde px-4 py-3 sm:px-5">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-texto-2">
            <Icon name="calendar" size={15} className="text-texto-4" />
            Lo que viene en los próximos 30 días
          </p>
          <ul className="mt-1.5 space-y-1">
            {c.viene.map((g, i) => (
              <li key={i} className="flex justify-between gap-3 text-xs text-texto-3">
                <span className="min-w-0">
                  {g.concepto}
                  {g.dia ? ` · ${fmtFecha(g.dia)}` : ""}
                </span>
                <span className="shrink-0 whitespace-nowrap font-semibold">{montoDe(g)}</span>
              </li>
            ))}
          </ul>
          <p className={`mt-2.5 rounded-xl px-3.5 py-2.5 text-[13px] ${d.despues < 0 ? "bg-warning-bg text-warning-text" : "bg-primary-50 text-primary-700"}`}>
            {d.despues < 0 ? (
              <>
                Son {fmtMoney(d.viene)}: todavía falta juntar <strong>{fmtMoney(-d.despues)}</strong> antes de repartir.
              </>
            ) : (
              <>
                Son {fmtMoney(d.viene)}. Guardando eso, quedan <strong>{fmtMoney(d.despues)}</strong> para repartir.
              </>
            )}
          </p>
        </div>
      )}
    </Tarjeta>
  );
}

function Gastos({ lista }: { lista: GastoPorVenir[] }) {
  return (
    <>
      {lista.map((g, i) => (
        <span key={i} className="block">
          {g.concepto} · {montoDe(g)}
          {g.dia ? ` · ${fmtFecha(g.dia)}` : ""}
        </span>
      ))}
    </>
  );
}

// ───────────────────────── Reponer ─────────────────────────

function Reponer({ cuentas: c }: { cuentas: Cuentas }) {
  const r = c.reposicion;
  return (
    <Tarjeta titulo="Lo que falta reponer" texto={`Para volver a tener lo mismo que el ${diaLargo(c.desde)}`}>
      {r.grupos.length === 0 ? (
        <p className="border-t border-borde px-4 py-4 text-[13px] text-texto-3 sm:px-5">
          {r.sinCosto.length > 0 ? "Lo que falta no tiene costo cargado." : "Está todo: no falta reponer nada."}
        </p>
      ) : (
        <>
          <div className="divide-y divide-borde border-t border-borde">
            {r.porCostos !== 0 && (
              <>
                <Renglon titulo="A los costos del inicio" detalle={unidades(r.unidades)} monto={fmtMoney(r.alInicio)} />
                <Renglon
                  titulo={tituloPorCostos(r.porCostos)}
                  detalle="Lo que cambió el precio de compra desde entonces"
                  monto={conSigno(r.porCostos)}
                  rojo={r.porCostos > 0}
                />
              </>
            )}
            <Renglon titulo="Para reponer hoy" detalle={r.porCostos === 0 ? unidades(r.unidades) : undefined} monto={fmtMoney(r.aHoy)} fuerte />
          </div>
          {r.grupos.map((g) => (
            <div key={g.categoria}>
              <div className="flex items-center justify-between gap-3 border-y border-borde bg-primary-50 px-4 py-2 sm:px-5">
                <h3 className="min-w-0 text-[13px] font-bold text-primary-700">
                  {g.categoria} <span className="font-medium">· {unidades(g.unidades)}</span>
                </h3>
                <span className="shrink-0 whitespace-nowrap text-sm font-bold text-primary-700">{fmtMoney(g.aHoy)}</span>
              </div>
              <ul className="divide-y divide-borde">
                {g.productos.map((p) => (
                  <FilaProducto key={p.id} producto={p} />
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
      <div className="space-y-1.5 border-t border-borde px-4 py-3 text-xs text-texto-3 empty:hidden sm:px-5">
        {r.sinCosto.length > 0 && (
          <p className="font-semibold text-warning-text">
            Sin costo cargado, no suman: {r.sinCosto.map((p) => `${p.nombre} (${fmtCantidad(p.falta)})`).join(", ")}.
          </p>
        )}
        {r.demas.unidades > 0 && (
          <p>
            Además hay {unidades(r.demas.unidades)} más que al empezar
            {r.demas.monto > 0 ? `, por ${fmtMoney(r.demas.monto)}` : ""}: esa plata está en mercadería.
          </p>
        )}
        {hayCostoRedondeado(c) && <p>{NOTA_REDONDEO}</p>}
      </div>
    </Tarjeta>
  );
}

/** «+10,8 %» en ámbar si subió, en verde si bajó. */
function Variacion({ pct }: { pct: number }) {
  if (pct === 0) return null;
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
        pct > 0 ? "bg-warning-bg text-warning-text" : "bg-primary-50 text-primary-700"
      }`}
    >
      {fmtVariacion(pct)}
    </span>
  );
}

function FilaProducto({ producto: p }: { producto: ProductoAReponer }) {
  return (
    <li className="flex items-start justify-between gap-3 px-4 py-2.5 sm:px-5">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-texto">{p.nombre}</p>
        <p className="text-xs text-texto-4">{textoStock(p)}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-texto-2">
          <span>
            {p.falta === 1 ? "Falta" : "Faltan"} <strong className="text-texto">{fmtCantidad(p.falta)}</strong> ×{" "}
            {fmtCosto(p.costoHoy)}
          </span>
          {p.variacion !== 0 && (
            <>
              <span className="text-texto-4">(antes {fmtCosto(p.costoInicial)})</span>
              <Variacion pct={p.variacion} />
            </>
          )}
        </p>
      </div>
      <span className="shrink-0 whitespace-nowrap text-sm font-bold text-texto">{fmtMoney(p.aHoy)}</span>
    </li>
  );
}

// ───────────────────────── Cómo cambiaron los costos ─────────────────────────

/** Los productos que hoy cuestan distinto, compra por compra. Sin cambios, no se dibuja. */
function Costos({ cuentas: c }: { cuentas: Cuentas }) {
  if (c.costos.length === 0) return null;
  return (
    <Tarjeta titulo="Cómo cambiaron los costos" texto="Lo que cuesta cada unidad: al empezar y hoy">
      <ul className="divide-y divide-borde border-t border-borde">
        {c.costos.map((x) => (
          <li key={x.id} className="px-4 py-2.5 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p className="min-w-0 text-[13px] font-semibold text-texto">{x.nombre}</p>
              <p className="flex items-center gap-1.5 text-[13px] text-texto-2">
                {fmtCosto(x.costoInicial)}
                <Icon name="arrowRight" size={13} className="text-texto-4" />
                <strong className="text-texto">{fmtCosto(x.costoHoy)}</strong>
                <Variacion pct={x.variacion} />
              </p>
            </div>
            {x.compras.map((k, i) => (
              <p key={i} className="mt-0.5 text-xs text-texto-4">
                {fmtFecha(k.dia)}: compraste {fmtCantidad(k.cantidad)} a {fmtCosto(k.costo)} cada una
                {k.variacion !== 0 ? ` (${fmtVariacion(k.variacion)})` : ""}
              </p>
            ))}
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}

// ───────────────────────── PDF y desde cuándo ─────────────────────────

function BotonPdf({ cuentas }: { cuentas: Cuentas }) {
  const { negocio } = useAuth();
  const enCurso = useRef(false);
  const [armando, setArmando] = useState(false);
  const [error, setError] = useState(false);
  async function bajar() {
    if (enCurso.current) return;
    enCurso.current = true;
    setArmando(true);
    setError(false);
    try {
      await bajarPdf(`cuentas-claras-${cuentas.hoy}.pdf`, documentoCuentas(cuentas, { negocio: negocio?.nombre }));
    } catch {
      setError(true);
    } finally {
      enCurso.current = false;
      setArmando(false);
    }
  }
  return (
    <div className="flex flex-col gap-1 max-sm:w-full sm:items-end">
      <Boton variante="ghost" icono="download" className="min-h-11" onClick={() => void bajar()} disabled={armando}>
        {armando ? "Armando el PDF…" : "Descargar PDF"}
      </Boton>
      {error && <p className="text-xs font-semibold text-danger-text">No se pudo armar el PDF. Probá de nuevo.</p>}
    </div>
  );
}

/**
 * Desde qué día se cuenta. Sirve para volver a empezar: después de reponer y
 * repartir, desde ese día lo que hay en el depósito es lo nuevo a mantener y
 * los costos de ese momento son los del inicio.
 */
function DialogoInicio({
  cuentas: c,
  onClose,
  onListo,
}: {
  cuentas: Cuentas;
  onClose: () => void;
  onListo: (c: Cuentas) => void;
}) {
  const [dia, setDia] = useState(c.desde);
  const [plata, setPlata] = useState(montoParaEditar(c.plataInicial));
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const enVuelo = useRef(false);
  const plataNum = plata.trim() === "" ? 0 : leerMonto(plata);
  const valido = dia !== "" && dia <= c.hoy && plataNum != null && plataNum >= 0;

  async function guardar(desde: string | null) {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setEnviando(true);
    setError("");
    try {
      onListo(await apiPlata.guardarInicio(desde, desde ? (plataNum ?? 0) : 0));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
      enVuelo.current = false;
      setEnviando(false);
    }
  }

  return (
    <Modal
      abierto
      titulo="¿Desde cuándo llevan la cuenta?"
      ancho="max-w-md"
      cerrarAlClicAfuera={false}
      onClose={() => !enviando && onClose()}
      acciones={
        <>
          <Boton variante="ghost" className="min-h-11" onClick={onClose} disabled={enviando}>
            Cancelar
          </Boton>
          <Boton icono="save" className="min-h-11" onClick={() => void guardar(dia)} disabled={enviando || !valido}>
            {enviando ? "Guardando…" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        <Campo label="Día" hint="Lo que había en el depósito ese día es lo que se compara con lo que hay hoy.">
          <Input type="date" value={dia} max={c.hoy} onChange={(e) => setDia(e.target.value)} />
        </Campo>
        <Campo label="Plata que ya había al abrir ese día" hint="El QR y el efectivo, con el cambio de la caja. Si empezaron de cero, 0.">
          <InputMonto value={plata} onChange={setPlata} placeholder="0,00" className="text-lg font-bold" />
        </Campo>
        {c.desdeElegido && (
          <button
            type="button"
            className="min-h-11 text-[13px] font-semibold text-primary-700 underline-offset-2 hover:underline"
            onClick={() => void guardar(null)}
            disabled={enviando}
          >
            Volver a contar desde la primera venta
          </button>
        )}
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}
