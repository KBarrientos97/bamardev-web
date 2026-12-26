import { useEffect } from "react";
import { api } from "../api";
import { tieneFeature } from "../permisos";
import { esBillar, esFarmacia } from "../rubro";
import { useAuth } from "../../store/AuthContext";
import { useCupo } from "../../store/useCupo";
import type { Venta } from "../../types";
import { cargarCola, hayPorSubir, sincronizar, type ResultadoSync } from "./cola";
import { claveCaja, claveCatalogo, conCopia } from "./copias";
import { sedeDeCajaActual } from "./sesionLocal";
import { ventaSinInternet } from "./modo";

/**
 * Cuándo se sube la cola (PLAN-IOS F3). Android tiene WorkManager y sube
 * aunque la app esté cerrada; en iPhone no hay sincronización en segundo
 * plano (Safari no tiene Background Sync), así que se sube con la app
 * abierta, en los mismos momentos que Android usa en primer plano:
 *
 *  - al abrir la app (`SyncTrigger.start`);
 *  - al volver la red, a los 0, 5, 15 y 40 s (`SyncTrigger`);
 *  - al volver a la app desde otra (el iPhone la congela en segundo plano);
 *  - cada 30 s mientras queden pendientes;
 *  - con el botón "Sincronizar".
 */

let alSubirVenta: ((v: Venta) => void) | undefined;

/**
 * En el billar la copia es la del Punto de venta (`paraVenta`): viene sin lo que
 * ya está cargado en las mesas, igual que con internet (25-dic). Con la otra, al
 * cortarse la señal volvía a ofrecer las cervezas ya servidas. En los demás
 * rubros se pide la de siempre.
 */
let copiaDelBillar = false;

/** El botón "Sincronizar" y los disparadores pasan por acá. */
export function sincronizarAhora(): Promise<ResultadoSync> {
  // Los pedidos de Yango y PedidosYa van en la misma vuelta y por la misma cola.
  return sincronizar((c) => api.crearVenta(c), alSubirVenta, (c) => api.crearPedidoPlataforma(c));
}

/**
 * Deja guardado todo lo que el POS necesita para cobrar sin señal, apenas la
 * app entra con internet: Android guarda las formas de pago en el login, y
 * así no depende de que alguien haya abierto el POS antes de que se corte. Sin
 * esto, abrir el POS por primera vez ya sin señal dejaba la lista de formas de
 * pago vacía y el cobro decía que el negocio no tenía "Efectivo".
 *
 * Cada pedido por su lado: si uno falla, los demás se guardan igual.
 */
async function precargar(opts: { catalogo: boolean; fiado: boolean }) {
  const caja = await conCopia(claveCaja(sedeDeCajaActual()), () => api.cajaActual()).catch(() => null);
  const almacen = caja?.caja?.almacenId ?? null;
  await Promise.allSettled([
    conCopia("formas_pago", () => api.getFormasPago()),
    conCopia("categorias", () => api.getCategorias(false)),
    // Farmacia busca contra el servidor: no se baja el catálogo entero.
    ...(opts.catalogo && caja?.caja
      ? [conCopia(claveCatalogo(almacen), () => (copiaDelBillar ? api.getProductos(false, almacen, true) : api.getProductos(false, almacen)))]
      : []),
    ...(opts.fiado ? [conCopia("clientes_credito", () => api.getClientesCredito())] : []),
  ]);
}

/**
 * Vuelve a guardar la copia del catálogo para vender sin señal, ahora. Después de
 * cambiar el catálogo desde Artículos (una caja con venta suelta, un combo): sin
 * esto la copia no ve al hijo nuevo hasta la próxima vez que la app entra con
 * internet. Sin la app instalada, sin red o sin caja abierta, no hace nada.
 */
export async function refrescarCopiaDelCatalogo(): Promise<void> {
  if (!ventaSinInternet() || navigator.onLine === false) return;
  await precargar({ catalogo: true, fiado: false }).catch(() => {});
}

const REINTENTOS_AL_VOLVER_LA_RED = [0, 5_000, 15_000, 40_000];
const CADA_MS = 30_000;

/** Va en la cáscara de la app (Layout): un solo motor para todas las pantallas. */
export function useMotorOffline() {
  const { actualizarCupo } = useCupo();
  const auth = useAuth() as Partial<ReturnType<typeof useAuth>>;
  const conCatalogo = !esFarmacia(auth.rubro);
  const conFiado = tieneFeature(auth.negocio?.features, "fiado");
  const billar = esBillar(auth.rubro);

  useEffect(() => {
    // El contador del cupo vuelve a ser el del servidor con cada venta subida.
    alSubirVenta = (v) => {
      if (v.consumo?.cupo) actualizarCupo(v.consumo.cupo);
    };
    return () => {
      alSubirVenta = undefined;
    };
  }, [actualizarCupo]);

  useEffect(() => {
    copiaDelBillar = billar;
    if (!ventaSinInternet()) return;
    let vivo = true;
    const temporizadores: ReturnType<typeof setTimeout>[] = [];
    const subir = () => {
      if (vivo) void sincronizarAhora().catch(() => {});
    };

    const guardarCopias = () => {
      if (vivo && navigator.onLine !== false) void precargar({ catalogo: conCatalogo, fiado: conFiado });
    };
    guardarCopias();
    void cargarCola()
      .then(subir)
      .catch(() => {});

    const alVolverLaRed = () => {
      guardarCopias();
      for (const ms of REINTENTOS_AL_VOLVER_LA_RED) {
        temporizadores.push(
          setTimeout(async () => {
            await cargarCola().catch(() => []);
            if (hayPorSubir()) subir();
          }, ms),
        );
      }
    };
    const alVolverALaApp = () => {
      if (document.visibilityState === "visible") subir();
    };
    const periodico = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      await cargarCola().catch(() => []);
      if (hayPorSubir()) subir();
    }, CADA_MS);

    window.addEventListener("online", alVolverLaRed);
    document.addEventListener("visibilitychange", alVolverALaApp);
    return () => {
      vivo = false;
      clearInterval(periodico);
      temporizadores.forEach(clearTimeout);
      window.removeEventListener("online", alVolverLaRed);
      document.removeEventListener("visibilitychange", alVolverALaApp);
    };
  }, [conCatalogo, conFiado, billar]);
}
