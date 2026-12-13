import type { NombreIcono } from "../../../components/Icon";

/**
 * Los tipos de mesa que se ofrecen al agregar uno nuevo en Tarifas. Un billar
 * puede tener también un cacho, cartas o un futbolín: se cobran por hora igual
 * que el pool (decisión del dueño, 12-dic), así que son un tipo más con su
 * tarifa, sin lógica propia.
 */
export interface TipoPredefinido {
  codigo: string;
  nombre: string;
  icono: NombreIcono;
}

/**
 * La bola es el genérico: los de billar y los que no conocemos. El Cacho salía con
 * la bola de billar (el probador, 12-dic), así que cacho y dados tienen su dado.
 */
const GENERICO: NombreIcono = "bola";

export const TIPOS_PREDEFINIDOS: TipoPredefinido[] = [
  { codigo: "cacho", nombre: "Cacho", icono: "dado" },
  { codigo: "cartas", nombre: "Cartas", icono: GENERICO },
  { codigo: "domino", nombre: "Dominó", icono: GENERICO },
  { codigo: "snooker", nombre: "Snooker", icono: "bola" },
  { codigo: "futbolin", nombre: "Futbolín", icono: GENERICO },
  { codigo: "ping-pong", nombre: "Ping-pong", icono: GENERICO },
  { codigo: "consola", nombre: "Consola", icono: "pantalla" },
];

/** El ícono del tipo; los de billar (`pool`, `carambola`…) y los que no se conocen, la bola. */
export function iconoDeTipo(codigo: string): NombreIcono {
  return TIPOS_PREDEFINIDOS.find((t) => t.codigo === codigo)?.icono ?? GENERICO;
}

/** Los largos que acepta el servidor para el código de un tipo. */
const LARGO_MAX_CODIGO = 40;

/**
 * El código de un tipo desde su nombre: minúsculas, sin tildes, espacios a
 * guion y sólo `[a-z0-9-]`, hasta 40 letras. Si choca con uno que ya existe se
 * le suma `-2`, `-3`… : el servidor crea un tipo nuevo por cada código que no
 * conoce, y uno repetido PISARÍA las tarifas del que ya está.
 */
export function codigoDeNombre(nombre: string, existentes: string[]): string {
  const base =
    nombre
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-]/g, "")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, LARGO_MAX_CODIGO - 4) || "tipo";
  if (!existentes.includes(base)) return base;
  for (let n = 2; ; n++) {
    const candidato = `${base}-${n}`;
    if (!existentes.includes(candidato)) return candidato;
  }
}

/** Lo que falta ofrecer: los predefinidos cuyo código todavía no está entre los tipos. */
export function predefinidosQueFaltan(existentes: string[]): TipoPredefinido[] {
  return TIPOS_PREDEFINIDOS.filter((t) => !existentes.includes(t.codigo));
}

/** El servidor no acepta más de 10 tipos en un guardado. */
export const MAX_TIPOS = 10;
