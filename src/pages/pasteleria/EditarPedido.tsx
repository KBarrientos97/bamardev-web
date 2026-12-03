import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Boton, Cargando, Confirmar, ErrorMsg, Modal } from "../../components/ui";
import { api } from "../../lib/api";
import { fmtMoney, fmtPlata } from "../../lib/format";
import { apiPasteleria } from "../../lib/pasteleria/api";
import { claveNueva } from "../../lib/pasteleria/claves";
import { SIN_INTERNET } from "../../lib/pasteleria/conexion";
import { grilla, tablaDe, tarjetaExtra } from "../../lib/pasteleria/catalogo";
import { cobraExtra, creaExtra, permisosDePedidos } from "../../lib/pasteleria/permisos";
import {
  borradorDe,
  cambiosDelPedido,
  codigoDe,
  errorDelBorrador,
  errorDeLasLineas,
  estaAbierto,
  lineasEditables,
  mensajeDe,
  sinRespuesta,
  totalEditado,
  type BorradorPedido,
  type LineaEditable,
} from "../../lib/pasteleria/reglas";
import type { PedidoEncargo } from "../../lib/pasteleria/tipos";
import { useApi } from "../../lib/useApi";
import { useAuth } from "../../store/AuthContext";
import type { Producto } from "../../types";
import { textoVenderPausado } from "../pos/HojaPausa";
import { aplicarOrden } from "../pos/ordenPos";
import { usePausados } from "../pos/usePausados";
import CamposPedido from "./CamposPedido";
import DialogoExtra from "./DialogoExtra";
import { useOrdenDeProductos } from "./orden";
import { Aviso, Cabecera, Contador, PastillaPausado } from "./piezas";
import SelectorTamano from "./SelectorTamano";

/**
 * Editar un pedido antes de entregarlo. Las líneas que ya estaban **conservan
 * su precio** aunque la lista haya cambiado; lo nuevo va al precio de hoy. Sólo
 * viaja lo que se cambió.
 */
export default function EditarPedido() {
  const { id } = useParams();
  const numero = Number(id);
  const navigate = useNavigate();
  const lectura = useApi(
    () => Promise.all([apiPasteleria.pedido(numero), apiPasteleria.ajustes()]),
    [numero],
    { clave: numero },
  );
  const volver = () => navigate(`/pedidos-encargo/${numero}`, { replace: true });

  if (!lectura.datos) {
    return (
      <div className="flex h-full flex-col">
        <Cabecera titulo="Editar pedido" onAtras={volver} />
        {lectura.cargando ? (
          <Cargando texto="Cargando el pedido…" />
        ) : (
          <div className="p-4">
            <ErrorMsg onReintentar={lectura.recargar}>{lectura.error}</ErrorMsg>
          </div>
        )}
      </div>
    );
  }
  const [pedido, ajustes] = lectura.datos;
  return (
    <Formulario
      // Otra versión del pedido: el formulario arranca de lo que quedó.
      key={`${pedido.id}-${pedido.version}`}
      pedido={pedido}
      ajustes={ajustes}
      onRecargar={lectura.recargar}
      onVolver={volver}
    />
  );
}

function Formulario({
  pedido,
  ajustes,
  onRecargar,
  onVolver,
}: {
  pedido: PedidoEncargo;
  ajustes: { hoy: string; primeraFecha: string; extraPersonalizado: boolean };
  onRecargar: () => void;
  onVolver: () => void;
}) {
  const { negocio, usuario } = useAuth();
  const sesion = { features: negocio?.features, usuario };
  const permisos = permisosDePedidos(sesion);
  const productos = useApi(() => api.getProductos(false, pedido.sucursal.id, true), [pedido.sucursal.id]);
  const [datos, setDatos] = useState<BorradorPedido>(() => borradorDe(pedido));
  const [lineas, setLineas] = useState<LineaEditable[]>(() => lineasEditables(pedido));
  const [agregando, setAgregando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);
  const enVuelo = useRef(false);
  /** Se rechazó el total: con el catálogo nuevo, lo agregado se pone al día. */
  const revisarNuevas = useRef(false);
  const total = totalEditado(lineas);

  useEffect(() => {
    if (!revisarNuevas.current || !productos.datos || productos.cargando) return;
    revisarNuevas.current = false;
    setLineas((ls) => ponerAlDia(ls, productos.datos!));
  }, [productos.datos, productos.cargando]);

  if (!estaAbierto(pedido) || !permisos.tomar) {
    return (
      <div className="flex h-full flex-col">
        <Cabecera titulo={`Editar ${pedido.codigo}`} onAtras={onVolver} />
        <div className="p-4">
          <ErrorMsg>{permisos.tomar ? "Ese pedido ya no se puede editar." : "Tu rol no permite editar pedidos."}</ErrorMsg>
        </div>
      </div>
    );
  }

  async function guardar() {
    if (enVuelo.current) return;
    setError("");
    setAviso("");
    const falta =
      (datos.fecha !== pedido.fechaEntrega ? errorDelBorrador(datos, ajustes.hoy) : errorDelBorrador(datos, "")) ??
      errorDeLasLineas(lineas, pedido.anticipado);
    if (falta) return setError(falta);
    const cambios = cambiosDelPedido(pedido, datos, lineas, ajustes.primeraFecha);
    if (!cambios) return onVolver();
    if (navigator.onLine === false) return setError(SIN_INTERNET);
    enVuelo.current = true;
    setEnviando(true);
    try {
      await apiPasteleria.editar(pedido.id, cambios);
      onVolver();
    } catch (e) {
      const codigo = codigoDe(e);
      const mensaje = mensajeDe(e, "No se pudieron guardar los cambios");
      if (codigo === "PEDIDO_CAMBIO" || codigo === "PEDIDO_ENTREGADO" || codigo === "PEDIDO_CANCELADO") {
        setAviso(`${mensaje} Se volvió a leer el pedido.`);
        onRecargar();
      } else if (codigo === "TOTAL_CAMBIO" || codigo === "PRODUCTO_NO_DISPONIBLE" || codigo?.startsWith("TAMANO_")) {
        revisarNuevas.current = true;
        productos.recargar();
        setError(mensaje);
      } else {
        setError(
          sinRespuesta(e) ? `${mensaje} No sabemos si se guardó: revisá el pedido antes de volver a cambiarlo.` : mensaje,
        );
      }
    } finally {
      enVuelo.current = false;
      setEnviando(false);
    }
  }

  function agregar(producto: Producto, extra: { tamanoId: number | null; titulo: string; precio: number; nota: string | null }, cantidad: number) {
    setLineas((ls) => {
      const igual = ls.find(
        (l) => l.lineaId == null && !l.precioLibre && extra.nota == null && l.productoId === producto.id && l.tamanoId === extra.tamanoId,
      );
      if (igual) return ls.map((l) => (l === igual ? { ...l, cantidad: l.cantidad + cantidad } : l));
      return [
        ...ls,
        {
          clave: `n:${claveNueva()}`,
          lineaId: null,
          productoId: producto.id,
          titulo: extra.titulo,
          cantidad,
          precio: extra.precio,
          tamanoId: extra.tamanoId,
          precioLibre: extra.nota != null,
          nota: extra.nota,
        },
      ];
    });
    setAgregando(false);
    setError("");
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Cabecera titulo={`Editar ${pedido.codigo}`} subtitulo={pedido.clienteNombre} onAtras={onVolver} />
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          void guardar();
        }}
      >
        <div className="relative min-h-0 flex-1 overflow-y-auto p-4">
          <div className="mx-auto max-w-2xl space-y-4 lg:max-w-5xl">
            <Aviso>{aviso}</Aviso>
            <CamposPedido
              datos={datos}
              onCambiar={(c) => {
                setError("");
                setDatos((d) => ({ ...d, ...c }));
              }}
              hoy={ajustes.hoy}
              primeraFecha={ajustes.primeraFecha}
            >
            <section aria-label="Productos" className="space-y-2">
              <h2 className="text-[13px] font-semibold text-texto-2">Productos</h2>
              <ul className="card divide-y divide-borde-soft wrap-anywhere">
                {lineas.map((l) => (
                  <li key={l.clave} className="space-y-1.5 p-3">
                    <div className="flex justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-texto">{l.titulo}</p>
                        <p className="text-xs text-texto-3">
                          {fmtMoney(l.precio)} c/u, {l.lineaId != null ? "precio pactado" : "precio de hoy"}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-bold text-texto">{fmtMoney(l.precio * l.cantidad)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <Contador
                        valor={l.cantidad}
                        minimo={1}
                        onCambiar={(n) => setLineas((ls) => ls.map((x) => (x.clave === l.clave ? { ...x, cantidad: n } : x)))}
                        etiqueta={l.titulo}
                      />
                      <button
                        type="button"
                        onClick={() => setLineas((ls) => ls.filter((x) => x.clave !== l.clave))}
                        aria-label={`Quitar ${l.titulo}`}
                        className="rounded-lg p-2 text-texto-4 hover:bg-muted hover:text-danger-text"
                      >
                        <Icon name="trash" size={16} />
                      </button>
                    </div>
                  </li>
                ))}
                {lineas.length === 0 && <li className="p-3 text-sm text-texto-4">Sin productos.</li>}
              </ul>
              <Boton type="button" variante="ghost" icono="plus" className="w-full" onClick={() => setAgregando(true)}>
                Agregar producto
              </Boton>
            </section>
            <p className="text-xs text-texto-4">Las fotos se agregan y se quitan desde el detalle del pedido.</p>
            </CamposPedido>
          </div>
        </div>
        <div className="border-t border-borde bg-white p-4 lg:py-3">
          <div className="mx-auto flex max-w-2xl flex-col gap-2 lg:max-w-5xl lg:items-end">
            {total < pedido.anticipado && lineas.length > 0 && (
              <Aviso>Ya se cobraron {fmtMoney(pedido.anticipado)}: el total no puede ser menor.</Aviso>
            )}
            <ErrorMsg>{error}</ErrorMsg>
            <Boton type="submit" className="w-full py-3 text-base lg:w-96" disabled={enviando}>
              {enviando ? "Guardando…" : `Guardar cambios · ${fmtMoney(total)}`}
            </Boton>
          </div>
        </div>
      </form>

      {agregando && (
        <AgregarProducto
          sucursalId={pedido.sucursal.id}
          yaPedidos={lineas.map((l) => l.productoId)}
          productos={productos.datos}
          cargando={productos.cargando}
          error={productos.error}
          onReintentar={productos.recargar}
          puedeCobrarExtra={cobraExtra(sesion)}
          puedeCrearExtra={creaExtra(sesion)}
          extraApagado={!ajustes.extraPersonalizado}
          onAgregar={agregar}
          onClose={() => setAgregando(false)}
        />
      )}
    </div>
  );
}

/** Las líneas nuevas, al precio de hoy; las que ya no se pueden pedir se quitan. */
function ponerAlDia(lineas: LineaEditable[], productos: Producto[]): LineaEditable[] {
  return lineas.flatMap((l) => {
    if (l.lineaId != null) return [l];
    const p = productos.find((x) => x.id === l.productoId && x.habilitado !== false);
    if (!p) return [];
    if (l.precioLibre) return p.precioLibre ? [l] : [];
    if (l.tamanoId != null) {
      const precio = tablaDe(p)?.opciones.find((o) => o.id === l.tamanoId)?.precio;
      return precio == null ? [] : [{ ...l, precio }];
    }
    return tablaDe(p) ? [] : [{ ...l, precio: p.precio }];
  });
}

/** «+ Agregar producto»: el mismo catálogo del punto de venta, en una hoja. */
function AgregarProducto({
  sucursalId,
  yaPedidos,
  productos,
  cargando,
  error,
  onReintentar,
  puedeCobrarExtra,
  puedeCrearExtra,
  extraApagado,
  onAgregar,
  onClose,
}: {
  /** La sucursal del pedido: de ahí son las pausas. */
  sucursalId: number;
  /** Lo que el pedido ya lleva: sumar más de eso no vuelve a preguntar. */
  yaPedidos: number[];
  productos: Producto[] | null;
  cargando: boolean;
  error: string;
  onReintentar: () => void;
  puedeCobrarExtra: boolean;
  puedeCrearExtra: boolean;
  extraApagado: boolean;
  onAgregar: (
    p: Producto,
    linea: { tamanoId: number | null; titulo: string; precio: number; nota: string | null },
    cantidad: number,
  ) => void;
  onClose: () => void;
}) {
  const [eligiendo, setEligiendo] = useState<Producto | null>(null);
  const [extra, setExtra] = useState(false);
  const pausados = usePausados(sucursalId);
  const [porConfirmar, setPorConfirmar] = useState<Producto | null>(null);
  const { orden } = useOrdenDeProductos();
  // En el mismo orden en que se acomodó el punto de venta.
  const lista = aplicarOrden(grilla(productos ?? [], puedeCobrarExtra), orden, (p) => p.id);
  const tarjeta = tarjetaExtra(productos ?? [], { puedeCobrar: puedeCobrarExtra, puedeCrear: puedeCrearExtra, apagado: extraApagado });

  function pedirAgregar(p: Producto) {
    if (p.precioLibre) return setExtra(true);
    if (tablaDe(p)) return setEligiendo(p);
    onAgregar(p, { tamanoId: null, titulo: p.nombre, precio: p.precio, nota: null }, 1);
  }

  // El extra y el tamaño reemplazan a esta hoja: nunca dos apiladas.
  if (extra)
    return (
      <DialogoExtra
        producto={tarjeta.tipo === "USAR" ? tarjeta.producto : null}
        onCreado={onReintentar}
        onClose={() => setExtra(false)}
        onAgregar={(p, descripcion, precio) =>
          onAgregar(p, { tamanoId: null, titulo: descripcion, precio, nota: descripcion }, 1)
        }
      />
    );

  // También reemplaza a la hoja: nunca dos apiladas.
  if (porConfirmar)
    return (
      <Confirmar
        abierto
        titulo="Producto pausado"
        texto={textoVenderPausado(porConfirmar.nombre, pausados.sucursal)}
        etiquetaOk="Sí, venderlo"
        onCancel={() => setPorConfirmar(null)}
        onOk={() => {
          setPorConfirmar(null);
          pedirAgregar(porConfirmar);
        }}
      />
    );

  return (
    <Modal
      abierto
      titulo={eligiendo ? eligiendo.nombre : "Agregar producto"}
      onClose={eligiendo ? () => setEligiendo(null) : onClose}
      ancho="max-w-md"
    >
      {cargando && !productos ? (
        <Cargando texto="Cargando los productos…" />
      ) : error ? (
        <ErrorMsg onReintentar={onReintentar}>{error}</ErrorMsg>
      ) : eligiendo ? (
        <SelectorTamano
          producto={eligiendo}
          disponibles={null}
          onAgregar={(o, cantidad) =>
            onAgregar(
              eligiendo,
              { tamanoId: o.id, titulo: `${eligiendo.nombre} · ${o.etiqueta}`, precio: o.precio ?? 0, nota: null },
              cantidad,
            )
          }
        />
      ) : (
        <ul className="divide-y divide-borde-soft">
          {tarjeta.tipo !== "OCULTA" && (
            <li>
              <button type="button" onClick={() => setExtra(true)} className="w-full py-3 text-left text-sm font-bold text-primary-700">
                + Extra personalizado
              </button>
            </li>
          )}
          {lista.map((p) => {
            const tabla = tablaDe(p);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (pausados.ids.has(p.id) && !yaPedidos.includes(p.id)) return setPorConfirmar(p);
                    pedirAgregar(p);
                  }}
                  className="flex w-full items-center justify-between gap-3 py-3 text-left hover:text-primary-700"
                >
                  <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
                    {p.nombre}
                    {pausados.ids.has(p.id) && <PastillaPausado />}
                  </span>
                  <span className="shrink-0 text-[13px] text-texto-3">
                    {tabla
                      ? tabla.precioDesde == null
                        ? ""
                        : `desde ${fmtPlata(tabla.precioDesde)}`
                      : p.precioLibre
                        ? "Precio libre"
                        : fmtPlata(p.precio)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
