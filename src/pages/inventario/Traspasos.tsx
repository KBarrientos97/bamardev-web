import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Buscador, Chips, EncabezadoPagina } from "../../components/filtros";
import { Icon } from "../../components/Icon";
import IconoProducto from "../../components/IconoProducto";
import {
  AvisoOk,
  Badge,
  Boton,
  Campo,
  Cargando,
  ErrorMsg,
  Input,
  Modal,
  Select,
  Vacio,
  useAviso,
} from "../../components/ui";
import { mensajeDe } from "../../lib/agenda/apiAgenda";
import { fmtCantidad, fmtFechaHora } from "../../lib/format";
import { claveNueva } from "../../lib/pasteleria/claves";
import {
  apiTraspasos,
  type ProductoTraspaso,
  type SucursalesTraspaso,
  type Traspaso,
} from "../../lib/traspasos/apiTraspasos";
import {
  acotar,
  conCantidad,
  conUnidad,
  productosALaVista,
  puntasIniciales,
  resumenElegido,
  sePuedeReponer,
  type Cantidades,
  type FiltroTraspaso,
} from "../../lib/traspasos/traspasos";
import { useApi } from "../../lib/useApi";
import { useAuth } from "../../store/AuthContext";

type Vista = "traspasar" | "historial";

/**
 * Inventario › Traspasos: mandar a otra sucursal los productos que allá faltan
 * (27-dic-2026, pedido de los rubros con agenda). Se elige de dónde salen y a
 * dónde van, se marca cuánto de cada uno y se confirma: el stock baja en una y
 * sube en la otra en el momento, sin un segundo paso de aprobación.
 *
 * Quien pertenece a una sucursal saca sólo de la suya; el dueño elige las dos.
 */
export default function Traspasos() {
  const sucursales = useApi(() => apiTraspasos.sucursales(), []);
  const [vista, setVista] = useState<Vista>("traspasar");

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      <EncabezadoPagina
        titulo="Traspasos"
        subtitulo="Mandá productos a otra sucursal: bajan en una y suben en la otra en el momento."
      />
      {sucursales.error ? (
        <ErrorMsg onReintentar={sucursales.recargar}>{sucursales.error}</ErrorMsg>
      ) : !sucursales.datos ? (
        <Cargando />
      ) : sucursales.datos.sucursales.length < 2 ? (
        <div className="card">
          <Vacio
            icono="truck"
            titulo="Hay una sola sucursal"
            texto="Cuando el negocio tenga otra sucursal activa, desde acá le vas a poder mandar productos."
          />
        </div>
      ) : (
        <>
          <Chips
            valor={vista}
            grande
            envolver
            opciones={[
              ["traspasar", "Traspasar"],
              ["historial", "Últimos traspasos"],
            ]}
            onChange={setVista}
          />
          {vista === "traspasar" ? <Armar sucursales={sucursales.datos} /> : <Historial />}
        </>
      )}
    </div>
  );
}

function Armar({ sucursales: s }: { sucursales: SucursalesTraspaso }) {
  const [params] = useSearchParams();
  const [puntas, setPuntas] = useState(() => puntasIniciales(s));
  const { origenId, destinoId } = puntas;
  const nombre = (id: number | null) => s.sucursales.find((x) => x.id === id)?.nombre ?? "";

  const lista = useApi(
    () =>
      origenId != null && destinoId != null
        ? apiTraspasos.productos(origenId, destinoId)
        : Promise.resolve(null),
    [origenId, destinoId],
    { clave: `${origenId}-${destinoId}` },
  );
  const productos = useMemo(() => lista.datos?.productos ?? [], [lista.datos]);
  const controla = lista.datos?.controlaStock ?? true;

  const [cantidades, setCantidades] = useState<Cantidades>({});
  // Desde el detalle de un artículo se llega con su nombre ya buscado.
  const [texto, setTexto] = useState(() => params.get("producto") ?? "");
  const [filtro, setFiltro] = useState<FiltroTraspaso | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  // La clave de ESTE traspaso. Se conserva aunque se cierre la confirmación y
  // se abra de nuevo: si la respuesta se perdió, el segundo intento devuelve el
  // que ya entró en vez de mover el stock otra vez. Cambia con lo que se manda.
  const [clave, setClave] = useState(claveNueva);
  const [aviso, mostrarAviso] = useAviso(9000);

  const faltan = productos.filter((p) => sePuedeReponer(p, controla)).length;
  // Si no falta nada, abrir en «Les falta» sería una pantalla vacía.
  const filtroActual: FiltroTraspaso = filtro ?? (faltan > 0 ? "faltan" : "todos");
  const visibles = productosALaVista(productos, {
    filtro: filtroActual,
    texto,
    cantidades,
    controlaStock: controla,
  });
  const resumen = resumenElegido(cantidades);

  // Otras puntas, otro stock: lo elegido ya no vale.
  const cambiarPuntas = (nuevas: { origenId: number | null; destinoId: number | null }) => {
    setPuntas(nuevas);
    setClave(claveNueva());
    setCantidades({});
    setFiltro(null);
  };
  const elegirOrigen = (id: number) => {
    const otras = s.sucursales.filter((x) => x.id !== id);
    cambiarPuntas({
      origenId: id,
      destinoId: destinoId !== id && destinoId != null ? destinoId : otras.length === 1 ? otras[0].id : null,
    });
  };

  const poner = (p: ProductoTraspaso, cantidad: number) => {
    setClave(claveNueva());
    setCantidades((c) => conCantidad(c, p.id, acotar(cantidad, p.stockOrigen, controla)));
  };

  return (
    <>
      <section className="card p-4">
        <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
          {s.origenFijo != null ? (
            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-texto-2">Sale de</p>
              <p className="rounded-xl bg-muted px-3.5 py-2.5 text-sm font-semibold text-texto">{nombre(origenId)}</p>
            </div>
          ) : (
            <Campo label="Sale de">
              <Select value={origenId ?? ""} onChange={(e) => elegirOrigen(Number(e.target.value))}>
                {s.sucursales.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nombre}
                  </option>
                ))}
              </Select>
            </Campo>
          )}
          {s.origenFijo == null ? (
            <button
              type="button"
              aria-label="Dar vuelta: que salga de la otra"
              title="Dar vuelta"
              disabled={destinoId == null}
              onClick={() => cambiarPuntas({ origenId: destinoId, destinoId: origenId })}
              className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-borde text-texto-2 transition-colors hover:bg-muted disabled:opacity-40 max-sm:rotate-90"
            >
              <Icon name="swap" size={18} />
            </button>
          ) : (
            <span className="mx-auto flex h-11 w-11 items-center justify-center text-texto-3 max-sm:h-6 max-sm:rotate-90">
              <Icon name="arrowRight" size={18} />
            </span>
          )}
          <Campo label="Va a">
            <Select
              value={destinoId ?? ""}
              onChange={(e) => cambiarPuntas({ origenId, destinoId: Number(e.target.value) || null })}
            >
              {destinoId == null && <option value="">Elegí la sucursal</option>}
              {s.sucursales
                .filter((x) => x.id !== origenId)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nombre}
                  </option>
                ))}
            </Select>
          </Campo>
        </div>
      </section>

      <AvisoOk>{aviso}</AvisoOk>

      {destinoId == null ? (
        <div className="card">
          <Vacio icono="truck" titulo="¿A qué sucursal van?" texto="Elegila arriba y te mostramos qué le falta." />
        </div>
      ) : lista.error ? (
        <ErrorMsg onReintentar={lista.recargar}>{lista.error}</ErrorMsg>
      ) : !lista.datos ? (
        <Cargando texto="Mirando el stock de las dos…" />
      ) : productos.length === 0 ? (
        <div className="card">
          <Vacio
            icono="box"
            titulo="No hay productos con stock"
            texto="Los servicios no se traspasan. Cargá tus productos en Inventario y van a aparecer acá."
          />
        </div>
      ) : (
        <>
          <div className="space-y-3">
            <Buscador valor={texto} onChange={setTexto} placeholder="Buscar un producto" />
            {!texto.trim() && (
              <Chips
                valor={filtroActual}
                grande
                envolver
                opciones={[
                  ["faltan", `Le falta a ${nombre(destinoId)} (${faltan})`],
                  ["todos", `Todos (${productos.length})`],
                ]}
                onChange={setFiltro}
              />
            )}
          </div>

          {visibles.length === 0 ? (
            <div className="card">
              {texto.trim() ? (
                <Vacio icono="search" titulo="Sin resultados" texto="Probá con otro nombre." />
              ) : (
                <Vacio
                  icono="check"
                  titulo={`${nombre(destinoId)} está al día`}
                  texto={`No le falta nada de lo que hay en ${nombre(origenId)}. En «Todos» podés mandarle igual.`}
                />
              )}
            </div>
          ) : (
            <ul className="grid gap-3 lg:grid-cols-2">
              {visibles.map((p) => (
                <FilaProducto
                  key={p.id}
                  producto={p}
                  origen={nombre(origenId)}
                  destino={nombre(destinoId)}
                  cantidad={cantidades[p.id] ?? 0}
                  controla={controla}
                  onCambiar={(n) => poner(p, n)}
                />
              ))}
            </ul>
          )}

          {resumen.productos > 0 && (
            <div className="sticky bottom-0 z-20 -mx-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-borde bg-white/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-texto">{resumen.texto}</p>
                <button
                  type="button"
                  onClick={() => setCantidades({})}
                  className="-ml-1 rounded-md px-1 py-1 text-[13px] font-semibold text-texto-3 hover:text-texto"
                >
                  Vaciar
                </button>
              </div>
              <Boton icono="truck" onClick={() => setConfirmando(true)}>
                Traspasar
              </Boton>
            </div>
          )}
        </>
      )}

      {confirmando && origenId != null && destinoId != null && (
        <ConfirmarTraspaso
          origen={{ id: origenId, nombre: nombre(origenId) }}
          destino={{ id: destinoId, nombre: nombre(destinoId) }}
          lineas={productos.filter((p) => cantidades[p.id] > 0).map((p) => ({ producto: p, cantidad: cantidades[p.id] }))}
          clave={clave}
          onClose={() => setConfirmando(false)}
          onHecho={(t) => {
            setConfirmando(false);
            setClave(claveNueva());
            setCantidades({});
            setTexto("");
            mostrarAviso(
              `Listo: ${t.lineas.length === 1 ? `«${t.lineas[0].nombre}» pasó` : `${t.lineas.length} productos pasaron`} de ${t.origen.nombre} a ${t.destino?.nombre ?? nombre(destinoId)}.`,
            );
            lista.recargar();
          }}
        />
      )}
    </>
  );
}

function FilaProducto({
  producto: p,
  origen,
  destino,
  cantidad,
  controla,
  onCambiar,
}: {
  producto: ProductoTraspaso;
  origen: string;
  destino: string;
  cantidad: number;
  controla: boolean;
  onCambiar: (cantidad: number) => void;
}) {
  const sinStock = controla && p.stockOrigen <= 0;
  const alTope = controla && cantidad >= p.stockOrigen;
  return (
    <li
      data-producto={p.id}
      className={`card p-3.5 ${cantidad > 0 ? "ring-2 ring-primary" : ""} ${sinStock ? "opacity-70" : ""}`}
    >
      <div className="flex items-start gap-3">
        <IconoProducto nombre={p.nombre} icono={p.icono} categoria={p.categoria} size={42} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold leading-snug text-texto">{p.nombre}</p>
          <p className="mt-0.5 text-[13px] text-texto-3">
            {p.categoria ?? (p.esInsumo ? "Insumo" : "Sin categoría")}
          </p>
        </div>
        {p.falta && <Badge tono={p.stockDestino <= 0 ? "rojo" : "amarillo"}>{p.stockDestino <= 0 ? "No tiene" : "Le queda poco"}</Badge>}
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-muted p-2.5 text-[13px]">
        <div className="min-w-0">
          <dt className="text-texto-3">{origen}</dt>
          <dd className="font-bold text-texto">{conUnidad(p.stockOrigen, p.unidad)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-texto-3">{destino}</dt>
          <dd className="font-bold text-texto">
            {conUnidad(p.stockDestino, p.unidad)}
            {p.minimo > 0 && <span className="font-normal text-texto-3"> (mínimo {fmtCantidad(p.minimo)})</span>}
          </dd>
        </div>
      </dl>

      {sinStock ? (
        <p className="mt-3 text-[13px] text-texto-3">No hay en {origen} para mandar.</p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          {p.sugerido > 0 && cantidad === 0 ? (
            <button
              type="button"
              onClick={() => onCambiar(p.sugerido)}
              className="min-h-11 rounded-xl bg-primary-50 px-3.5 text-[13px] font-semibold text-primary-700 transition-colors hover:bg-primary-100"
            >
              Mandar {fmtCantidad(p.sugerido)}
            </button>
          ) : (
            <span className="text-[13px] text-texto-3">
              {cantidad === 0 ? "" : alTope ? `Es todo lo que hay en ${origen}` : `Quedan ${fmtCantidad(Math.round((p.stockOrigen - cantidad) * 1000) / 1000)} en ${origen}`}
            </span>
          )}
          <Cantidad nombre={p.nombre} valor={cantidad} alTope={alTope} onCambiar={onCambiar} />
        </div>
      )}
    </li>
  );
}

/** Los − y + con el número en el medio, que también se escribe. */
function Cantidad({
  nombre,
  valor,
  alTope,
  onCambiar,
}: {
  nombre: string;
  valor: number;
  alTope: boolean;
  onCambiar: (cantidad: number) => void;
}) {
  // Mientras se escribe manda el texto («1.» todavía no es un número); al
  // salir, o si cambia desde afuera, vuelve a mostrarse la cantidad que quedó.
  const [texto, setTexto] = useState<string | null>(null);
  useEffect(() => setTexto(null), [valor]);
  const boton =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-borde bg-white text-xl font-bold text-texto-2 transition-colors hover:bg-muted disabled:opacity-40";
  return (
    <div className="ml-auto flex items-center gap-1.5">
      <button type="button" className={boton} aria-label={`Menos ${nombre}`} disabled={valor <= 0} onClick={() => onCambiar(valor - 1)}>
        −
      </button>
      <Input
        type="number"
        aria-label={`Cantidad de ${nombre}`}
        className="h-11 w-16! px-1! text-center font-bold"
        value={texto ?? (valor > 0 ? String(valor) : "")}
        placeholder="0"
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const t = e.target.value.replace(/[^\d.]/g, "");
          setTexto(t);
          onCambiar(Number(t) || 0);
        }}
        onBlur={() => setTexto(null)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <button type="button" className={boton} aria-label={`Más ${nombre}`} disabled={alTope} onClick={() => onCambiar(valor + 1)}>
        +
      </button>
    </div>
  );
}

function ConfirmarTraspaso({
  origen,
  destino,
  lineas,
  clave,
  onClose,
  onHecho,
}: {
  origen: { id: number; nombre: string };
  destino: { id: number; nombre: string };
  lineas: { producto: ProductoTraspaso; cantidad: number }[];
  /** La del traspaso, no la de esta ventana (ver `Armar`). */
  clave: string;
  onClose: () => void;
  onHecho: (t: Traspaso) => void;
}) {
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  const confirmar = async () => {
    if (enviando) return;
    setEnviando(true);
    setError("");
    try {
      onHecho(
        await apiTraspasos.crear({
          origenId: origen.id,
          destinoId: destino.id,
          nota: nota.trim() || null,
          clienteRequestId: clave,
          lineas: lineas.map((l) => ({ productoId: l.producto.id, cantidad: l.cantidad })),
        }),
      );
    } catch (e) {
      setError(mensajeDe(e, "No se pudo hacer el traspaso"));
      setEnviando(false);
    }
  };

  return (
    <Modal
      abierto
      titulo="¿Confirmás el traspaso?"
      subtitulo={`De ${origen.nombre} a ${destino.nombre}`}
      onClose={() => !enviando && onClose()}
      cerrarAlClicAfuera={false}
      acciones={
        <>
          <Boton variante="ghost" onClick={onClose} disabled={enviando}>
            Volver
          </Boton>
          <Boton icono="truck" onClick={() => void confirmar()} disabled={enviando}>
            {enviando ? "Traspasando…" : `Mandar a ${destino.nombre}`}
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorMsg>{error}</ErrorMsg>
        <ul className="divide-y divide-borde-soft">
          {lineas.map(({ producto: p, cantidad }) => (
            <li key={p.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 text-texto">{p.nombre}</span>
              <span className="shrink-0 font-bold text-texto">{conUnidad(cantidad, p.unidad)}</span>
            </li>
          ))}
        </ul>
        <Campo label="Nota (opcional)" hint="Por ejemplo, quién lo lleva.">
          <Input value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} />
        </Campo>
      </div>
    </Modal>
  );
}

function Historial() {
  const { puede } = useAuth();
  const lista = useApi(() => apiTraspasos.historial(), []);
  if (lista.error) return <ErrorMsg onReintentar={lista.recargar}>{lista.error}</ErrorMsg>;
  if (!lista.datos) return <Cargando />;
  if (lista.datos.length === 0) {
    return (
      <div className="card">
        <Vacio icono="truck" titulo="Todavía no hay traspasos" texto="Cuando mandes productos a otra sucursal, quedan anotados acá." />
      </div>
    );
  }
  return (
    <>
      {puede("movimientos") && (
        <p className="text-[13px] text-texto-3">
          ¿Te equivocaste? Anulalo desde Inventario › Movimientos y cada producto vuelve a su sucursal.
        </p>
      )}
      <ul className="grid gap-3 lg:grid-cols-2">
        {lista.datos.map((t) => (
          <li key={t.id} className="card p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[15px] font-bold text-texto">
                {t.origen.nombre} → {t.destino?.nombre ?? "—"}
              </p>
              {t.estado === "ANULADO" && <Badge tono="rojo">Anulado</Badge>}
              {t.estado === "PENDIENTE" && <Badge tono="amarillo">Sin aprobar</Badge>}
            </div>
            <p className="mt-0.5 text-[13px] text-texto-3">
              {fmtFechaHora(t.fecha)}
              {t.usuario && ` · ${t.usuario}`}
            </p>
            <ul className={`mt-3 space-y-1 text-sm ${t.estado === "ANULADO" ? "text-texto-3 line-through" : "text-texto"}`}>
              {t.lineas.map((l, i) => (
                <li key={`${l.productoId}-${i}`} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0">{l.nombre}</span>
                  <span className="shrink-0 font-semibold">{conUnidad(l.cantidad, l.unidad)}</span>
                </li>
              ))}
            </ul>
            {t.nota && <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-[13px] text-texto-2">{t.nota}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}
