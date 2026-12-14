/**
 * La lista de espera del salón (F), pura: cuánto lleva esperando cada uno, el
 * enlace de WhatsApp para avisarle y qué mesa que se liberó es para quién.
 *
 * No es una reserva: no tiene hora ni mesa. Es el orden de llegada, para no
 * olvidarse de nadie un viernes lleno.
 */

/** Un lugar en la espera, como lo manda `GET /billar/espera`. */
export interface Espera {
  id: number;
  nombre: string;
  telefono: string | null;
  personas: number | null;
  /** El tipo de mesa que prefiere; null = cualquiera. */
  tipoCodigo: string | null;
  nota: string | null;
  /** ISO. */
  creadoEn: string;
}

/** Cuántas personas caben en la franja de la TV antes de cortarla con «…». */
export const MAX_EN_FRANJA = 8;

/**
 * «hace 12 min». Menos de un minuto es «recién»: «hace 0 min» se lee como un
 * error. Pasada la hora, «hace 1 h 5 min».
 */
export function tiempoDeEspera(desdeMs: number, ahoraMs: number): string {
  const min = Math.max(0, Math.floor((ahoraMs - desdeMs) / 60_000));
  if (min < 1) return "recién";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `hace ${h} h` : `hace ${h} h ${m} min`;
}

/**
 * El enlace de WhatsApp para avisarle que su mesa está lista, o null si no hay
 * un teléfono usable. Un celular boliviano de 8 dígitos lleva 591 adelante: sin
 * el código de país, `wa.me` abre un chat con un número que no existe. Lo que
 * ya viene con código (591…) o de otro país (más de 8 dígitos) no se toca.
 */
export function enlaceWhatsapp(telefono: string | null | undefined, nombre: string): string | null {
  const digitos = (telefono ?? "").replace(/\D/g, "");
  if (digitos.length < 8) return null;
  const numero = digitos.length === 8 ? `591${digitos}` : digitos;
  const texto = `Hola ${nombre.trim()}, tu mesa ya está lista. ¡Te esperamos!`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

/** El primer nombre: la TV la ve todo el salón, así que no lleva apellidos. */
export function primerNombre(nombre: string): string {
  return nombre.trim().split(/\s+/)[0] ?? "";
}

/**
 * La franja de la TV: «Juan · María · Pedro». Más de `max` se corta con «+N»
 * (una franja que no entra se parte en dos renglones y tapa el pie de tarifas).
 * Vacía si no hay nadie: la TV no muestra una franja sin contenido.
 */
export function textoFranjaEspera(nombres: string[], max = MAX_EN_FRANJA): string {
  const limpios = nombres.map(primerNombre).filter(Boolean);
  if (limpios.length === 0) return "";
  const vistos = limpios.slice(0, max).join(" · ");
  return limpios.length > max ? `${vistos} · +${limpios.length - max}` : vistos;
}

/** «Juan (3 personas)» / «Juan (1 persona)» / «Juan». */
export function descripcionDeEspera(f: Pick<Espera, "nombre" | "personas">): string {
  if (!f.personas) return f.nombre;
  return `${f.nombre} (${f.personas} ${f.personas === 1 ? "persona" : "personas"})`;
}

/**
 * El primero de la fila al que le sirve una mesa de ese tipo: el que pidió ese
 * tipo, o el que no pidió ninguno. Saltear a alguien por su preferencia es
 * correcto (no se lo sienta en cacho si pidió pool), pero la lista sigue en
 * orden de llegada entre los que sí sirven.
 */
export function siguienteParaTipo(lista: Espera[], tipoMesa: string): Espera | null {
  return lista.find((f) => !f.tipoCodigo || f.tipoCodigo === tipoMesa) ?? null;
}

/** Lo mínimo de una mesa que miran estas cuentas. */
interface MesaLiviana {
  id: number;
  estado: string;
}

/**
 * Las mesas que pasaron a LIBRE entre dos fotos del tablero. Sin foto anterior
 * (el primer tablero) no hay ninguna: abrir la pantalla con tres mesas libres
 * no es «se liberó» nada. Una mesa que no estaba antes (recién creada) tampoco.
 */
export function mesasLiberadas(antes: Record<number, string> | null, mesas: MesaLiviana[]): number[] {
  if (!antes) return [];
  return mesas.filter((m) => m.estado === "libre" && antes[m.id] !== undefined && antes[m.id] !== "libre").map((m) => m.id);
}

/** La foto de los estados, para compararla con la del tablero que viene. */
export function fotoDeEstados(mesas: MesaLiviana[]): Record<number, string> {
  return Object.fromEntries(mesas.map((m) => [m.id, m.estado]));
}

/**
 * Las mesas libres entre las que elegir para sentar a alguien: las de su tipo
 * preferido, o todas las libres si no pidió tipo o no hay de ése. `preferida`
 * dice si el filtro por tipo se aplicó, para avisarlo en pantalla.
 */
export function mesasParaSentar<M extends MesaLiviana & { tipo: string }>(
  mesas: M[],
  tipoPreferido: string | null,
): { mesas: M[]; preferida: boolean } {
  const libres = mesas.filter((m) => m.estado === "libre");
  if (!tipoPreferido) return { mesas: libres, preferida: false };
  const delTipo = libres.filter((m) => m.tipo === tipoPreferido);
  return delTipo.length > 0 ? { mesas: delTipo, preferida: true } : { mesas: libres, preferida: false };
}
