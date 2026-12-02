import { tieneFeature, tienePermiso } from "../permisos";
import type { Feature, SesionUsuario } from "../../types";

/**
 * Qué puede hacer cada quien en las pantallas de la pastelería: el mismo
 * permiso y la misma función que pide cada ruta del servidor (contrato §1),
 * como `PermisosPasteleria` en Android. Quién ENTRA a cada pantalla lo decide
 * `lib/permisos.ts` (con el rubro); esto son los botones de adentro.
 */

export interface SesionPasteleria {
  features?: Feature[];
  usuario?: Pick<SesionUsuario, "permisos" | "permisosPropios"> | null;
}

/**
 * ¿El negocio toma pedidos? Falla abierto como las demás funciones: ante la
 * duda, lo «sólo por pedido» no se cobra directo (el servidor lo rechazaría).
 */
export function tomaPedidos(s: SesionPasteleria): boolean {
  return tieneFeature(s.features, "pedidos_encargo");
}

export interface PermisosDePedidos {
  ver: boolean;
  /** Tomar, editar, cobrar anticipos, fotos, listo/pendiente. */
  tomar: boolean;
  entregar: boolean;
  cancelar: boolean;
  /** Guardar los ajustes: de fábrica, sólo el administrador. */
  configurar: boolean;
}

export function permisosDePedidos(s: SesionPasteleria): PermisosDePedidos {
  const con = (codigo: string) => tomaPedidos(s) && tienePermiso(s.usuario, codigo);
  return {
    ver: con("pedidos_encargo.ver"),
    tomar: con("pedidos_encargo.tomar"),
    entregar: con("pedidos_encargo.entregar"),
    cancelar: con("pedidos_encargo.cancelar"),
    configurar: con("pedidos_encargo.configurar"),
  };
}

/** Cobrar un «Extra personalizado»: la función y `ventas.precio_libre`. */
export function cobraExtra(s: SesionPasteleria): boolean {
  return tieneFeature(s.features, "precio_libre") && tienePermiso(s.usuario, "ventas.precio_libre");
}

/** Crear el producto del extra la primera vez (pide además `catalogo.editar`). */
export function creaExtra(s: SesionPasteleria): boolean {
  return cobraExtra(s) && tienePermiso(s.usuario, "catalogo.editar");
}

/** «Precios por tamaño»: la función y `catalogo.editar`. */
export function editaPrecios(s: SesionPasteleria): boolean {
  return tieneFeature(s.features, "venta_por_tamanos") && tienePermiso(s.usuario, "catalogo.editar");
}
