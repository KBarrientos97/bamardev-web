import { fmtCantidad, fmtCosto, fmtFecha, fmtMoney } from "../../../lib/format";
import type { CeldaPdf, DocumentoPdf, FilaPdf, GrupoPdf } from "../../../lib/pdf/tablaPdf";
import type { CuentasClaras, GastoPorVenir, ProductoAReponer } from "./apiPlata";
import { textoTurno } from "./plata.datos";

/**
 * «Cuentas claras» sin la pantalla: cómo se dice cada cosa y el PDF. Las
 * cuentas son del backend (`src/plata/cuentas.ts`): acá no se suma nada.
 */

/** «+10,8 %», «−12,5 %»; sin cambio, vacío. */
export function fmtVariacion(pct: number): string {
  if (pct === 0) return "";
  const n = Math.abs(pct).toLocaleString("es-BO", { maximumFractionDigits: 1 });
  return `${pct > 0 ? "+" : "−"}${n} %`;
}

/** «miércoles 16 de diciembre». */
export function diaLargo(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(a, m - 1, d)
    .toLocaleDateString("es-BO", { weekday: "long", day: "numeric", month: "long" })
    .replace(",", "");
}

export const unidades = (n: number) => `${fmtCantidad(n)} ${n === 1 ? "unidad" : "unidades"}`;

/** «Había 36 · entraron 12 · salieron 38 · quedan 10». */
export function textoStock(p: Pick<ProductoAReponer, "habia" | "entraron" | "salieron" | "hay">, separador = " · "): string {
  return [
    `Había ${fmtCantidad(p.habia)}`,
    p.entraron !== 0 ? `entraron ${fmtCantidad(p.entraron)}` : null,
    `salieron ${fmtCantidad(p.salieron)}`,
    `quedan ${fmtCantidad(p.hay)}`,
  ]
    .filter(Boolean)
    .join(separador);
}

/** Cómo se llama lo que se movió por los costos. */
export const tituloPorCostos = (n: number) => (n < 0 ? "Bajaron los costos" : "Subieron los costos");

/** ¿Tiene más decimales de los que se ven? (190 ÷ 12 = 15,8333…). */
const redondeado = (x: number) => Math.abs(Math.round(x * 100) / 100 - x) > 0.00005;

/** ¿Algún costo de los que se ven está redondeado? */
export function hayCostoRedondeado(c: CuentasClaras): boolean {
  return c.reposicion.grupos.some((g) => g.productos.some((p) => redondeado(p.costoInicial) || redondeado(p.costoHoy)));
}

/** «Bs 15,8333» si el costo no es justo; si no, «Bs 14,29»: en el papel, faltan × costo da el total. */
const costoExacto = (x: number) =>
  redondeado(x) ? `Bs ${x.toLocaleString("es-BO", { minimumFractionDigits: 4, maximumFractionDigits: 4 })}` : fmtCosto(x);

export interface Estado {
  tono: "bien" | "sobra" | "falta" | "sin";
  titulo: string;
  texto: string;
}

/** Lo que hay contra lo que debería haber, dicho en palabras. */
export function estadoDe(c: CuentasClaras): Estado {
  if (c.diferencia == null) {
    return {
      tono: "sin",
      titulo: "Falta contar la plata",
      texto: "Decí en «Cuánto hay» lo que tenés en el QR y en efectivo, y acá te digo si cuadra.",
    };
  }
  if (Math.abs(c.diferencia) < 0.005) {
    return { tono: "bien", titulo: "Cuadra", texto: "Lo que hay es justo lo que debería haber." };
  }
  const porque =
    c.sinAnotar > 0 || c.sinCargar > 0
      ? ""
      : (c.diferencia > 0
          ? " Puede ser un gasto o un retiro cargado que todavía no salió, o una venta que no se cargó."
          : " Puede ser un gasto, una compra o un retiro que no se cargó.") +
        // Con un día elegido a mano, la plata de ese día también la pusieron a mano.
        (c.desdeElegido ? ` Fijate también que el ${diaLargo(c.desde)} ya hubiera ${fmtMoney(c.plataInicial)}.` : "");
  return c.diferencia > 0
    ? { tono: "sobra", titulo: `Sobran ${fmtMoney(c.diferencia)}`, texto: `Hay más de lo que debería.${porque}` }
    : { tono: "falta", titulo: `Faltan ${fmtMoney(-c.diferencia)}`, texto: `Hay menos de lo que debería.${porque}` };
}

/** «Bs 100,00», o «sin monto» si todavía no llegó la factura. */
export const montoDe = (g: GastoPorVenir) => (g.monto == null ? "sin monto" : fmtMoney(g.monto));

// ───────────────────────── El PDF ─────────────────────────

/** La Helvetica del PDF no tiene el signo menos «−»: va con guion. */
const pdf = (texto: string) => texto.replace(/−/g, "-");
const conSigno = (n: number) => (n < 0 ? `-${fmtMoney(-n)}` : fmtMoney(n));
const vacias = (total: string): CeldaPdf[] => [{ texto: "" }, { texto: "" }, { texto: total }];

/**
 * El papel para los socios, en el mismo orden que la pantalla: la plata, de
 * dónde sale, para qué es y, al final, producto por producto con el total del
 * costo de reponer («al final el total del costo, por favor», Kevin, 25-dic).
 */
export function documentoCuentas(c: CuentasClaras, o: { negocio?: string | null }): DocumentoPdf {
  const d = c.destino;
  const r = c.reposicion;
  const fila = (nombre: string, monto: string, detalle?: string): FilaPdf => ({ nombre, detalle, celdas: vacias(monto) });
  const conFecha = (gs: GastoPorVenir[]) =>
    gs.map((g) => fila(g.dia ? `${g.concepto} (${fmtFecha(g.dia)})` : g.concepto, montoDe(g)));
  // Con pocos, los gastos por pagar van en su renglón; con más, en su propia lista.
  const pocos = c.porPagar.length <= 3;

  const grupos: GrupoPdf[] = [];
  if (c.hay.total != null) {
    grupos.push({
      titulo: "La plata que hay",
      ...(c.turno ? { nota: pdf(`${textoTurno(c.turno)}. Entra cuando cierren la caja`) } : {}),
      celdas: vacias(fmtMoney(c.hay.total)),
      filas: [fila("En el QR", fmtMoney(c.hay.qr)), fila("En efectivo", fmtMoney(c.hay.efectivo))],
    });
  }
  grupos.push({
    titulo: "De dónde sale",
    celdas: vacias(fmtMoney(c.deberia)),
    filas: c.lineas.map((l) =>
      fila(
        l.titulo,
        conSigno(l.monto),
        l.detalle.length > 0 && l.detalle.length <= 3
          ? l.detalle.map((x) => `${x.titulo} ${fmtMoney(Math.abs(x.monto))}`).join(" · ")
          : undefined,
      ),
    ),
  });
  grupos.push({
    titulo: "Para qué es",
    celdas: vacias(fmtMoney(c.hay.total ?? c.deberia)),
    filas: [
      fila("Reponer la mercadería", fmtMoney(d.reponer), `${unidades(r.unidades)}, a lo que cuestan hoy`),
      fila(
        "Sueldos y gastos por pagar",
        fmtMoney(d.porPagar),
        pocos && c.porPagar.length > 0
          ? c.porPagar.map((g) => (g.monto == null ? `${g.concepto} sin monto` : `${g.concepto} ${fmtMoney(g.monto)}`)).join(" · ")
          : undefined,
      ),
      fila("Cambio que queda en la caja", fmtMoney(d.fondo)),
      fila(d.libre < 0 ? "No alcanza: faltan" : "Queda libre", conSigno(d.libre)),
    ],
  });
  if (!pocos) {
    grupos.push({ titulo: "Por pagar", celdas: vacias(fmtMoney(d.porPagar)), filas: conFecha(c.porPagar) });
  }
  if (c.viene.length > 0) {
    grupos.push({
      titulo: "Lo que viene en 30 días",
      sinPartir: true,
      celdas: vacias(fmtMoney(d.viene)),
      filas: [
        ...conFecha(c.viene),
        fila(d.despues < 0 ? "Falta juntar para cubrirlo" : "Quedaría para repartir", fmtMoney(Math.abs(d.despues))),
      ],
    });
  }

  // La suma va debajo del título y no en su propio grupo: suelta al final, abría otra hoja para dos renglones.
  grupos.push({
    titulo: `Para volver a tener lo mismo que el ${diaLargo(c.desde)}`,
    aclaracion:
      r.porCostos === 0
        ? "A lo que cuesta hoy cada producto"
        : `A los costos del inicio ${fmtMoney(r.alInicio)} ${r.porCostos > 0 ? "+ lo que subieron" : "- lo que bajaron"} ${fmtMoney(Math.abs(r.porCostos))} = ${fmtMoney(r.aHoy)}`,
    celdas: vacias(""),
    filas: [],
  });
  for (const g of r.grupos) {
    grupos.push({
      titulo: g.categoria,
      celdas: [{ texto: fmtCantidad(g.unidades) }, { texto: "" }, { texto: fmtMoney(g.aHoy) }],
      filas: g.productos.map((p) => ({
        nombre: p.nombre,
        detalle: [
          textoStock(p, ", "),
          p.variacion !== 0 ? `antes ${fmtCosto(p.costoInicial)} (${pdf(fmtVariacion(p.variacion))})` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        celdas: [{ texto: fmtCantidad(p.falta) }, { texto: costoExacto(p.costoHoy) }, { texto: fmtMoney(p.aHoy) }],
      })),
    });
  }
  // En la tabla y no en las notas del pie: el PDF descarta las notas que no entran en la última hoja.
  if (r.sinCosto.length > 0) {
    grupos.push({
      titulo: "Sin costo cargado (no suman)",
      celdas: vacias(""),
      filas: r.sinCosto.map((p) => ({
        nombre: p.nombre,
        celdas: [{ texto: fmtCantidad(p.falta) }, { texto: "" }, { texto: "-" }],
      })),
    });
  }

  const estado = estadoDe(c);
  return {
    titulo: "Cuentas claras",
    negocio: o.negocio,
    subtitulo: `Desde el ${diaLargo(c.desde)} hasta el ${fmtFecha(c.hoy)}`,
    resumen:
      c.hay.total != null
        ? `Hay ${fmtMoney(c.hay.total)} · debería haber ${fmtMoney(c.deberia)} · ${estado.titulo}`
        : `Debería haber ${fmtMoney(c.deberia)}`,
    columnas: ["CONCEPTO", "FALTAN", "COSTO HOY", "TOTAL"],
    grupos,
    total: {
      etiqueta: "TOTAL PARA REPONER",
      celdas: [{ texto: fmtCantidad(r.unidades) }, { texto: "" }, { texto: fmtMoney(r.aHoy) }],
    },
    notas: [
      "La compra de mercadería se resta una sola vez, cuando entra al inventario. Para reponer se usa lo que cuesta hoy cada producto: el de su última compra.",
    ],
  };
}

export const NOTA_REDONDEO =
  "El costo de cada unidad se ve con dos decimales, pero la cuenta usa el exacto (por ejemplo, una caja de 12 a Bs 190,00 sale a Bs 15,8333 cada una).";
