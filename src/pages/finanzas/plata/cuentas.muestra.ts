import type { CuentasClaras } from "./apiPlata";

/**
 * Los números de La Tacada al 25-dic-2026, como los manda el servidor: lo que
 * Kevin y Miguel revisaron a mano. Los usan las dos pruebas de esta pantalla.
 */
export const LA_TACADA: CuentasClaras = {
  desde: "2026-12-16",
  desdeElegido: false,
  plataInicial: 0,
  hoy: "2026-12-25",
  hay: { qr: 847, efectivo: 600, total: 1447 },
  turno: null,
  lineas: [
    {
      clave: "VENTAS",
      titulo: "Cobrado por las ventas",
      monto: 1837,
      detalle: [
        { dia: null, titulo: "QR", monto: 954 },
        { dia: null, titulo: "Efectivo", monto: 883 },
      ],
    },
    {
      clave: "COMPRAS",
      titulo: "Compra de mercadería, pagada con las ventas",
      monto: -190,
      detalle: [{ dia: "2026-12-20", titulo: "12 Paceña", monto: -190 }],
    },
    {
      clave: "SUELDOS",
      titulo: "Sueldos pagados",
      monto: -200,
      detalle: [
        { dia: "2026-12-20", titulo: "Sueldo del sábado", monto: -100 },
        { dia: "2026-12-20", titulo: "Sueldo (de la caja)", monto: -100 },
      ],
    },
  ],
  deberia: 1447,
  diferencia: 0,
  sinAnotar: 0,
  sinCargar: 0,
  reposicion: {
    grupos: [
      {
        categoria: "Cervezas",
        unidades: 27,
        alInicio: 387.54,
        aHoy: 427.67,
        productos: [
          {
            id: 1,
            nombre: "Paceña",
            habia: 36,
            entraron: 12,
            salieron: 38,
            hay: 10,
            falta: 26,
            costoInicial: 14.29,
            costoHoy: 15.833333,
            variacion: 10.8,
            alInicio: 371.54,
            aHoy: 411.67,
          },
          {
            id: 2,
            nombre: "Huari",
            habia: 6,
            entraron: 0,
            salieron: 1,
            hay: 5,
            falta: 1,
            costoInicial: 16,
            costoHoy: 16,
            variacion: 0,
            alInicio: 16,
            aHoy: 16,
          },
        ],
      },
    ],
    unidades: 27,
    alInicio: 387.54,
    porCostos: 40.13,
    aHoy: 427.67,
    sinCosto: [],
    demas: { unidades: 0, monto: 0 },
  },
  costos: [
    {
      id: 1,
      nombre: "Paceña",
      costoInicial: 14.29,
      costoHoy: 15.833333,
      variacion: 10.8,
      compras: [{ dia: "2026-12-20", cantidad: 12, costo: 15.833333, variacion: 10.8 }],
    },
  ],
  porPagar: [
    { concepto: "Sueldo del miércoles", dia: "2026-12-27", monto: 100 },
    { concepto: "Sueldo del lunes", dia: "2026-12-27", monto: 50 },
  ],
  viene: [
    { concepto: "Alquiler", dia: "2027-01-10", monto: 2200 },
    { concepto: "Luz", dia: "2027-01-12", monto: null },
  ],
  destino: { reponer: 427.67, porPagar: 150, fondo: 50, libre: 819.33, viene: 2200, despues: -1380.67 },
};
