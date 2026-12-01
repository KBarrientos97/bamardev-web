import { useSyncExternalStore } from "react";
import { CARRITO_VACIO, firmaDe, type Carrito } from "./carrito";
import { claveNueva } from "./claves";
import { BORRADOR_VACIO, MAXIMO_DE_FOTOS, type BorradorPedido } from "./reglas";

/**
 * Lo que se está armando en el punto de venta de la pastelería: el carrito, los
 * datos del pedido y las claves de envío. Como `CarritoEnCurso` de Android.
 *
 * Vive fuera de la pantalla: ir a mirar un stock o un pedido no puede borrar lo
 * cargado. Va a `sessionStorage` (salvo las fotos, que son archivos) para que un
 * F5 no pierda ni la venta ni su `clienteRequestId`: el reintento de algo que
 * ya había llegado tiene que devolver lo mismo, no cobrar otra vez.
 *
 * Es de **una sesión y un local**: con otro usuario, otro negocio u otra
 * sucursal arranca vacío (ver `entrar`).
 */

export interface FotoPorSubir {
  /** Su `clienteRequestId`: el reintento no la duplica. */
  clave: string;
  archivo: Blob;
  /** Para la miniatura. */
  url: string;
}

export interface EstadoEnCurso {
  /** De quién y de qué local es: "negocio:usuario@almacen". */
  duenio: string | null;
  carrito: Carrito;
  borrador: BorradorPedido;
  /** La clave con la que se cobra ese carrito; se repite en cada reintento de lo mismo. */
  cobro: { firma: string; id: string } | null;
  /** Una sola hasta que el servidor confirme el pedido, aunque cambie la fecha o el anticipo. */
  clavePedido: string | null;
  /** Ya se intentó tomar este pedido y no se sabe si quedó guardado. */
  pedidoSinRespuesta: boolean;
  fotos: FotoPorSubir[];
}

const GUARDADO = "bamar.pasteleria.venta";

const VACIO: EstadoEnCurso = {
  duenio: null,
  carrito: CARRITO_VACIO,
  borrador: BORRADOR_VACIO,
  cobro: null,
  clavePedido: null,
  pedidoSinRespuesta: false,
  fotos: [],
};

function leer(): EstadoEnCurso {
  try {
    const crudo = sessionStorage.getItem(GUARDADO);
    if (!crudo) return VACIO;
    const g = JSON.parse(crudo) as Partial<EstadoEnCurso>;
    if (!g || !Array.isArray(g.carrito?.lineas)) return VACIO;
    return { ...VACIO, ...g, borrador: { ...BORRADOR_VACIO, ...g.borrador }, fotos: [] };
  } catch {
    return VACIO;
  }
}

let estado: EstadoEnCurso = leer();
const oyentes = new Set<() => void>();

function poner(nuevo: EstadoEnCurso) {
  estado = nuevo;
  try {
    const { fotos: _fotos, ...resto } = estado;
    sessionStorage.setItem(GUARDADO, JSON.stringify(resto));
  } catch {
    /* sin almacenamiento: queda en memoria */
  }
  oyentes.forEach((o) => o());
}

function soltarFotos(fotos: FotoPorSubir[]) {
  for (const f of fotos) URL.revokeObjectURL?.(f.url);
}

/** Lo del pedido que se estaba tomando, olvidado. */
const SIN_PEDIDO = { borrador: BORRADOR_VACIO, clavePedido: null, pedidoSinRespuesta: false, fotos: [] };

export const enCurso = {
  leer: () => estado,
  suscribir(oyente: () => void) {
    oyentes.add(oyente);
    return () => void oyentes.delete(oyente);
  },

  /** Se llama al montar la venta: lo de otra sesión u otro local se borra. */
  entrar(duenio: string) {
    if (estado.duenio === duenio) return;
    soltarFotos(estado.fotos);
    poner({ ...VACIO, duenio });
  },

  cambiarCarrito(cambio: (c: Carrito) => Carrito) {
    const antes = estado.carrito;
    const carrito = cambio(antes);
    if (carrito === antes) return;
    // Vaciado a mano es otra venta: la próxima, aunque cargue lo mismo, no puede
    // viajar con la clave de la anterior y volver como «ya cobrada».
    if (antes.lineas.length > 0 && carrito.lineas.length === 0) {
      soltarFotos(estado.fotos);
      poner({ ...estado, ...SIN_PEDIDO, carrito, cobro: null });
    } else poner({ ...estado, carrito });
  },

  /** La clave del cobro de este carrito: la misma mientras no cambie lo que se cobra. */
  claveDelCobro(): string {
    const firma = firmaDe(estado.carrito);
    if (estado.cobro?.firma === firma) return estado.cobro.id;
    const cobro = { firma, id: claveNueva() };
    poner({ ...estado, cobro });
    return cobro.id;
  },

  claveDelPedido(): string {
    if (estado.clavePedido) return estado.clavePedido;
    const clavePedido = claveNueva();
    poner({ ...estado, clavePedido });
    return clavePedido;
  },

  /**
   * La clave devolvió algo que después se anuló o se canceló: lo cargado queda
   * y el próximo envío es otro.
   */
  olvidarClaves() {
    poner({ ...estado, cobro: null, clavePedido: null, pedidoSinRespuesta: false });
  },

  cambiarBorrador(cambios: Partial<BorradorPedido>) {
    poner({ ...estado, borrador: { ...estado.borrador, ...cambios } });
  },

  marcarSinRespuesta(pedidoSinRespuesta: boolean) {
    poner({ ...estado, pedidoSinRespuesta });
  },

  agregarFoto(foto: FotoPorSubir) {
    if (estado.fotos.length >= MAXIMO_DE_FOTOS) return;
    poner({ ...estado, fotos: [...estado.fotos, foto] });
  },

  quitarFoto(clave: string) {
    soltarFotos(estado.fotos.filter((f) => f.clave === clave));
    poner({ ...estado, fotos: estado.fotos.filter((f) => f.clave !== clave) });
  },

  /**
   * La venta o el pedido quedaron registrados: carrito nuevo y otra identidad.
   * Las fotos NO se sueltan acá: pasan a quien las sube después de guardar.
   */
  registrado() {
    poner({ ...estado, ...SIN_PEDIDO, carrito: CARRITO_VACIO, cobro: null });
  },

  /** Cambió la sede o se cerró la sesión: lo cargado ya no vale. */
  vaciar() {
    soltarFotos(estado.fotos);
    poner({ ...VACIO, duenio: estado.duenio });
  },

  /** Sólo para los tests: como recién abierta la pestaña (relee lo guardado). */
  reabrir() {
    estado = leer();
    oyentes.forEach((o) => o());
  },
};

export function useEnCurso(): EstadoEnCurso {
  return useSyncExternalStore(enCurso.suscribir, enCurso.leer, enCurso.leer);
}
