import { aCentavos } from "../dinero";
import { leerMonto, montoParaEditar } from "../montoTecleado";
import type { TablaTamanos, TablaTamanosInput } from "./tipos";

/** El formulario de una lista de precios por tamaño (contrato §5): puro. */

export const MAXIMO_DE_TAMANOS = 30;
const PRECIO_MAXIMO = 9_999_999;

export interface FilaTamano {
  clave: string;
  /** Con `id` se edita ese tamaño (se conserva); sin él es nuevo. */
  id: number | null;
  etiqueta: string;
  personas: string;
  precio: string;
}

export interface FormTabla {
  nombre: string;
  soloPorPedido: boolean;
  filas: FilaTamano[];
  categorias: number[];
  productos: number[];
}

export const TABLA_NUEVA: FormTabla = {
  nombre: "",
  soloPorPedido: true,
  filas: [{ clave: "n:1", id: null, etiqueta: "", personas: "", precio: "" }],
  categorias: [],
  productos: [],
};

export function formDe(t: TablaTamanos): FormTabla {
  return {
    nombre: t.nombre,
    soloPorPedido: t.soloPorPedido,
    filas: t.opciones.map((o) => ({
      clave: `t:${o.id}`,
      id: o.id,
      etiqueta: o.etiqueta,
      personas: o.personas == null ? "" : String(o.personas),
      precio: montoParaEditar(o.precio),
    })),
    categorias: t.asignaciones.flatMap((a) => (a.categoriaId != null ? [a.categoriaId] : [])),
    productos: t.asignaciones.flatMap((a) => (a.productoId != null ? [a.productoId] : [])),
  };
}

const nombreAutomatico = (personas: string) =>
  personas ? `${personas} ${personas === "1" ? "persona" : "personas"}` : "";

/** Escribir las personas completa el nombre del tamaño mientras nadie escribió otro. */
export function conPersonas(f: FilaTamano, texto: string): FilaTamano {
  const personas = texto.replace(/\D/g, "").slice(0, 5);
  const automatico = !f.etiqueta || f.etiqueta === nombreAutomatico(f.personas);
  return { ...f, personas, etiqueta: automatico ? nombreAutomatico(personas) : f.etiqueta };
}

/** Los mismos límites del servidor; null = se puede guardar. */
export function errorDeTabla(f: FormTabla): string | null {
  const nombre = f.nombre.trim();
  if (!nombre) return "Poné un nombre a la lista.";
  if (nombre.length > 60) return "El nombre de la lista es muy largo (60 letras como mucho).";
  if (f.filas.length === 0) return "Agregá al menos un tamaño.";
  if (f.filas.length > MAXIMO_DE_TAMANOS) return `Una lista admite hasta ${MAXIMO_DE_TAMANOS} tamaños.`;
  const vistas = new Set<string>();
  for (const fila of f.filas) {
    const etiqueta = fila.etiqueta.trim();
    if (!etiqueta) return "Hay un tamaño sin nombre.";
    if (etiqueta.length > 40) return `«${etiqueta}»: el nombre es muy largo (40 letras como mucho).`;
    const clave = etiqueta.toLocaleLowerCase("es");
    if (vistas.has(clave)) return `«${etiqueta}» está repetido.`;
    vistas.add(clave);
    const precio = leerMonto(fila.precio);
    if (precio == null || aCentavos(precio) <= 0 || precio > PRECIO_MAXIMO)
      return `«${etiqueta}»: poné un precio mayor a 0, con dos decimales como mucho.`;
    if (fila.personas && Number(fila.personas) < 1) return `«${etiqueta}»: las personas tienen que ser 1 o más.`;
    if (Number(fila.personas) > 10_000) return `«${etiqueta}»: son demasiadas personas.`;
  }
  return null;
}

/** El cuerpo de `POST` y `PATCH`: las listas viajan completas y los tamaños con su `id`. */
export function cuerpoDeTabla(f: FormTabla): TablaTamanosInput {
  return {
    nombre: f.nombre.trim(),
    soloPorPedido: f.soloPorPedido,
    opciones: f.filas.map((fila) => ({
      ...(fila.id != null ? { id: fila.id } : {}),
      etiqueta: fila.etiqueta.trim(),
      // `null` borra las personas de un tamaño que las tenía.
      personas: fila.personas ? Number(fila.personas) : null,
      precio: aCentavos(leerMonto(fila.precio) ?? 0),
    })),
    asignaciones: [
      ...f.categorias.map((categoriaId) => ({ categoriaId })),
      ...f.productos.map((productoId) => ({ productoId })),
    ],
  };
}
