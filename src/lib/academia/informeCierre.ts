import { fmtMoney } from "../format";
import type { CeldaPdf, DocumentoPdf, FilaPdf, GrupoPdf } from "../pdf/tablaPdf";
import { tituloMes } from "./calendario";
import { aPagarDe, datosClases, textoAtrasos, textoPagado } from "./pagosDocente";
import type { LineaPlanilla, PlanillaDocente } from "./tipos";
import {
  cursosDePlanilla,
  montoConSigno,
  textoCobroPlanilla,
  textoFormaPago,
  textoMotivoAjuste,
  textoMotivoNoPago,
  textoPagoLinea,
} from "./vista";

/**
 * El informe de cómo cerró el mes un docente (3-dic): lo que se le paga y de
 * dónde sale, y aparte lo que no le sumó y por qué. Se arma en el momento para
 * pasárselo; no se guarda en ningún lado.
 */

/** «Cierre Juan Pérez - Diciembre 2026.pdf»: sin lo que un sistema de archivos no admite. */
export function nombreInforme(docente: string, mes: string): string {
  const nombre = docente.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "docente";
  return `Cierre ${nombre} - ${tituloMes(mes)}.pdf`;
}

const celda = (texto: string, tono?: CeldaPdf["tono"]): CeldaPdf => ({ texto, tono });
const suma = (xs: LineaPlanilla[]) => xs.reduce((t, l) => t + l.monto, 0);

function detalleDe(l: LineaPlanilla, extra?: string | null): string {
  return [`M${l.materia.orden} ${l.materia.nombre}`, textoFormaPago(l.formaPago), extra].filter(Boolean).join(" · ");
}

/** Las líneas que le suman, juntas por grupo y en el orden en que llegan. */
function porGrupo(lineas: LineaPlanilla[]): GrupoPdf[] {
  const grupos = new Map<string, LineaPlanilla[]>();
  for (const l of lineas) grupos.set(l.grupo.nombre, [...(grupos.get(l.grupo.nombre) ?? []), l]);
  return [...grupos].map(([titulo, xs]) => ({
    titulo,
    celdas: [celda(""), celda(""), celda(fmtMoney(suma(xs)))],
    filas: xs.map((l) => ({
      nombre: l.alumno.nombre,
      detalle: detalleDe(l),
      celdas: [celda(fmtMoney(l.cobradoModulo)), celda(textoPagoLinea(l)), celda(fmtMoney(l.monto))],
    })),
  }));
}

/** Lo que no le sumó este mes: una sección aparte, con lo que sumaría en gris. */
function sinSumar(titulo: string, aclaracion: string, lineas: LineaPlanilla[], pagado: (l: LineaPlanilla) => number): GrupoPdf[] {
  if (!lineas.length) return [];
  const filas: FilaPdf[] = lineas.map((l) => ({
    nombre: l.alumno.nombre,
    detalle: detalleDe(l, l.motivoNoPago ? `Motivo: ${textoMotivoNoPago(l.motivoNoPago)}` : null),
    celdas: [
      celda(fmtMoney(pagado(l))),
      celda(textoPagoLinea(l), "apagado"),
      celda((l.montoPotencial ?? 0) > 0 ? fmtMoney(l.montoPotencial ?? 0) : "—", "apagado"),
    ],
  }));
  return [{ titulo, aclaracion, celdas: [celda(""), celda(""), celda("")], filas }];
}

export function documentoInforme(d: PlanillaDocente, negocio: string | null | undefined): DocumentoPdf {
  const r = d.resumen;
  const monto = aPagarDe({ liquido: r.liquido, aPagar: d.aPagar });
  const estado = d.estado === "PAGADA" ? textoPagado(d.pago, d.pagadaEn) || "Pagada" : "Cerrada, falta pagar";
  const fuera = d.fueraDePlazo ?? [];
  const ajustes = d.ajustes ?? [];
  const clases = datosClases(d.clases);
  const grupos: GrupoPdf[] = [
    ...porGrupo(d.cuentan),
    ...(d.atrasados.length
      ? [{ ...porGrupo(d.atrasados.map((l) => ({ ...l, grupo: { ...l.grupo, nombre: "Atrasados de meses anteriores" } })))[0] }]
      : []),
    ...(ajustes.length
      ? [
          {
            titulo: "Ajustes",
            celdas: [celda(""), celda(""), celda(montoConSigno(suma(ajustes)))],
            filas: ajustes.map((l) => ({
              nombre: l.alumno.nombre,
              detalle: textoMotivoAjuste(l),
              celdas: [celda(fmtMoney(l.cobradoModulo)), celda(textoPagoLinea(l)), celda(montoConSigno(l.monto), l.monto < 0 ? "negativo" : undefined)],
            })),
          },
        ]
      : []),
  ];
  const noSumaron = [
    ...sinSumar("Postergados", "Abonaron a medias: se paga el mes en que completen.", d.postergados, (l) => l.abonado),
    ...sinSumar(
      "Sin pagar",
      "No pagaron el módulo: no suma.",
      d.sinPagar.filter((l) => !fuera.length || !l.fueraDePlazo),
      (l) => l.abonado,
    ),
    ...sinSumar("Fuera de plazo", "Pagaron después de la fecha tope: no se paga.", fuera, (l) => l.abonado),
  ];
  return {
    negocio,
    titulo: `Prof. ${d.docente.nombre}`,
    subtitulo: `Cierre de ${tituloMes(d.mes).toLowerCase()} · ${estado}`,
    resumen: [
      `${r.cuentan} ${r.cuentan === 1 ? "estudiante cuenta" : "estudiantes cuentan"}`,
      clases?.titulo,
      d.clases && d.clases.marcaLlegada !== false ? textoAtrasos(d.clases.atrasos) : null,
    ]
      .filter(Boolean)
      .join(" · "),
    columnas: ["Estudiante", "Pagó del módulo", "% o fijo", "Le corresponde"],
    grupos,
    total: { etiqueta: "Total del mes", celdas: [celda(""), celda(""), celda(fmtMoney(monto))] },
    despuesDelTotal: noSumaron,
    notas: [
      textoCobroPlanilla(d.pct.defecto, cursosDePlanilla(d, null)),
      ...(clases ? [`Clases del mes: ${clases.datos.map((x) => x.texto).join(" · ")}.`] : []),
    ].filter(Boolean),
  };
}
