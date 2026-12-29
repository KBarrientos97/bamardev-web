import { ApiError } from "../api";
import type { NombreIcono } from "../../components/Icon";
import { horaNegocio } from "../agenda/horaAgenda";
import type { Especie, EstadoAbierto, EstadoEstadia, Tamano } from "./apiJaulas";

/**
 * Lo que decide la web de las jaulas sin pantallas de por medio: los textos,
 * los colores, qué jaula sugerir y qué hacer con cada error del backend.
 * Aparte para probarlo sin dibujar nada.
 */

export const TAMANOS: Tamano[] = ["CHICO", "MEDIANO", "GRANDE"];
export const ESPECIES: Especie[] = ["PERRO", "GATO"];
export const ESTADOS: EstadoAbierto[] = ["EN_ESPERA", "EN_SERVICIO", "LISTO"];

/** La jaula es femenina y la mascota no: «Jaula chica», «perro chico». */
const TAMANO_JAULA: Record<Tamano, string> = { CHICO: "Chica", MEDIANO: "Mediana", GRANDE: "Grande" };
const TAMANO_MASCOTA: Record<Tamano, string> = { CHICO: "Chico", MEDIANO: "Mediano", GRANDE: "Grande" };

export const textoTamanoJaula = (t: Tamano | string): string => TAMANO_JAULA[t as Tamano] ?? t;
export const textoTamanoMascota = (t: Tamano | string): string => TAMANO_MASCOTA[t as Tamano] ?? t;

export const textoEspecie = (e: Especie | string): string => (e === "GATO" ? "Gato" : "Perro");
export const iconoEspecie = (e: Especie | string): NombreIcono => (e === "GATO" ? "gato" : "perro");

/**
 * Cada estado con su color fijo, el mismo en todas las pantallas: amarillo
 * mientras espera, azul en el baño y verde cuando ya la pueden retirar (lo
 * que la recepción busca con la vista cuando llega el dueño).
 */
const ESTADO_INFO: Record<EstadoEstadia, { texto: string; chip: string; borde: string }> = {
  EN_ESPERA: { texto: "Esperando", chip: "bg-warning-bg text-warning-text", borde: "border-amber-300" },
  EN_SERVICIO: { texto: "En baño", chip: "bg-info-bg text-info-text", borde: "border-sky-300" },
  LISTO: { texto: "Lista para retirar", chip: "bg-primary-50 text-primary-700", borde: "border-primary" },
  RETIRADO: { texto: "Retirada", chip: "bg-slate-100 text-texto-3", borde: "border-borde" },
};

export const textoEstado = (e: EstadoEstadia | string): string => ESTADO_INFO[e as EstadoEstadia]?.texto ?? e;
export const claseChipEstado = (e: EstadoEstadia | string): string =>
  ESTADO_INFO[e as EstadoEstadia]?.chip ?? ESTADO_INFO.RETIRADO.chip;
export const claseBordeEstado = (e: EstadoEstadia | string): string =>
  ESTADO_INFO[e as EstadoEstadia]?.borde ?? ESTADO_INFO.RETIRADO.borde;

function rango(t: Tamano | string): number {
  const i = TAMANOS.indexOf(t as Tamano);
  return i < 0 ? 0 : i;
}

/** ¿La mascota entra en la jaula? La misma regla que el backend (`reglas.ts`). */
export function entraEn(mascota: Tamano | string, jaula: Tamano | string): boolean {
  return rango(mascota) <= rango(jaula);
}

/**
 * La jaula a proponer: la libre MÁS CHICA donde entra, para no ocupar una
 * grande con un gato y quedarse sin lugar para el perro grande que llega
 * después. Empata por el orden de la lista. Es la regla del backend copiada:
 * el tablero ya trae la `sugerida` de las citas, pero quien llega sin cita se
 * elige acá, sin otra consulta.
 */
export function sugerirJaula<J extends { id: number; tamano: Tamano | string; orden: number; ocupada: boolean }>(
  jaulas: readonly J[],
  tamanoMascota: Tamano | string,
): J | null {
  const candidatas = jaulas
    .filter((j) => !j.ocupada && entraEn(tamanoMascota, j.tamano))
    .sort((a, b) => rango(a.tamano) - rango(b.tamano) || a.orden - b.orden || a.id - b.id);
  return candidatas[0] ?? null;
}

/** «hace 5 min», «hace 1 h 10 min»: cuánto lleva en la jaula. */
export function textoHace(minutos: number): string {
  const m = Math.max(0, Math.floor(minutos));
  if (m < 1) return "recién";
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  const resto = m % 60;
  return resto ? `hace ${h} h ${resto} min` : `hace ${h} h`;
}

/** «45 min», «2 h 5 min»: lo que estuvo, en el historial. */
export function textoDuracion(minutos: number): string {
  const m = Math.max(0, Math.floor(minutos));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const resto = m % 60;
  return resto ? `${h} h ${resto} min` : `${h} h`;
}

/** La hora del negocio de un instante en ms (`15:01`), escrita como en la agenda. */
export function horaDe(ms: number | null | undefined): string {
  if (ms == null) return "—";
  // `toLocaleTimeString("es-BO")` a secas decía «03:01 p. m.».
  return horaNegocio(new Date(ms).toISOString());
}

/**
 * Qué hacer con un error de meter o mover una mascota:
 *  - `CHICA`: la jaula le queda chica. Se muestra el mensaje y se ofrece
 *    «Meter igual», que manda lo mismo con `forzar: true`.
 *  - `RETIRADA`: alguien ya la retiró (dos toques, u otra PC). No es un error
 *    para quien mira: se refresca el tablero sin decir nada.
 *  - `ERROR`: cualquier otro; el `message` del backend ya viene en español y
 *    se muestra tal cual.
 */
export type QueHacer = { tipo: "CHICA"; mensaje: string } | { tipo: "RETIRADA" } | { tipo: "ERROR"; mensaje: string };

export function queHacerCon(e: unknown, porDefecto = "No se pudo completar"): QueHacer {
  const mensaje = e instanceof Error && e.message ? e.message : porDefecto;
  if (e instanceof ApiError && e.codigo === "JAULA_CHICA") return { tipo: "CHICA", mensaje };
  if (e instanceof ApiError && e.codigo === "YA_RETIRADA") return { tipo: "RETIRADA" };
  return { tipo: "ERROR", mensaje };
}

/**
 * Subir o bajar una jaula en la lista: devuelve sólo las que cambian de
 * `orden`, ya numeradas 0, 1, 2… según la posición nueva. Renumera en vez de
 * intercambiar los dos valores porque las jaulas viejas pueden tener el mismo
 * orden (o huecos), y un intercambio entre dos iguales no movería nada.
 */
export function reordenar<J extends { id: number; orden: number }>(
  jaulas: readonly J[],
  id: number,
  hacia: "arriba" | "abajo",
): { id: number; orden: number }[] {
  const lista = [...jaulas];
  const i = lista.findIndex((j) => j.id === id);
  const destino = hacia === "arriba" ? i - 1 : i + 1;
  if (i < 0 || destino < 0 || destino >= lista.length) return [];
  [lista[i], lista[destino]] = [lista[destino], lista[i]];
  return lista.flatMap((j, pos) => (j.orden === pos ? [] : [{ id: j.id, orden: pos }]));
}

/** Lo que se tipea en el alta o la edición de una mascota. */
export interface FormMascota {
  nombre: string;
  especie: Especie | "";
  tamano: Tamano | "";
  raza: string;
  notas: string;
}

export const FORM_MASCOTA_VACIO: FormMascota = { nombre: "", especie: "", tamano: "", raza: "", notas: "" };

export function formDeMascota(m: {
  nombre: string;
  especie: Especie;
  tamano: Tamano;
  raza: string | null;
  notas: string | null;
}): FormMascota {
  return { nombre: m.nombre, especie: m.especie, tamano: m.tamano, raza: m.raza ?? "", notas: m.notas ?? "" };
}

/**
 * Lo que falta antes de mandar la mascota, o null si está completa. Perro o
 * gato y el tamaño no traen nada elegido de entrada a propósito: con «Perro» y
 * «Chico» por defecto, un apuro guardaba un labrador como perro chico y el
 * tablero le sugería la jaula más chica.
 */
export function faltaEnMascota(f: FormMascota): string | null {
  if (!f.nombre.trim()) return "Poné el nombre de la mascota.";
  if (!f.especie) return "Elegí si es perro o gato.";
  if (!f.tamano) return "Elegí el tamaño: chico, mediano o grande.";
  return null;
}

/** El cuerpo para el backend: raza y notas vacías van como null (las borra). */
export function cuerpoMascota(f: FormMascota): {
  nombre: string;
  especie: Especie;
  tamano: Tamano;
  raza: string | null;
  notas: string | null;
} {
  return {
    nombre: f.nombre.trim(),
    especie: f.especie as Especie,
    tamano: f.tamano as Tamano,
    raza: f.raza.trim() || null,
    notas: f.notas.trim() || null,
  };
}

/** La fecha de hoy en hora local (`yyyy-MM-dd`), para el historial. */
export const hoyLocal = (): string => new Date().toLocaleDateString("en-CA");
