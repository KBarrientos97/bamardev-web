import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "../../../components/Icon";
import { Boton, Campo, Confirmar, ErrorMsg, Input, Modal, Select } from "../../../components/ui";
import { apiMermas } from "../../../lib/mermas/api";
import {
  MOTIVOS_MERMA_ELEGIBLES,
  UNIDAD_INICIAL_MERMA,
  costoDeMerma,
  medidaDeMerma,
  sePuedeGuardar,
} from "../../../lib/mermas/mermas";
import type { ArticuloMerma, Merma, MotivoMerma } from "../../../lib/mermas/tipos";
import { tienePermiso } from "../../../lib/permisos";
import { nuevaClaveDeEnvio } from "../../../lib/recetas/apiProduccion";
import { MAX_PORCIONES, type UnidadMedidaRenglon } from "../../../lib/recetas/medida";
import { parsearMonto } from "../../../lib/dinero";
import { useApi } from "../../../lib/useApi";
import { useAtrasConCambios } from "../../../lib/useAtrasConCambios";
import { useAvisoAlCerrar } from "../../../lib/useAvisoAlCerrar";
import { useSucursales } from "../../../lib/useSucursales";
import { useAuth } from "../../../store/AuthContext";
import type { ArticuloMovimiento } from "../../../types";
import { almacenInicial } from "../almacenInicial";
import ElegirArticulo from "../ElegirArticulo";
import { Medida } from "../recetas/Medida";
import { textoCantidadMal } from "../recetas/textos";
import { textoHayDe, textoPerdes, textoSeDescuenta } from "./textos";

/**
 * «Registrar merma» (CONTRATO-produccion-mermas §4.2, 29-nov): lo que se echó a
 * perder o se cayó sale del stock con su motivo y deja el
 * costo de lo perdido (`POST /mermas`).
 *
 * Qué se perdió (insumos, preparados y artículos con stock), cuánto —con
 * `Medida`: en la unidad de su stock, en gramos o mililitros, o en porciones si
 * tiene rinde («3 presas»)— y por qué. Viaja `cantidad` en la unidad base y, si
 * se escribió en porciones, también `porciones`. Antes de guardar dice lo que
 * se descuenta y lo que queda; si queda en negativo, en ámbar, y se puede
 * guardar igual: una merma nunca se frena por el stock.
 *
 * Todo arranca vacío (ningún motivo marcado) y ningún campo toma el foco solo.
 * Un solo envío: el botón se apaga en vuelo y la clave nace al abrir (la misma
 * dos veces devuelve la merma que ya entró). La sucursal, como en «Preparar»:
 * la elige sólo quien ve dos o más; quien es de un local manda la suya sin
 * decirlo (el backend la pone).
 */

/** Lo que se puede dar de merma, como lo pide el buscador de Movimientos. */
function paraElegir(a: ArticuloMerma): ArticuloMovimiento {
  return {
    id: a.id,
    nombre: a.nombre,
    esInsumo: a.esInsumo,
    costo: a.costo ?? 0,
    precio: 0,
    stock: a.stock,
    unidad: a.unidad ?? "",
    ...(a.sePrepara ? { sePrepara: true } : {}),
  };
}

/** Por qué no vale lo escrito en «¿Cuánto?». */
function textoNoVale(producto: ArticuloMerma, unidad: UnidadMedidaRenglon): string {
  if (unidad === "PORCION") {
    return `Revisá las porciones de «${producto.nombre}»: tienen que ser más de 0 y hasta ${MAX_PORCIONES}, con 3 decimales como mucho.`;
  }
  return textoCantidadMal(producto.nombre, unidad, producto);
}

export default function FormMerma({
  onClose,
  onRegistrada,
}: {
  onClose: () => void;
  /** Se guardó: lo que devolvió el backend. */
  onRegistrada: (merma: Merma) => void;
}) {
  const { usuario } = useAuth();
  const veCostos = tienePermiso(usuario, "costos.ver");
  const idPorQue = useId();

  // La sucursal, como en «Preparar»: sólo a quien ve más de una.
  const suc = useSucursales({ incluirDepositos: true });
  const [almacenId, setAlmacenId] = useState("");
  useEffect(() => {
    if (almacenId || !suc.elegirSucursal) return;
    const sugerido = almacenInicial(suc.sucursales, usuario?.sucursalId);
    if (sugerido) setAlmacenId(String(sugerido.id));
  }, [almacenId, suc.elegirSucursal, suc.sucursales, usuario?.sucursalId]);
  const sucursal = suc.elegirSucursal && almacenId ? Number(almacenId) : null;
  // La organización con varios locales espera la lista: sin ella no se sabe dónde se perdió.
  const esperandoLocales = suc.cargandoLocales || (suc.elegirSucursal && !almacenId);

  // Lo que hay, de la sucursal elegida.
  const articulos = useApi(() => apiMermas.articulos(sucursal), [sucursal], { clave: sucursal });
  const [productoId, setProductoId] = useState<number | null>(null);
  const [valor, setValor] = useState("");
  const [unidad, setUnidad] = useState<UnidadMedidaRenglon>(UNIDAD_INICIAL_MERMA);
  const [motivo, setMotivo] = useState<MotivoMerma | null>(null);
  const [nota, setNota] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const enVuelo = useRef(false);
  // Al abrir: si el primer envío llegó y la respuesta no, el segundo devuelve la misma merma.
  const [clave] = useState(nuevaClaveDeEnvio);

  // Lo que es «Sólo registro la compra» no se da de merma: su plata ya salió como gasto al comprarlo (17-dic).
  const lista = (articulos.datos ?? []).filter((a) => a.gastoAlComprar !== true);
  // El elegido con lo que hay en la sucursal de ahora (mientras llega la lista, todavía no se sabe).
  const producto = productoId != null ? (lista.find((a) => a.id === productoId) ?? null) : null;
  const medida = producto ? medidaDeMerma(valor, unidad, producto) : null;
  const noVale = producto != null && valor.trim() !== "" && medida == null;
  const escrito = parsearMonto(valor);
  const resumen =
    producto && medida && escrito != null
      ? textoSeDescuenta({ producto, escrito, unidad, cantidad: medida.cantidad })
      : null;
  const perdes = veCostos && producto && medida ? costoDeMerma(medida.cantidad, producto.costo) : null;
  const listo = sePuedeGuardar({ productoId: producto?.id ?? null, medida, motivo, nota });
  const conOtro = motivo === "OTRO";
  // Lo elegido se muestra mientras la lista de la sucursal llega; si en la nueva no está, se vuelve a buscar.
  const mostrarElegido = productoId != null && (producto != null || !articulos.datos);

  function elegir(id: number) {
    setProductoId(id);
    // Otro producto, otras unidades: lo escrito vuelve a empezar.
    setValor("");
    setUnidad(UNIDAD_INICIAL_MERMA);
    setError("");
  }
  function cambiar() {
    setProductoId(null);
    setValor("");
    setUnidad(UNIDAD_INICIAL_MERMA);
  }

  /** Cerrar con algo escrito: pregunta «Salir sin guardar» (2-dic). */
  const [saliendo, setSaliendo] = useState(false);
  const algoEscrito = productoId != null || valor.trim() !== "" || motivo != null || nota.trim() !== "";
  const cerrar = () => {
    // Con la pregunta abierta, Escape la cierra a ella y no a la merma.
    if (guardando || saliendo) return;
    if (algoEscrito) setSaliendo(true);
    else onClose();
  };
  // El atrás del navegador (el gesto del teléfono) pregunta lo mismo (3-dic);
  // cerrar o recargar la pestaña, el aviso del navegador.
  useAtrasConCambios(algoEscrito && !guardando, cerrar);
  useAvisoAlCerrar(algoEscrito);

  async function guardar() {
    if (enVuelo.current || !listo || !producto || !medida || !motivo || esperandoLocales) return;
    setError("");
    enVuelo.current = true;
    setGuardando(true);
    try {
      const hecha = await apiMermas.registrar({
        productoId: producto.id,
        cantidad: medida.cantidad,
        ...(medida.porciones != null ? { porciones: medida.porciones } : {}),
        motivo,
        ...(nota.trim() ? { nota: nota.trim() } : {}),
        ...(sucursal != null ? { almacenId: sucursal } : {}),
        clienteRequestId: clave,
      });
      onRegistrada(hecha);
    } catch (e) {
      // El mensaje del backend tal cual («Contá qué pasó», «… no lleva stock: no se da de merma»).
      setError(e instanceof Error ? e.message : "No se pudo registrar la merma.");
      enVuelo.current = false;
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
    <Modal
      abierto
      titulo="Registrar merma"
      subtitulo="Lo que se echó a perder o se cayó. Se descuenta del stock."
      ancho="max-w-xl"
      cerrarAlClicAfuera={false}
      onClose={cerrar}
      acciones={
        <>
          <Boton variante="ghost" className="min-h-11" onClick={cerrar} disabled={guardando}>
            Cancelar
          </Boton>
          <Boton
            icono="save"
            className="min-h-11"
            onClick={() => void guardar()}
            disabled={guardando || !listo || esperandoLocales}
          >
            {guardando ? "Guardando…" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-5">
        {/* Primero dónde: lo que hay depende de la sucursal. */}
        {suc.elegirSucursal && (
          <Campo label="Sucursal">
            <Select value={almacenId} onChange={(e) => setAlmacenId(e.target.value)}>
              {suc.sucursales.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </Select>
          </Campo>
        )}

        <section className="space-y-1.5">
          <h3 className="text-[13px] font-bold text-texto">¿Qué se perdió?</h3>
          {articulos.error && !articulos.datos ? (
            <ErrorMsg onReintentar={articulos.recargar}>{articulos.error}</ErrorMsg>
          ) : mostrarElegido ? (
            <div className="flex items-center gap-2 rounded-xl border border-borde bg-muted py-1 pl-3.5 pr-1">
              <p className="min-w-0 flex-1 break-words text-[15px] font-semibold text-texto">
                {producto ? textoHayDe(producto) : "Trayendo lo que hay…"}
              </p>
              <button
                type="button"
                onClick={cambiar}
                aria-label={producto ? `Cambiar ${producto.nombre}` : "Cambiar lo que se perdió"}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-texto-3 hover:bg-white hover:text-texto"
              >
                <Icon name="close" size={17} />
              </button>
            </div>
          ) : (
            <ElegirArticulo
              articulos={lista.map(paraElegir)}
              placeholder="Buscá qué se perdió…"
              bloqueado={!articulos.datos ? "Trayendo lo que se puede dar de merma…" : undefined}
              onElegir={(a) => elegir(a.id)}
            />
          )}
        </section>

        {producto && (
          <section className="space-y-1.5">
            <h3 className="text-[13px] font-bold text-texto">¿Cuánto?</h3>
            <Medida
              insumo={producto}
              valor={valor}
              unidad={unidad}
              etiqueta="Cuánto se perdió"
              invalido={noVale}
              onChange={(v, u) => {
                setValor(v);
                setUnidad(u);
              }}
            />
            {noVale && <p className="text-xs text-danger-text">{textoNoVale(producto, unidad)}</p>}
          </section>
        )}

        <section className="space-y-1.5">
          <h3 id={idPorQue} className="text-[13px] font-bold text-texto">
            ¿Por qué?
          </h3>
          <div role="group" aria-labelledby={idPorQue} className="flex flex-wrap gap-2">
            {MOTIVOS_MERMA_ELEGIBLES.map(([m, texto]) => (
              <button
                key={m}
                type="button"
                aria-pressed={motivo === m}
                onClick={() => setMotivo(m)}
                className={`min-h-11 rounded-full px-4 text-[13px] font-semibold transition-colors ${
                  motivo === m ? "bg-primary-boton text-white" : "border border-borde bg-white text-texto-2 hover:bg-muted"
                }`}
              >
                {texto}
              </button>
            ))}
          </div>
        </section>

        {/* Con «Otro» la nota deja de ser opcional: sin ella no se sabe qué pasó. */}
        <Campo label={conOtro ? "Contá qué pasó" : "Nota (opcional)"}>
          <Input value={nota} maxLength={200} required={conOtro} onChange={(e) => setNota(e.target.value)} />
        </Campo>

        {resumen && (
          <div
            className={`space-y-0.5 rounded-xl px-3.5 py-2.5 text-[13px] ${
              resumen.negativo ? "border border-warning-borde bg-warning-suave text-warning-text" : "bg-muted text-texto-2"
            }`}
          >
            <p>{resumen.texto}</p>
            {perdes != null && <p className="font-semibold">{textoPerdes(perdes)}</p>}
          </div>
        )}

        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
    <Confirmar
      abierto={saliendo}
      titulo="Salir sin guardar"
      texto="Tenés una merma a medio cargar. Si salís ahora, se pierde lo que escribiste."
      etiquetaOk="Salir sin guardar"
      onCancel={() => setSaliendo(false)}
      onOk={() => {
        setSaliendo(false);
        onClose();
      }}
    />
    </>
  );
}
