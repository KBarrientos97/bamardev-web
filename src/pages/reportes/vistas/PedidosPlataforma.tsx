import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Icon } from "../../../components/Icon";
import { AvisoOk, Boton, useAviso } from "../../../components/ui";
import { api } from "../../../lib/api";
import { fmtCantidad, fmtMoney } from "../../../lib/format";
import { plataformasQueVe, puedeAnularPedidos } from "../../../lib/pedidosPlataforma/acceso";
import {
  NOMBRE_PLATAFORMA,
  PERIODO_MAS_VIEJO,
  type PedidoPlataforma,
  type Plataforma,
  type ReportePedidosPlataforma,
  descuentoDelPedido,
  observacionesDelPedido,
  subtotalDelPedido,
} from "../../../lib/pedidosPlataforma/tipos";
import { tienePermiso } from "../../../lib/permisos";
import { useApi } from "../../../lib/useApi";
import { useAuth } from "../../../store/AuthContext";
import { useReporte } from "../contexto";
import { plural } from "../formato";
import type { ReactNode } from "react";
import { bajarPdf } from "../../../lib/pdf/tablaPdf";
import { Cargador, Chip, FilaLista, KpiR, Lista, Nota, Segmentos } from "../ui";
import DialogoAnularPedido from "./DialogoAnularPedido";
import {
  descuentosDelReporte,
  diaCorto,
  horaDelPedido,
  lineasDelPedido,
  nombreDelPdf,
  pedidosPorDia,
  textoAnulado,
  textoAnulados,
  textoCantidadPorPrecio,
  textoDelPeriodo,
  textoDescuentos,
  tituloDelPedido,
} from "./PedidosPlataforma.datos";
import { documentoPedidosPlataforma } from "./PedidosPlataforma.pdf";
import ResumenPedidosImpreso from "./ResumenPedidosImpreso";

/**
 * Yango / PedidosYa: los pedidos que se tomaron en el punto de venta y que la
 * app de delivery paga después, por período de liquidación
 * (PLAN-PEDIDOS-PLATAFORMA §5 y §6).
 *
 * No son ventas: no están en Ventas ni en el cierre de caja. Esto es para
 * cuadrar lo que paga cada app: PedidosYa los jueves (de jueves a miércoles) y
 * Yango los lunes y viernes (viernes a domingo, lunes a jueves). Los períodos
 * los arma el backend; acá se navega con ← y → (0 = el que corre, -1 = el
 * anterior…) y NO se calculan fechas. Por eso Reportes no dibuja arriba su
 * barra de período para esta ficha (`periodoPropio`).
 *
 * La sucursal sale del selector de arriba (la organización con 2+ locales); un
 * usuario de una sede ve sólo la suya, como lo decide el backend.
 */
export default function PedidosPlataforma() {
  const { negocio, usuario } = useAuth();
  const { rango } = useReporte();
  const disponibles = plataformasQueVe(negocio?.features, usuario);
  const [elegida, setElegida] = useState<Plataforma | null>(null);
  // Si la elegida ya no está entre las que ve (le apagaron la feature), se pasa a la primera.
  const plataforma = elegida && disponibles.includes(elegida) ? elegida : (disponibles[0] ?? null);
  const [periodo, setPeriodo] = useState(0);
  const [anulando, setAnulando] = useState<PedidoPlataforma | null>(null);
  const [aviso, setAviso] = useAviso();
  const [impresoEn, setImpresoEn] = useState<Date | null>(null);
  const almacenId = rango.sucursalId ?? null;

  const datos = useApi(
    () =>
      plataforma
        ? api.reportePedidosPlataforma({ plataforma, periodo, almacenId })
        : new Promise<never>(() => {}),
    [plataforma, periodo, almacenId],
    // Al cambiar de plataforma se descarta lo de la anterior: si no, un instante se
    // veía «Total de PedidosYa» con los pedidos de Yango, atenuados.
    { clave: plataforma },
  );

  // La hora que lleva el papel es la de mandar a imprimir, no la de abrir la
  // pantalla (igual que el libro de controlados). `flushSync` la deja en el
  // DOM antes de que el navegador arme la vista previa.
  const imprimir = () => {
    flushSync(() => setImpresoEn(new Date()));
    window.print();
  };
  useEffect(() => {
    const sellar = () => flushSync(() => setImpresoEn(new Date()));
    window.addEventListener("beforeprint", sellar);
    return () => window.removeEventListener("beforeprint", sellar);
  }, []);

  if (!plataforma) {
    return (
      <div className="card p-6 text-center text-[14px] text-texto-3">
        Tu negocio no tiene pedidos de Yango ni de PedidosYa activados.
      </div>
    );
  }
  const nombre = NOMBRE_PLATAFORMA[plataforma];
  const pideUsuario = !tienePermiso(usuario, "autorizar.pin");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {disponibles.length > 1 ? (
          <Segmentos
            valor={plataforma}
            opciones={disponibles.map((p) => [p, NOMBRE_PLATAFORMA[p]] as const)}
            onChange={(p) => {
              setElegida(p);
              // Cada plataforma tiene sus propios cortes: no se arrastra el índice.
              setPeriodo(0);
            }}
          />
        ) : (
          <span className="text-[15px] font-bold text-texto">{nombre}</span>
        )}
      </div>

      {/* En el celular el período es lo que importa y tiene que leerse entero: va en
          su propia fila entre las flechas (el texto baja de renglón en vez de cortarse
          con «…») y «Imprimir resumen» queda abajo. Desde `sm`, todo en una fila. */}
      <section className="card px-3.5 py-3 sm:flex sm:items-center sm:gap-3" aria-label="Período de liquidación">
        <div className="flex min-w-0 items-center gap-3 sm:flex-1">
        <button
          type="button"
          onClick={() => setPeriodo((p) => Math.max(PERIODO_MAS_VIEJO, p - 1))}
          disabled={periodo <= PERIODO_MAS_VIEJO}
          aria-label="Período anterior"
          title="Período anterior"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-borde bg-white text-texto-2 transition-colors hover:bg-muted disabled:opacity-40"
        >
          <Icon name="arrowLeft" size={18} />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <p className="break-words text-[16px] font-extrabold leading-tight text-texto">
            {datos.datos?.periodo.etiqueta ?? "Cargando período…"}
          </p>
          <p className="mt-0.5 break-words text-[12.5px] leading-snug text-texto-3">
            {datos.datos ? textoDelPeriodo(datos.datos.periodo) : " "}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPeriodo((p) => Math.min(0, p + 1))}
          disabled={periodo >= 0}
          aria-label="Período siguiente"
          title="Período siguiente"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-borde bg-white text-texto-2 transition-colors hover:bg-muted disabled:opacity-40"
        >
          <Icon name="arrowRight" size={18} />
        </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 sm:mt-0">
          <Boton
            variante="ghost"
            icono="printer"
            onClick={imprimir}
            disabled={!datos.datos}
            className="min-w-0 flex-1 sm:flex-none"
          >
            Imprimir resumen
          </Boton>
          {/* Kevin, 8-dic: «descargar por PDF, así como imprimirlo». */}
          <BotonPdf
            disabled={!datos.datos}
            nombre={datos.datos ? nombreDelPdf(plataforma, datos.datos.periodo) : "pedidos.pdf"}
            armar={() =>
              documentoPedidosPlataforma(datos.datos!, {
                negocio: negocio?.nombre,
                sucursal: sucursalDe(datos.datos!, almacenId),
                pagaEl: diaCorto(datos.datos!.periodo.pagaEl),
              })
            }
          />
        </div>
      </section>

      <AvisoOk>{aviso}</AvisoOk>

      <Cargador estado={datos}>
        {(r) => (
          <>
            <div className="grid grid-cols-2 gap-3">
              <KpiR etiqueta="Pedidos" valor={fmtCantidad(r.cantidad)} icono="bolsa" />
              <KpiR
                // «Total» a secas: la plataforma ya está elegida arriba, y «Total de PedidosYa»
                // se cortaba con «…» en una tarjeta de 320 px.
                etiqueta="Total"
                // Neto: lo que paga la app, con sus descuentos ya restados (19-nov).
                valor={fmtMoney(r.total)}
                tono="marca"
                icono="dollar"
                pie={pieDelTotal(textoDescuentos(r), textoAnulados(r.anulados))}
              />
            </div>

            {r.cantidad === 0 && r.anulados.cantidad === 0 && (
              <Nota>No hay pedidos de {nombre} en este período.</Nota>
            )}

            <Bloque titulo="Por día">
              <Lista>
                {r.porDia.map((d) => (
                  <FilaLista
                    key={d.fecha}
                    titulo={diaCorto(d.fecha)}
                    linea={plural(d.cantidad, "pedido", "pedidos")}
                    valor={fmtMoney(d.total)}
                    tonoValor={d.cantidad === 0 ? "apagado" : "normal"}
                  />
                ))}
              </Lista>
            </Bloque>

            {r.porProducto.length > 0 && (
              <Bloque titulo="Por producto">
                <Lista>
                  {r.porProducto.map((p) => (
                    <FilaLista
                      key={p.productoId ?? p.nombre}
                      titulo={p.nombre}
                      linea={`${fmtCantidad(p.cantidad)} ${p.cantidad === 1 ? "unidad" : "unidades"}`}
                      valor={fmtMoney(p.total)}
                      ajustar
                    />
                  ))}
                  {/* Los productos van al precio de la app; lo que descontó cierra la
                      lista (22-nov), como en «Productos vendidos»: productos − esto = Total. */}
                  {descuentosDelReporte(r) > 0 && (
                    <FilaLista
                      titulo={<span className="font-semibold text-texto-2">Descuentos</span>}
                      linea="Lo que descontó la app: el Total ya lo resta"
                      valor={`−${fmtMoney(descuentosDelReporte(r))}`}
                      ajustar
                    />
                  )}
                </Lista>
              </Bloque>
            )}

            {r.porSucursal.length > 1 && (
              <Bloque titulo="Por sucursal">
                <Lista>
                  {r.porSucursal.map((s) => (
                    <FilaLista
                      key={s.almacenId}
                      titulo={s.nombre}
                      linea={plural(s.cantidad, "pedido", "pedidos")}
                      valor={fmtMoney(s.total)}
                    />
                  ))}
                </Lista>
              </Bloque>
            )}

            {r.pedidos.length > 0 && (
              <Bloque
                titulo="Pedidos por día"
                subtitulo="Cada pedido con lo que llevó, su descuento y lo que paga la app. Con el N° de la app, para cruzarlos con su liquidación."
              >
                <div className="space-y-4">
                  {pedidosPorDia(r.pedidos).map((dia) => (
                    <div key={dia.fecha}>
                      {/* El número de la derecha es el neto sin anulados: el mismo de «Por día». */}
                      <div className="mb-1.5 flex items-baseline justify-between gap-3 px-1">
                        <span className="text-[14px] font-extrabold text-texto">{diaCorto(dia.fecha)}</span>
                        <span className="text-right text-[13px] font-bold tabular-nums text-texto-2">
                          {plural(dia.cantidad, "pedido", "pedidos")} · {fmtMoney(dia.total)}
                        </span>
                      </div>
                      <Lista>
                        {dia.pedidos.map((p) => (
                          <FilaPedido
                            key={p.id}
                            p={p}
                            conSucursal={r.porSucursal.length > 1}
                            onAnular={puedeAnularPedidos(usuario) && !p.anuladoEn ? () => setAnulando(p) : undefined}
                          />
                        ))}
                      </Lista>
                    </div>
                  ))}
                </div>
              </Bloque>
            )}

            <ResumenPedidosImpreso
              reporte={r}
              negocio={negocio?.nombre ?? ""}
              sucursal={sucursalDe(r, almacenId) ?? ""}
              impresoPor={usuario?.nombre ?? usuario?.username ?? ""}
              impresoEn={impresoEn ?? new Date()}
            />
          </>
        )}
      </Cargador>

      {anulando && (
        <DialogoAnularPedido
          pedido={anulando}
          pideUsuario={pideUsuario}
          onClose={() => setAnulando(null)}
          onAnulado={() => {
            const n = anulando.codigoExterno ? ` ${anulando.codigoExterno}` : "";
            setAnulando(null);
            setAviso(`Pedido${n} anulado. El stock volvió a la sucursal.`);
            datos.recargar();
          }}
        />
      )}
    </div>
  );
}

/**
 * La tarjeta de un pedido (Kevin, 8-dic): el N° de la app, quién y cuándo, cada
 * producto con su precio, el descuento de ESTE pedido y lo que paga la app por
 * él. Un pedido anulado va todo tachado, menos el motivo, y no suma en el día.
 */
function FilaPedido({
  p,
  conSucursal,
  onAnular,
}: {
  p: PedidoPlataforma;
  conSucursal: boolean;
  onAnular?: () => void;
}) {
  const anulado = !!p.anuladoEn;
  const tachar = anulado ? " line-through" : "";
  const descuento = descuentoDelPedido(p);
  const obs = observacionesDelPedido(p);
  return (
    <div className="px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className={`break-all text-[14.5px] font-bold text-texto${tachar}`}>{tituloDelPedido(p)}</span>
        {anulado && <Chip tono="rojo">Anulado</Chip>}
        {/* Discreto: salió sin respaldo en el inventario (ya no había stock cargado). */}
        {p.sinStock && !anulado && (
          <span className="text-[11.5px] font-semibold text-amber-700" title="Alguna línea dejó el stock en negativo">
            sin stock
          </span>
        )}
      </div>
      <p className={`mt-0.5 text-[12.5px] text-texto-3${tachar}`}>
        {[horaDelPedido(p.fecha), conSucursal ? p.almacen.nombre : null, p.usuario?.nombre ?? null]
          .filter(Boolean)
          .join(" · ")}
      </p>

      <ul className="mt-2 space-y-1.5">
        {lineasDelPedido(p).map((l, i) => (
          <li key={i} className={`flex items-start justify-between gap-3${l.agregado ? " pl-4" : ""}`}>
            <div className="min-w-0">
              <p className={`break-words text-[13.5px] leading-snug text-texto${tachar}`}>
                {l.agregado ? "+ " : ""}
                {l.nombre}
              </p>
              <p className={`text-[12px] tabular-nums text-texto-3${tachar}`}>{textoCantidadPorPrecio(l)}</p>
            </div>
            <span className={`shrink-0 text-[13.5px] font-semibold tabular-nums text-texto${tachar}`}>
              {fmtMoney(l.subtotal)}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-2.5 space-y-0.5 border-t border-borde-soft pt-2 text-[13px]">
        {descuento > 0 && (
          <>
            <FilaMonto etiqueta="Subtotal" valor={fmtMoney(subtotalDelPedido(p))} tachar={anulado} />
            <FilaMonto etiqueta="Descuento" valor={`−${fmtMoney(descuento)}`} tachar={anulado} />
          </>
        )}
        <FilaMonto etiqueta="Total" valor={fmtMoney(p.total)} tachar={anulado} fuerte />
      </div>

      {obs && <p className={`mt-2 break-words text-[12.5px] text-texto-3${tachar}`}>Obs.: {obs}</p>}
      {anulado && <p className="mt-1.5 break-words text-[12.5px] font-semibold text-danger-text">{textoAnulado(p)}</p>}
      {onAnular && (
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            onClick={onAnular}
            aria-label={`Anular el pedido ${p.codigoExterno ?? `#${p.id}`}`}
            className="rounded-lg border border-borde px-2.5 py-1 text-xs font-semibold text-danger-text hover:bg-danger-bg"
          >
            Anular
          </button>
        </div>
      )}
    </div>
  );
}

function FilaMonto({ etiqueta, valor, tachar, fuerte = false }: { etiqueta: string; valor: string; tachar: boolean; fuerte?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${fuerte ? "text-[14.5px] font-extrabold text-texto" : "text-texto-2"}`}>
      <span>{etiqueta}</span>
      <span className={`tabular-nums${tachar ? " line-through" : ""}`}>{valor}</span>
    </div>
  );
}

/** La sucursal que filtra el selector de arriba, por nombre; null si son todas. */
function sucursalDe(r: ReportePedidosPlataforma, almacenId: number | null): string | null {
  return almacenId != null ? (r.porSucursal.find((s) => s.almacenId === almacenId)?.nombre ?? "") : null;
}

/**
 * «Descargar PDF» (Kevin, 8-dic): el mismo papel que manda la app. Un toque a
 * la vez, porque armarlo tarda un instante y un segundo toque lo bajaba dos
 * veces; si falla, se dice (no queda un botón que no hace nada).
 */
function BotonPdf({
  nombre,
  armar,
  disabled,
}: {
  nombre: string;
  armar: () => Parameters<typeof bajarPdf>[1];
  disabled: boolean;
}) {
  const [armando, setArmando] = useState(false);
  const [error, setError] = useState(false);
  const enCurso = useRef(false);
  async function descargar() {
    if (enCurso.current) return;
    enCurso.current = true;
    setArmando(true);
    setError(false);
    try {
      await bajarPdf(nombre, armar());
    } catch {
      setError(true);
    } finally {
      enCurso.current = false;
      setArmando(false);
    }
  }
  return (
    <>
      <Boton variante="soft" icono="download" onClick={descargar} disabled={disabled || armando} className="min-w-0 flex-1 sm:flex-none">
        {armando ? "Armando el PDF…" : "Descargar PDF"}
      </Boton>
      {error && <p className="basis-full text-[12px] font-bold text-rose-700">No se pudo armar el PDF. Probá de nuevo.</p>}
    </>
  );
}

/**
 * Debajo del Total: cuánto descontaron las apps (si hubo) y, en su renglón,
 * los anulados que no suman. `undefined` si no hay ninguna de las dos, para
 * que la tarjeta no reserve el lugar del pie.
 */
function pieDelTotal(descuentos: string | null, anulados: string | null): ReactNode {
  if (!descuentos && !anulados) return undefined;
  return (
    <>
      {descuentos && <span className="block">{descuentos}</span>}
      {anulados && <span className="block">{anulados}</span>}
    </>
  );
}

/** Un bloque del reporte: su título arriba y la lista abajo. */
function Bloque({ titulo, subtitulo, children }: { titulo: string; subtitulo?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="px-1 text-[13px] font-bold uppercase tracking-wide text-texto-4">{titulo}</h3>
      {subtitulo && <p className="mb-2 px-1 text-[12px] text-texto-3">{subtitulo}</p>}
      {!subtitulo && <div className="mb-2" />}
      {children}
    </section>
  );
}
