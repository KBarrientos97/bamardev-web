import { parsearMonto } from "../../../lib/dinero";
import { fmtMoney } from "../../../lib/format";
import { CORTE_JORNADA_DEFECTO } from "../../../lib/jornada";
import { fmtTiempoFijo, MAX_FIJO_MIN, PASO_FIJO_MIN, precioDelTiempo, round2 } from "../calculo";
import { errorDeNumero, type DatosMesa, type EstadoBillar } from "../store";
import type { AjustesBillar, Mesa, Paquete, PinesBillar, Promo, TipoMesa } from "../tipos";

/**
 * Lo que se edita en Mesas de billar, como texto mientras se escribe ("2,5",
 * un campo vacío) y la conversión a lo que se guarda, con sus errores. Puro a
 * propósito: los mismos chequeos los repite el backend (`PUT /billar/admin/tipos`).
 */

// ── Números ─────────────────────────────────────────────────────────────────

/** Entero sin signo, o null. "30" sí; "30,5", "" y "-1" no. */
export function entero(texto: string): number | null {
  const t = texto.trim();
  return /^\d{1,4}$/.test(t) ? Number(t) : null;
}

/** Un número que puede tener coma decimal ("2,5" horas, "7,5" %). */
export function decimal(texto: string): number | null {
  return parsearMonto(texto);
}

// ── La mesa (Nueva mesa / Editar) ───────────────────────────────────────────

export type EstadoAdmin = DatosMesa["estado"];

export interface BorradorMesa {
  numero: string;
  alias: string;
  tipo: string;
  /** null = usa la tarifa del tipo. */
  tarifaPropia: string | null;
  estado: EstadoAdmin;
  motivo: string;
}

export function estadoAdminDe(m: Mesa): EstadoAdmin {
  if (m.inactiva) return "inactiva";
  return m.estado === "fuera" ? "fuera" : "activa";
}

export function borradorMesa(m: Mesa | null, numeroSugerido: number, tipoPorDefecto: string): BorradorMesa {
  if (!m) {
    return { numero: String(numeroSugerido), alias: "", tipo: tipoPorDefecto, tarifaPropia: null, estado: "activa", motivo: "" };
  }
  return {
    numero: String(m.id),
    alias: m.alias ?? "",
    tipo: m.tipo,
    tarifaPropia: m.tarifaPropia ? String(m.tarifaPropia) : null,
    estado: estadoAdminDe(m),
    motivo: m.fueraMotivo ?? "",
  };
}

export interface ErroresMesa {
  numero?: string;
  tarifa?: string;
}

/** `editando`: el número que tenía la mesa (para no chocar consigo misma). */
export function erroresMesa(b: BorradorMesa, e: EstadoBillar, editando: number | null): ErroresMesa {
  const out: ErroresMesa = {};
  const n = entero(b.numero);
  if (n === null) out.numero = "Poné un número de 1 a 999.";
  else if (n !== editando) {
    const error = errorDeNumero(e.admin.mesas, n);
    if (error) out.numero = error;
  }
  if (b.tarifaPropia !== null) {
    const t = decimal(b.tarifaPropia);
    if (t === null || t <= 0) out.tarifa = "Poné cuánto cobra por hora.";
  }
  return out;
}

export function datosMesa(b: BorradorMesa): DatosMesa {
  return {
    numero: entero(b.numero) ?? 0,
    alias: b.alias.trim() || undefined,
    tipo: b.tipo,
    tarifaPropia: b.tarifaPropia === null ? undefined : (decimal(b.tarifaPropia) ?? undefined),
    estado: b.estado,
    motivo: b.estado === "fuera" ? b.motivo.trim() || undefined : undefined,
  };
}

// ── Tarifas y paquetes ──────────────────────────────────────────────────────

/** Los bloques de cobro que se ofrecen (1 = por minuto). */
export const FRACCIONES = [1, 5, 10, 15, 30] as const;

/** Los minutos de aviso que se pueden prender, de más lejos a más cerca. */
export const MINUTOS_AVISO = [15, 10, 5, 3, 1] as const;

export interface BorradorPromo {
  id: string;
  nombre: string;
  desde: string;
  pct: string;
  activa: boolean;
  fijo: boolean;
  /** «Sólo algunos días y horas»: sin la casilla la promo rige siempre, como antes. */
  conHorario: boolean;
  /** 1 = lunes … 7 = domingo. */
  dias: number[];
  /** 'HH:MM', como lo da un campo type="time". */
  horaDesde: string;
  horaHasta: string;
}

export interface BorradorTipo {
  id: string;
  nombre: string;
  tarifa: string;
  fraccion: number;
  minimo: string;
  tolerancia: string;
  paquetes: Paquete[];
  promos: BorradorPromo[];
}

export interface BorradorTarifas {
  tipos: BorradorTipo[];
  avisos: number[];
  sonido: boolean;
  voz: boolean;
  pin: PinesBillar;
  /** A qué hora termina la jornada, en minutos (ver `TarjetaJornada`). */
  horaCorteMin: number;
  /** Aviso de mantenimiento: «cada N horas de juego»; vacío = sin aviso. */
  mantenimientoHoras: string;
  /** «Mirá tu cuenta»: prendido de fábrica (17-dic). */
  cuentaPublica: boolean;
}

const texto = (n: number) => String(n).replace(".", ",");

export function borradorTarifas(tipos: Record<string, TipoMesa>, ajustes: AjustesBillar): BorradorTarifas {
  return {
    tipos: Object.values(tipos).map((t) => ({
      id: t.id,
      nombre: t.nombre,
      // Con punto: el campo es type="number" (CampoBs), y Chrome descarta un
      // "22,5" y lo muestra vacío aunque el simulador use la tarifa.
      tarifa: String(t.tarifa),
      fraccion: t.fraccion,
      minimo: String(t.minimo),
      tolerancia: String(t.tolerancia),
      paquetes: [...t.paquetes].sort((a, b) => a.min - b.min),
      promos: t.promos.map(
        (p): BorradorPromo => ({
          id: p.id,
          nombre: p.nombre,
          desde: texto(p.desde),
          pct: texto(p.pct),
          activa: p.activa,
          fijo: p.fijo,
          conHorario: !!(p.dias?.length || p.horaDesde || p.horaHasta),
          dias: [...(p.dias ?? [])].sort((a, b) => a - b),
          horaDesde: p.horaDesde ?? "",
          horaHasta: p.horaHasta ?? "",
        }),
      ),
    })),
    avisos: [...ajustes.avisos].sort((a, b) => b - a),
    sonido: ajustes.sonido,
    voz: ajustes.voz,
    pin: { ...ajustes.pin },
    // Un backend anterior no lo manda: el de la columna, las 6:00.
    horaCorteMin: ajustes.horaCorteMin ?? CORTE_JORNADA_DEFECTO,
    mantenimientoHoras: ajustes.mantenimientoHoras != null ? String(ajustes.mantenimientoHoras) : "",
    cuentaPublica: ajustes.cuentaPublica === true,
  };
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Clave del error: "tarifa", "minimo", "tolerancia", "promo:<id>:desde"… */
export type ErroresTipo = Record<string, string>;

export function erroresTipo(b: BorradorTipo): ErroresTipo {
  const out: ErroresTipo = {};
  const tarifa = decimal(b.tarifa);
  if (tarifa === null || tarifa <= 0) out.tarifa = "Poné el precio por hora.";
  const minimo = entero(b.minimo);
  if (minimo === null || minimo > 600) out.minimo = "De 0 a 600 min.";
  const tol = entero(b.tolerancia);
  if (tol === null) out.tolerancia = "Poné los minutos de gracia (0 si no hay).";
  else if (b.fraccion === 1 && tol > 0) out.tolerancia = "Cobrando por minuto no hay tolerancia: dejala en 0.";
  else if (tol >= b.fraccion) out.tolerancia = `Tiene que ser menos que la fracción (${b.fraccion} min).`;
  for (const p of b.promos) {
    if (!p.nombre.trim()) out[`promo:${p.id}:nombre`] = "Ponele un nombre.";
    const desde = decimal(p.desde);
    // 0 vale: una hora feliz rige desde el primer minuto, sin esperar a la hora de juego.
    if (desde === null || desde < 0 || desde > 24) out[`promo:${p.id}:desde`] = "De 0 a 24 h.";
    const pct = decimal(p.pct);
    if (pct === null || pct <= 0 || pct > 90) out[`promo:${p.id}:pct`] = "De 1 a 90 %.";
    if (p.conHorario) {
      if (!p.dias.length) out[`promo:${p.id}:dias`] = "Elegí al menos un día.";
      if (!HORA.test(p.horaDesde) || !HORA.test(p.horaHasta)) out[`promo:${p.id}:horas`] = "Poné la hora de inicio y la de fin.";
      else if (p.horaDesde === p.horaHasta) out[`promo:${p.id}:horas`] = "La hora de inicio y la de fin no pueden ser iguales.";
    }
  }
  return out;
}

/** El tipo tal como se guarda, o null si tiene errores. */
export function tipoDeBorrador(b: BorradorTipo): TipoMesa | null {
  if (Object.keys(erroresTipo(b)).length) return null;
  return {
    id: b.id,
    nombre: b.nombre,
    tarifa: decimal(b.tarifa)!,
    fraccion: b.fraccion,
    minimo: entero(b.minimo)!,
    tolerancia: entero(b.tolerancia)!,
    paquetes: [...b.paquetes].sort((a, c) => a.min - c.min),
    promos: b.promos.map(
      (p): Promo => ({
        id: p.id,
        nombre: p.nombre.trim(),
        desde: decimal(p.desde)!,
        pct: decimal(p.pct)!,
        activa: p.activa,
        fijo: p.fijo,
        // Sólo con la casilla: sin ella el servidor guarda la promo de siempre.
        ...(p.conHorario ? { dias: [...p.dias].sort((a, c) => a - c), horaDesde: p.horaDesde, horaHasta: p.horaHasta } : {}),
      }),
    ),
  };
}

/** Lo que se entiende del tiempo de un paquete: los minutos y en qué unidad se leyó. */
export type TiempoLeido = { min: number; unidad: "h" | "min" | "h:min" } | { error: string };

/**
 * El tiempo de un paquete como lo escribe el administrador (27-oct). Miguel
 * pidió paquetes de 30 min y que el sistema se diera cuenta solo de si son
 * minutos u horas: un número hasta 24 son horas ("2", "1,5") y desde 30 son
 * minutos ("30", "90"); también "1:30", "2 h" y "45 min". Entre 24 y 30 no se
 * adivina. Siempre de media en media hora, de 30 min a 24 h.
 */
export function leerTiempoPaquete(texto: string): TiempoLeido | null {
  const t = texto.trim().toLowerCase().replace(/\s+/g, " ");
  if (!t) return null;
  let min: number;
  let unidad: "h" | "min" | "h:min";
  const hm = /^(\d{1,2}):([0-5]\d)$/.exec(t);
  const conUnidad = /^(\d+(?:[.,]\d+)?) ?(h|hs|hora|horas|m|min|mins|minuto|minutos)$/.exec(t);
  if (hm) {
    min = Number(hm[1]) * 60 + Number(hm[2]);
    unidad = "h:min";
  } else if (conUnidad) {
    const n = Number(conUnidad[1].replace(",", "."));
    unidad = conUnidad[2].startsWith("h") ? "h" : "min";
    min = unidad === "h" ? n * 60 : n;
  } else if (/^\d+(?:[.,]\d+)?$/.test(t)) {
    const n = Number(t.replace(",", "."));
    if (n > 24 && n < 30) return { error: "¿Horas o minutos? Hasta 24 son horas y desde 30, minutos." };
    unidad = n <= 24 ? "h" : "min";
    min = unidad === "h" ? n * 60 : n;
  } else {
    return { error: "Escribí el tiempo: 30 (minutos), 1 (hora) o 1,5 (hora y media)." };
  }
  min = Math.round(min * 1000) / 1000;
  if (min < PASO_FIJO_MIN || min > MAX_FIJO_MIN) return { error: "Los paquetes van de 30 min a 24 h." };
  if (!Number.isInteger(min / PASO_FIJO_MIN)) return { error: "De media en media hora: 30 min, 1 h, 1 h 30 min…" };
  return { min, unidad };
}

/** El error al agregar un paquete, o null. */
export function errorPaquete(tiempo: string, precio: string, paquetes: Paquete[]): string | null {
  const leido = leerTiempoPaquete(tiempo);
  if (!leido) return "Poné cuánto tiempo es: 30 (minutos), 1 (hora) o 1,5 (hora y media).";
  if ("error" in leido) return leido.error;
  const p = decimal(precio);
  if (p === null || p <= 0) return "Poné el precio del paquete.";
  if (paquetes.some((x) => x.min === leido.min))
    return `Ya hay un paquete de ${fmtTiempoFijo(leido.min)}: quitalo primero.`;
  return null;
}

/**
 * Los paquetes que nunca se van a usar: el tiempo fijo cobra la combinación
 * más barata (§5.3), así que uno más caro que su tiempo suelto (u otra
 * combinación) no sale nunca. Se avisa para que no parezca que no anda.
 */
export function paquetesQueNoConvienen(tarifa: number, paquetes: Paquete[]): { min: number; mejor: number }[] {
  const out: { min: number; mejor: number }[] = [];
  for (const p of paquetes) {
    const sinEl = precioDelTiempo(
      { id: "", nombre: "", tarifa, fraccion: 15, tolerancia: 0, minimo: 0, promos: [], paquetes: paquetes.filter((x) => x !== p) },
      p.min,
    ).precio;
    if (sinEl < p.precio) out.push({ min: p.min, mejor: sinEl });
  }
  return out;
}

/** "Promo 3 h o más": el nombre que se sugiere y que sigue a las horas mientras no se lo cambie. */
export function nombrePromo(desde: string): string {
  // Desde 0 horas no es «promo 0 h o más»: es una hora feliz.
  if (decimal(desde) === 0) return "Hora feliz";
  return `Promo ${desde.trim() || "?"} h o más`;
}

export function nuevaPromo(promos: BorradorPromo[], id: string): BorradorPromo {
  const mayor = Math.max(2, ...promos.map((p) => decimal(p.desde) ?? 0));
  const desde = String(Math.min(24, Math.floor(mayor) + 1));
  return {
    id,
    nombre: nombrePromo(desde),
    desde,
    pct: "10",
    activa: true,
    fijo: false,
    conHorario: false,
    dias: [],
    horaDesde: "",
    horaHasta: "",
  };
}

const DIAS_CORTOS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

/** "lun, mar y mié" (los días de una promo de horario, en el orden de la semana). */
export function textoDias(dias: number[]): string {
  const nombres = [...dias].sort((a, b) => a - b).map((d) => DIAS_CORTOS[d - 1]).filter(Boolean);
  if (nombres.length <= 1) return nombres.join("");
  return `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
}

/** "Ej.: 3 h a Bs 20,00/h = Bs 60,00 →" y "Bs 54,00" (el resultado va resaltado), más el horario si lo tiene. */
export function ejemploPromo(
  tarifa: number | null,
  p: BorradorPromo,
): { cuenta: string; total: string; horario?: string } | null {
  const desde = decimal(p.desde);
  const pct = decimal(p.pct);
  if (tarifa === null || desde === null || pct === null || desde < 0 || pct <= 0 || pct > 90) return null;
  // Con 0 h el ejemplo sería «0 h = Bs 0»: se muestra con la primera hora.
  const horas = desde === 0 ? 1 : desde;
  const bruto = round2(tarifa * horas);
  const horario =
    p.conHorario && p.dias.length && HORA.test(p.horaDesde) && HORA.test(p.horaHasta) && p.horaDesde !== p.horaHasta
      ? `Mesas que se abren ${textoDias(p.dias)} de ${p.horaDesde} a ${p.horaHasta}: ${texto(pct)} % menos en el tiempo`
      : undefined;
  return {
    cuenta: `Ej.: ${texto(horas)} h a ${fmtMoney(tarifa)}/h = ${fmtMoney(bruto)} →`,
    total: fmtMoney(round2(bruto - (bruto * pct) / 100)),
    ...(horario ? { horario } : {}),
  };
}

/**
 * Cuándo vale una promo, para el simulador: «sólo lun, mar y mié de 14:00 a 18:00».
 * Null si rige siempre. El probador (12-dic) vio la «Hora feliz» en el simulador
 * como si valiera a toda hora, y el simulador no mira el reloj.
 */
export function cuandoValePromo(p: { dias?: number[]; horaDesde?: string; horaHasta?: string }): string | null {
  const dias = p.dias?.length ? `${textoDias(p.dias)}` : "";
  const horas = p.horaDesde && p.horaHasta ? `de ${p.horaDesde} a ${p.horaHasta}` : "";
  if (!dias && !horas) return null;
  return `sólo ${[dias, horas].filter(Boolean).join(" ")}`;
}
