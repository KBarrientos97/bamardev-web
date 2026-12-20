import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Icon, type NombreIcono } from "../../components/Icon";
import { fmtMoney } from "../../lib/format";
import ClubEnPanel from "./club/ClubEnPanel";
import { useAccionesMesa } from "./acciones";
import { etiquetaPagoFijo, fmtCobrado, fmtHace, fmtTiempoFijo, horaDe } from "./calculo";
import { iconoDeTipo } from "./admin/tiposPredefinidos";
import { useDialogos } from "./dialogos";
import { conPromosVigentes } from "./promosHorario";
import { useBillar } from "./store";
import { CORTE_JORNADA_DEFECTO } from "../../lib/jornada";
import { useCoincideMedia } from "../../lib/useCoincideMedia";
import type { ItemConsumo, Pago } from "./tipos";
import { BotonB, Circulo, EstadoBadge, Fila, Nota, Rotulo } from "./ui";
import type { VistaMesa } from "./vista";
import { cronoDe, textoMetodo } from "./vista";

/**
 * Cuándo el panel del costado va apretado (20-dic): al costado (desde 1024 de
 * ancho, como `ancha` del tablero) y en una pantalla baja. En 1366×720 el pie
 * fijo (totales y seis botones) se comía casi todo el alto y de la cuenta se
 * veían el reloj y el "Inicio"; Kevin: "hacerlo un poquitito más pequeño, para
 * que pueda ver al menos un poco más esa información del costado". El mismo
 * corte de alto que el cobro del POS (`VENTANA_BAJA`): con 1920×1080 sobra
 * lugar y queda como siempre. La hoja del celular y la tablet no cambia.
 */
export const PANEL_BAJO = "(min-width: 1024px) and (max-height: 860px)";

/**
 * El panel de la mesa elegida (§7.1): a la derecha en pantallas anchas y como
 * hoja de abajo en tablet y celular (lo decide el tablero). Todo lo de la
 * cuenta está acá; la tarjeta es el resumen.
 */
export default function PanelMesa({ v, ahora, onCerrar }: { v: VistaMesa; ahora: number; onCerrar: () => void }) {
  const { mesa, tipo, estado, cuenta } = v;
  const { abrir } = useDialogos();
  const navigate = useNavigate();
  const acciones = useAccionesMesa()(v);
  const accion = (clave: string) => acciones.find((a) => a.clave === clave);
  const bajo = useCoincideMedia(PANEL_BAJO);
  const botonRedondo = `flex ${bajo ? "h-9 w-9" : "h-10 w-10"} items-center justify-center rounded-full text-texto-2 ring-1 ring-inset ring-borde hover:bg-muted`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className={`flex shrink-0 items-center gap-3 border-b border-borde px-5 ${bajo ? "py-2.5" : "py-4"}`}>
        <Circulo icono={iconoDeTipo(mesa.tipo)} size={bajo ? 36 : undefined} />
        <div className="min-w-0 flex-1">
          {/* Apretado, el estado va al lado del nombre: un renglón menos. */}
          <div className={bajo ? "flex min-w-0 items-center gap-2" : undefined}>
            <h2 className="truncate text-[17px] font-bold text-texto">
              Mesa {mesa.id} · {tipo.nombre}
            </h2>
            {bajo && <EstadoBadge estado={estado} className="shrink-0" />}
          </div>
          {mesa.alias && <p className="truncate text-[12px] font-semibold text-texto-2">{mesa.alias}</p>}
          {!bajo && <EstadoBadge estado={estado} className="mt-1" />}
        </div>
        <button
          type="button"
          onClick={() => abrir({ tipo: "historial", mesaId: mesa.id })}
          aria-label={`Historial de la Mesa ${mesa.id}`}
          title="Historial de la mesa"
          className={botonRedondo}
        >
          <Icon name="clock" size={18} />
        </button>
        <button type="button" onClick={onCerrar} aria-label="Cerrar el panel" className={botonRedondo}>
          <Icon name="close" size={18} />
        </button>
      </header>

      <div className={`min-h-0 flex-1 overflow-y-auto px-5 ${bajo ? "space-y-4 py-3" : "space-y-5 py-4"}`}>
        {cuenta && mesa.sesion ? (
          <CuentaAbierta v={v} ahora={ahora} bajo={bajo} />
        ) : estado === "libre" ? (
          <>
            <Nota icono="checkCirculo">
              <b>Mesa libre</b> hace {fmtHace(ahora - (mesa.libreDesde ?? ahora))}. Al abrirla arranca el cronómetro.
            </Nota>
            <TarjetaTarifa v={v} />
          </>
        ) : estado === "reservada" && mesa.reserva ? (
          <>
            <Nota tono="azul" icono="calendar">
              {/* Sin punto después de la hora: ya termina en "p. m." y quedaba
                  "p. m.." (prueba profunda, 18-oct; lo mismo que en Corregir inicio). */}
              Reservada para <b>{mesa.reserva.nombre}</b> a las {horaDe(mesa.reserva.hora)}
            </Nota>
            <TarjetaTarifa v={v} />
          </>
        ) : (
          <Nota tono="gris" icono="llave">
            Fuera de servicio{mesa.fueraMotivo ? `: ${mesa.fueraMotivo}` : ""}. No aparece para abrir hasta que vuelva.
          </Nota>
        )}
      </div>

      {/* En el celular el pie se compacta (Total y Saldo en una fila, botones en
          3 columnas): con 300 px de pie, a 360x740 el contenido que scrollea
          quedaba en ~200 px y sólo se veía el cronómetro; consumos, club y
          pagos había que buscarlos por una ventana chica. Desde `sm` no cambia.
          En una compu baja (`bajo`, 20-dic) se aprieta también: ver `PANEL_BAJO`. */}
      <footer
        className={`shrink-0 border-t border-borde px-5 ${
          bajo
            ? "space-y-2 py-2.5"
            : "space-y-3 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] max-sm:space-y-1.5 max-sm:py-2 max-sm:pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        }`}
      >
        {cuenta ? (
          <>
            {bajo ? (
              // Apretado, Total y Saldo en un renglón: el desglose (tiempo,
              // consumos y pagos) ya está arriba, como en el celular.
              <div className="flex items-baseline justify-between gap-4 text-[13px]">
                <span className="flex items-baseline gap-2">
                  <span className="font-bold uppercase text-texto">Total</span>
                  <span className="text-lg font-extrabold tabular-nums text-primary-700">{fmtMoney(cuenta.total)}</span>
                </span>
                <span className="flex items-baseline gap-2">
                  <span className="font-bold uppercase text-amber-800">Saldo</span>
                  <span className="text-lg font-extrabold tabular-nums text-amber-800">{fmtMoney(cuenta.saldo)}</span>
                </span>
              </div>
            ) : (
              <div className="space-y-1 text-[13px] max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-3 max-sm:space-y-0">
                {/* En el celular la hoja es baja: el desglose ya está arriba, en el bloque del tiempo y en las listas. */}
                <div className="hidden space-y-1 sm:block">
                  <Fila etiqueta="Tiempo" valor={fmtMoney(cuenta.tiempoBs)} />
                  <Fila etiqueta="Consumos" valor={fmtMoney(cuenta.consumosBs)} />
                </div>
                <div className="flex items-baseline justify-between max-sm:gap-2 sm:pt-1">
                  <span className="text-[15px] font-bold uppercase text-texto">Total</span>
                  <span className="text-xl font-extrabold tabular-nums text-primary-700">{fmtMoney(cuenta.total)}</span>
                </div>
                <div className="hidden sm:block">
                  <Fila etiqueta="PAGADO" valor={fmtMoney(cuenta.pagado)} />
                </div>
                <div className="flex items-baseline justify-between max-sm:gap-2">
                  <span className="font-bold uppercase text-amber-800">Saldo</span>
                  <span className="text-lg font-extrabold tabular-nums text-amber-800">{fmtMoney(cuenta.saldo)}</span>
                </div>
              </div>
            )}
            {/* 3 columnas en el celular (Consumo, Pagar, Dividir / Pausar, Cambiar mesa x2) y las 2 de siempre desde sm.
                Los botones achican relleno e ícono: con el de 16 px y px-4 "Registrar pago" no entraba en un tercio. */}
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-2 sm:gap-2 [&>button]:max-sm:gap-1.5 [&>button]:max-sm:px-2 [&>button]:max-sm:text-[13px]">
              <BotonB bajo={bajo} icono="plus" onClick={() => navigate(`/billar/consumo/${mesa.id}`)}>
                <span className="sm:hidden">Consumo</span>
                <span className="hidden sm:inline">Agregar consumo</span>
              </BotonB>
              <BotonB bajo={bajo} icono="billetera" disabled={cuenta.saldo <= 0} onClick={() => abrir({ tipo: "pago", mesaId: mesa.id })}>
                <span className="sm:hidden">Pagar</span>
                <span className="hidden sm:inline">Registrar pago</span>
              </BotonB>
              <BotonB bajo={bajo} icono="users" disabled={cuenta.saldo <= 0} onClick={() => abrir({ tipo: "dividir", mesaId: mesa.id })}>
                Dividir
              </BotonB>
              {estado === "pausada" ? (
                <BotonB bajo={bajo} variante="ambar" icono="play" onClick={() => accion("reanudar")?.hacer()}>
                  Reanudar
                </BotonB>
              ) : (
                <BotonB bajo={bajo} icono="pausa" onClick={() => abrir({ tipo: "pausar", mesaId: mesa.id })}>
                  Pausar
                </BotonB>
              )}
              <BotonB bajo={bajo} icono="swap" className="col-span-2" onClick={() => abrir({ tipo: "cambiar", mesaId: mesa.id })}>
                Cambiar mesa
              </BotonB>
            </div>
            <BotonB
              variante="verde"
              grande
              bajo={bajo}
              icono="check"
              className="w-full max-sm:min-h-11"
              onClick={() => navigate(`/billar/cerrar/${mesa.id}`)}
            >
              Finalizar mesa
            </BotonB>
          </>
        ) : estado === "fuera" ? (
          <BotonB variante="verde" grande icono="check" className="w-full" onClick={() => accion("volver")?.hacer()}>
            Volver a servicio
          </BotonB>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              {estado === "libre" ? (
                <>
                  <BotonB icono="calendar" onClick={() => accion("reservar")?.hacer()}>
                    Reservar
                  </BotonB>
                  <BotonB icono="llave" onClick={() => accion("fuera")?.hacer()}>
                    Fuera de servicio
                  </BotonB>
                </>
              ) : (
                <BotonB icono="x" className="col-span-2" onClick={() => accion("cancelar")?.hacer()}>
                  Cancelar reserva
                </BotonB>
              )}
            </div>
            <BotonB
              variante="verde"
              grande
              icono={estado === "libre" ? "play" : "arrowRight"}
              className="w-full"
              onClick={() => abrir({ tipo: "abrir", mesaId: mesa.id })}
            >
              {estado === "libre" ? "Abrir mesa" : "Llegó · Abrir"}
            </BotonB>
          </>
        )}
      </footer>
    </div>
  );
}

/** Tarifa, regla y paquetes de la mesa: lo que el cajero le dice al cliente. */
function TarjetaTarifa({ v }: { v: VistaMesa }) {
  const e = useBillar();
  const t = v.tipo;
  // Sólo las de horario que valen ahora: lo que el cajero le dice al cliente es lo que se cobra si abre ya.
  const promos = conPromosVigentes(t, new Date(), e.ajustesNegocio.horaCorteMin ?? CORTE_JORNADA_DEFECTO).promos.filter(
    (p) => p.activa,
  );
  return (
    <div className="space-y-1.5 rounded-xl border border-borde bg-muted px-4 py-3 text-[13px]">
      <Fila etiqueta="Tarifa" valor={`${fmtMoney(t.tarifa)}/h`} />
      <Fila etiqueta="Regla" valor={`cada ${t.fraccion} min · mín. ${t.minimo} min · ${t.tolerancia} min tolerancia`} />
      <Fila etiqueta="Tiempo fijo" valor={t.paquetes.map((p) => `${fmtTiempoFijo(p.min)} ${fmtMoney(p.precio)}`).join(" · ")} />
      {promos.map((p) => (
        <Fila key={p.id} etiqueta={<span className="text-primary-700">{p.nombre}</span>} valor={<span className="text-primary-700">−{p.pct} % en el tiempo</span>} />
      ))}
    </div>
  );
}

function CuentaAbierta({ v, ahora, bajo }: { v: VistaMesa; ahora: number; bajo: boolean }) {
  const { mesa, tipo, estado } = v;
  const s = mesa.sesion!;
  const c = v.cuenta!;
  const { abrir } = useDialogos();
  const bloque = {
    juego: "border-primary-200 bg-primary-50",
    vence: "border-amber-200 bg-amber-50",
    cumplido: "border-rose-200 bg-rose-50",
    pausada: "border-slate-200 bg-slate-50",
  }[estado as "juego" | "vence" | "cumplido" | "pausada"];
  const fijo = s.prepago;
  const rotulo = !fijo ? "Tiempo jugado" : (c.restante ?? 0) > 0 ? "Tiempo restante" : "Tiempo cumplido · excedente";
  const termina = fijo && !s.pausedAt && c.restante !== null ? ahora + c.restante * 1000 : null;

  return (
    <>
      <section className={`rounded-2xl border px-4 ${bajo ? "py-2.5" : "py-3.5"} ${bloque}`}>
        <Rotulo
          icono={fijo ? "relojArena" : "clock"}
          extra={
            fijo ? (
              <button
                type="button"
                onClick={() => abrir({ tipo: "extender", mesaId: mesa.id })}
                className="rounded-full bg-white px-3 py-1 text-[12px] font-bold normal-case tracking-normal text-amber-800 ring-1 ring-inset ring-amber-300 hover:bg-amber-100"
              >
                + Extender
              </button>
            ) : undefined
          }
        >
          {rotulo}
        </Rotulo>
        <p className={`mt-1 ${bajo ? "text-[28px]" : "text-[34px]"} font-extrabold leading-tight tracking-tight tabular-nums ${estado === "pausada" ? "text-slate-400" : estado === "cumplido" ? "text-rose-700" : estado === "vence" ? "text-amber-800" : "text-texto"}`}>
          {cronoDe(v)}
        </p>
        <div className={`${bajo ? "mt-1.5" : "mt-2"} space-y-1 text-[13px]`}>
          <Fila
            etiqueta="Inicio"
            valor={
              <span className="inline-flex items-center gap-2">
                {horaDe(s.start)}
                <button
                  type="button"
                  onClick={() => abrir({ tipo: "editarInicio", mesaId: mesa.id })}
                  className="text-[12px] font-semibold text-texto-3 underline-offset-2 hover:text-texto hover:underline"
                >
                  Corregir
                </button>
              </span>
            }
          />
          <Fila etiqueta="Tarifa" valor={`${fmtMoney(tipo.tarifa)}/h · cada ${tipo.fraccion} min`} />
          {fijo ? (
            <>
              <Fila
                etiqueta="Tiempo fijo"
                valor={`${fmtTiempoFijo(fijo.min)} · ${fmtMoney(fijo.precio)} · ${etiquetaPagoFijo(s)}`}
              />
              {termina && <Fila etiqueta="Termina" valor={horaDe(termina)} />}
              {c.excedenteMin > 0 && (
                <Fila etiqueta="Excedente" valor={`${fmtCobrado(c.excedenteMin)} → ${fmtMoney(c.excedenteBs)}`} />
              )}
              {(c.restante ?? 1) <= 0 && c.nextSecs !== null && (
                <Fila etiqueta="Siguiente tramo" valor={`a la ${fmtCobrado(Math.floor(c.nextSecs / 60))} → ${fmtMoney(c.nextBs ?? 0)}`} />
              )}
            </>
          ) : (
            <>
              <Fila etiqueta="Tiempo cobrado" valor={`${fmtCobrado(c.cobradoMin)} → ${fmtMoney(c.tiempoBs)}`} />
              {/* El tiempo de arriba (y el del tramo siguiente) ya viene con la
                  promo. Decía "−Bs 6" como si faltara restarlo: el cajero le
                  decía 48 al cliente y el cierre cobraba 54. */}
              {c.promo && (
                <Fila
                  etiqueta={<span className="font-semibold text-primary-700">{c.promo.nombre}</span>}
                  valor={
                    <span className="text-primary-700">
                      −{c.promo.pct} % · ya descontado {fmtMoney(c.promo.descuento)}
                    </span>
                  }
                />
              )}
              {s.prev && (
                <Fila etiqueta="Traído de otra mesa" valor={`${fmtCobrado(s.prev.min)} → ${fmtMoney(s.prev.bs)}`} />
              )}
              {c.nextSecs !== null && !s.pausedAt && (
                <Fila etiqueta="Siguiente tramo" valor={`a la ${fmtCobrado(Math.floor(c.nextSecs / 60))} → ${fmtMoney(c.nextBs ?? 0)}`} />
              )}
            </>
          )}
          {s.pausedAt && (
            <Fila etiqueta="En pausa" valor={`desde ${horaDe(s.pausaDesde ?? s.pausedAt)} · ${s.pauseMotivo ?? ""}`} />
          )}
        </div>
      </section>

      {(s.cliente || (s.garantia && s.garantia !== "Ninguna") || s.nota) && (
        <section className="space-y-1 rounded-xl border border-borde px-4 py-3 text-[13px]">
          {s.cliente && <Fila etiqueta="Cliente" valor={s.cliente} />}
          {s.garantia && s.garantia !== "Ninguna" && <Fila etiqueta="Garantía" valor={s.garantia} />}
          {s.nota && <Fila etiqueta="Nota" valor={s.nota} />}
        </section>
      )}

      <ClubEnPanel mesa={mesa} />

      <ListaConsumos
        consumos={s.consumos}
        total={c.consumosBs}
        onAnular={(itemId) => abrir({ tipo: "anularConsumo", mesaId: mesa.id, itemId })}
        onPasar={(itemId) => abrir({ tipo: "moverConsumo", mesaId: mesa.id, itemId })}
      />

      <ListaPagos pagos={s.pagos} total={c.pagado} />

      {/* Sólo en los primeros 5 minutos desde que se abrió y sin consumos: después,
          o si ya consumieron, no es un error y se cobra (`v.anulable`). */}
      {v.anulable && (
        <button
          type="button"
          onClick={() => abrir({ tipo: "anularMesa", mesaId: mesa.id })}
          className="flex min-h-10 items-center gap-1.5 text-[13px] font-semibold text-rose-700 hover:underline"
        >
          <Icon name="trash" size={15} />
          Anular mesa (se abrió por error)
        </button>
      )}
    </>
  );
}

/** Lo cargado a la cuenta, con el tacho para anular (pide PIN). La usan la mesa y la cuenta abierta. */
export function ListaConsumos({
  consumos,
  total,
  onAnular,
  onPasar,
}: {
  consumos: ItemConsumo[];
  total: number;
  onAnular: (itemId: string) => void;
  /** Pasar el consumo a otra mesa o cuenta (sin PIN: la plata no cambia, sólo de quién es). */
  onPasar?: (itemId: string) => void;
}) {
  return (
    <section>
      <Rotulo icono="cart" extra={fmtMoney(total)}>
        Consumos
      </Rotulo>
      {consumos.length === 0 ? (
        <p className="mt-2 text-[13px] text-texto-3">Sin consumos todavía.</p>
      ) : (
        <ul className="mt-2 divide-y divide-borde-soft">
          {consumos.map((it) => (
            <li key={it.id} className={`group flex items-center gap-3 py-2.5 ${it.anulado ? "opacity-50" : ""}`}>
              <span className="flex h-7 min-w-7 items-center justify-center rounded-lg bg-slate-100 px-1 text-[12px] font-bold text-texto-2">
                {it.cant}×
              </span>
              <div className="min-w-0 flex-1">
                <p className={`truncate text-[13px] font-semibold text-texto ${it.anulado ? "line-through" : ""}`}>
                  {it.nombre}
                </p>
                <p className="text-[11px] text-texto-3">
                  {fmtMoney(it.precio)} c/u · {horaDe(it.hora)}
                  {it.anulado && " · anulado"}
                </p>
              </div>
              <span className="text-[13px] font-bold tabular-nums text-texto">{fmtMoney(it.precio * it.cant)}</span>
              {!it.anulado && onPasar && (
                <button
                  type="button"
                  onClick={() => onPasar(it.id)}
                  aria-label={`Pasar ${it.nombre} a otra mesa o cuenta`}
                  title="Pasar a otra mesa o cuenta"
                  className="flex h-9 min-w-9 shrink-0 items-center justify-center gap-1 rounded-full px-2 text-[12px] font-semibold text-texto-3 hover:bg-primary-50 hover:text-primary-700"
                >
                  <Icon name="arrowRight" size={14} />
                  <span className="hidden sm:inline">Pasar</span>
                </button>
              )}
              {!it.anulado && (
                <button
                  type="button"
                  onClick={() => onAnular(it.id)}
                  aria-label={`Anular ${it.nombre}`}
                  title="Anular (pide PIN)"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-texto-4 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Icon name="trash" size={15} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Lo cobrado antes de cerrar (tiempo fijo, adelantos, cobros parciales). */
export function ListaPagos({ pagos, total }: { pagos: Pago[]; total: number }) {
  return (
    <section>
      <Rotulo icono="billetera" extra={fmtMoney(total)}>
        Pagos
      </Rotulo>
      {pagos.length === 0 ? (
        <p className="mt-2 text-[13px] text-texto-3">Sin pagos todavía.</p>
      ) : (
        <ul className="mt-2 divide-y divide-borde-soft">
          {pagos.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2.5">
              <IconoPago metodo={p.metodo} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-texto">
                  {/* Dividir la cuenta: de quién es esta plata («Adelanto · Juan»). */}
                  {p.pagador ? `${p.nota ?? "Pago"} · ${p.pagador}` : (p.nota ?? "Pago")}
                </p>
                <p className="text-[11px] text-texto-3">
                  {textoMetodo(p)} · {horaDe(p.hora)}
                </p>
              </div>
              <span className="text-[13px] font-bold tabular-nums text-texto">{fmtMoney(p.monto)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const ICONO_PAGO: Record<string, NombreIcono> = { Efectivo: "coins", QR: "qr", Mixto: "billetera", Fiado: "fileText" };

function IconoPago({ metodo }: { metodo: string }): ReactNode {
  return (
    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
      <Icon name={ICONO_PAGO[metodo] ?? "coins"} size={15} />
    </span>
  );
}
