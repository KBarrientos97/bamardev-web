import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReciboNegocio } from "../../lib/menuDigital/useReciboNegocio";
import type { Feature, Venta } from "../../types";
import { RECIBO_DE_FABRICA, type AjustesRecibo } from "../../types/menuDigital";

/**
 * La "M" (mesa) y "LL" (llevar) al lado de cada producto del ticket.
 *
 * En bamardev-restaurant las marcas dependen SÓLO de que el pedido sea en el
 * local, como antes de que existiera el rubro farmacia: si el panel le saca
 * `mesa_llevar` a un restaurante, su ticket no puede cambiar por eso. En una
 * farmacia no hay mesas, así que ahí no salen nunca.
 */

const sesion = vi.hoisted(() => ({
  rubro: "RESTAURANTE" as string | undefined,
  features: [] as string[],
  /** Cuántas sucursales tiene el negocio (`negocio.sucursalesActivas` del login). */
  locales: undefined as number | undefined,
  /** Lo que dice la sesión del punto de venta (`negocio.pos`): lo efectivo del usuario. */
  pos: undefined as Record<string, unknown> | undefined,
}));

vi.mock("../../store/AuthContext", async () => {
  const { puede } = await import("../../lib/permisos");
  return {
    useAuth: () => ({
      negocio: {
        nombre: "Negocio de prueba",
        tipoNegocio: sesion.rubro,
        sucursalesActivas: sesion.locales,
        features: sesion.features,
        pos: sesion.pos,
      },
      usuario: { sucursalId: null },
      rubro: sesion.rubro,
      incluye: (c: Parameters<typeof puede>[1]) =>
        puede(
          { permisos: [], features: sesion.features as Feature[], rubro: sesion.rubro },
          c,
        ),
    }),
  };
});

// El diseño del recibo de los negocios con pantallas: null es el de siempre.
const disenoRecibo = vi.hoisted(() => ({ valor: null as ReciboNegocio | null }));
vi.mock("../../lib/menuDigital/useReciboNegocio", () => ({
  useReciboNegocio: () => disenoRecibo.valor,
}));

vi.mock("../../lib/academia/apiAcademia", () => ({
  apiAcademia: { enlacePago: vi.fn(async () => ({ enlacePago: "https://app.bamardev.com/p/horizonte/pagar/K7Q2abcdef" })) },
}));

import { act, fireEvent, within } from "@testing-library/react";
import { apiAcademia } from "../../lib/academia/apiAcademia";
import PantallaRecibo from "./PantallaRecibo";

function venta(datos: Partial<Venta> = {}): Venta {
  return {
    id: 7,
    comprobante: "T-0007",
    estado: "APROBADO",
    fecha: "2026-09-16T12:00:00",
    total: 80,
    detalles: [
      {
        productoId: 1,
        producto: "Pollo entero",
        cantidad: 1,
        precio: 60,
        subtotal: 60,
        nota: null,
        consumo: "MESA",
      },
      {
        productoId: 2,
        producto: "Gaseosa 2L",
        cantidad: 1,
        precio: 20,
        subtotal: 20,
        nota: null,
        consumo: "LLEVAR",
      },
    ],
    pagos: [],
    formasPago: [],
    tipoPedido: "LOCAL",
    estadoEntrega: null,
    prepagado: false,
    clienteNombre: null,
    clienteDireccion: null,
    clienteTelefono: null,
    tarifaEnvio: 0,
    minutosEstimados: null,
    notaPedido: null,
    entregadoEn: null,
    ...datos,
  } as Venta;
}

function dibujar(v: Venta, extra: { reimpresion?: boolean } = {}) {
  return render(<PantallaRecibo venta={v} onNuevaVenta={() => {}} onHistorial={() => {}} {...extra} />);
}

beforeEach(() => {
  sesion.features = [];
  sesion.locales = undefined;
  sesion.pos = undefined;
});

describe("bamardev-restaurant: marcas de mesa y llevar en el ticket", () => {
  beforeEach(() => {
    sesion.rubro = "RESTAURANTE";
  });

  it("un pedido en el local marca cada producto", () => {
    dibujar(venta());
    expect(screen.getByText("M")).toBeInTheDocument();
    expect(screen.getByText("LL")).toBeInTheDocument();
  });

  it("las marcas no dependen de que el plan traiga mesa_llevar", () => {
    sesion.features = ["pos", "caja"];
    dibujar(venta());
    expect(screen.getByText("M")).toBeInTheDocument();
    expect(screen.getByText("LL")).toBeInTheDocument();
  });

  it("un delivery no lleva marcas", () => {
    dibujar(venta({ tipoPedido: "DELIVERY" }));
    expect(screen.queryByText("M")).not.toBeInTheDocument();
  });
});

describe("farmacia: sin mesas, sin marcas", () => {
  it("un pedido en el local no marca nada", () => {
    sesion.rubro = "FARMACIA";
    dibujar(venta());
    expect(screen.queryByText("M")).not.toBeInTheDocument();
    expect(screen.queryByText("LL")).not.toBeInTheDocument();
  });
});

describe("belleza: un corte no se sirve en mesa (QA M-09)", () => {
  it.each(["PELUQUERIA", "BARBERIA", "SPA", "UNAS"])("%s: el ticket no marca M ni LL", (rubro) => {
    sesion.rubro = rubro;
    dibujar(venta());
    expect(screen.queryByText("M")).not.toBeInTheDocument();
    expect(screen.queryByText("LL")).not.toBeInTheDocument();
  });
});

describe("bamardev-restaurant: la mesa y quién la atendió", () => {
  beforeEach(() => {
    sesion.rubro = "RESTAURANTE";
  });

  it("cobrando una mesa dice la mesa y quién la atendió", () => {
    // Visto en QA: la caja cobraba M3 y el ticket salía como uno de
    // mostrador, sin mesa ni mesero.
    dibujar(
      venta({
        cajero: "Administrador",
        mesa: "M3",
        mesaNombre: "Mesa M3",
        mesero: "Mesero Auditoria",
      }),
    );
    expect(screen.getByText("Mesa:")).toBeInTheDocument();
    expect(screen.getByText("M3")).toBeInTheDocument();
    expect(screen.getByText("Atendió:")).toBeInTheDocument();
    expect(screen.getByText("Mesero Auditoria")).toBeInTheDocument();
    // El que cobró sigue siendo otro dato.
    expect(screen.getByText("Administrador")).toBeInTheDocument();
  });

  it("una venta de mostrador no inventa mesa ni mesero", () => {
    dibujar(venta({ cajero: "Administrador" }));
    expect(screen.queryByText("Mesa:")).not.toBeInTheDocument();
    expect(screen.queryByText("Atendió:")).not.toBeInTheDocument();
  });
});

describe("belleza: profesional y paquetes en el ticket (07-oct)", () => {
  beforeEach(() => {
    sesion.rubro = "PELUQUERIA";
    sesion.features = [];
  });

  const linea = (extra: Partial<NonNullable<Venta["detalles"]>[number]>) => ({
    productoId: 9,
    producto: "Corte",
    cantidad: 1,
    precio: 0,
    subtotal: 0,
    nota: null,
    consumo: "LLEVAR" as const,
    ...extra,
  });

  it("la sesión de un paquete dice cuál fue y cuántas quedan, y quién la hizo", () => {
    dibujar(
      venta({
        total: 0,
        detalles: [
          linea({
            recursoId: 3,
            recurso: "Carla",
            paquete: {
              tipo: "SESION",
              paqueteClienteId: 1,
              nombre: "10 masajes",
              desde: 3,
              hasta: 3,
              sesiones: 10,
              restantes: 7,
              ultimoDia: "2027-01-05",
              texto: "Sesión 3 de 10 · quedan 7",
            },
          }),
        ],
      }),
    );
    expect(screen.getByText("10 masajes: Sesión 3 de 10 · quedan 7")).toBeInTheDocument();
    expect(screen.getByText("Atendió: Carla")).toBeInTheDocument();
  });

  it("la venta del paquete dice cuántas sesiones trae y hasta cuándo vale", () => {
    dibujar(
      venta({
        total: 120,
        detalles: [
          linea({
            producto: "3 cortes",
            precio: 120,
            subtotal: 120,
            paquete: {
              tipo: "COMPRA",
              paqueteClienteId: 1,
              nombre: "3 cortes",
              sesiones: 3,
              items: [{ servicio: "Corte", sesiones: 3 }],
              ultimoDia: "2027-01-05",
              estado: "ACTIVO",
              texto: "3 sesiones · vale hasta el 05/01/2027",
            },
          }),
        ],
      }),
    );
    expect(screen.getByText("3 sesiones · vale hasta el 05/01/2027")).toBeInTheDocument();
  });

  it("sin profesional ni paquete, el renglón de siempre", () => {
    dibujar(venta({ detalles: [linea({ precio: 50, subtotal: 50 })], total: 50 }));
    expect(screen.queryByText(/Atendió: /)).not.toBeInTheDocument();
    expect(screen.queryByText(/sesi/i)).not.toBeInTheDocument();
  });
});

describe("QA PER-01: el efectivo recibido incluye la propina en efectivo", () => {
  beforeEach(() => {
    sesion.rubro = "BARBERIA";
  });

  it("el pago guarda lo de la venta; el papel dice lo que el cliente entregó", () => {
    // Corte de 35, propina de 5 en efectivo, el cliente dio 50: el pago de la
    // venta registra 45 recibidos (vuelto 10) y la propina va aparte.
    dibujar(
      venta({
        total: 35,
        detalles: [
          { productoId: 1, producto: "Corte", cantidad: 1, precio: 35, subtotal: 35, nota: null, consumo: "LLEVAR" },
        ],
        pagos: [{ formaPagoId: 10, formaPago: "Efectivo", monto: 35, recibido: 45, entregado: 10 }],
        cambio: 10,
        propinas: [{ recursoId: 3, recurso: "Nico", monto: 5, formaPago: "Efectivo" }],
      }),
    );
    expect(screen.getByText("Efectivo recibido").nextElementSibling).toHaveTextContent(/50,00/);
    expect(screen.getByText("(incluye la propina)")).toBeInTheDocument();
    expect(screen.getByText("Cambio entregado").nextElementSibling).toHaveTextContent(/10,00/);
    expect(screen.getByText(/Para Nico/)).toBeInTheDocument();
  });

  it("una reimpresión (sin `cambio`) toma el vuelto de los pagos", () => {
    dibujar(
      venta({
        total: 35,
        pagos: [{ formaPagoId: 10, formaPago: "Efectivo", monto: 35, recibido: 45, entregado: 10 }],
        propinas: [{ recursoId: 3, recurso: "Nico", monto: 5, formaPago: "Efectivo" }],
      }),
    );
    expect(screen.getByText("Cambio entregado").nextElementSibling).toHaveTextContent(/10,00/);
  });

  it("QA DIA-02: el monto QR es la transferencia entera, con la propina por QR", () => {
    dibujar(
      venta({
        total: 51,
        pagos: [{ formaPagoId: 11, formaPago: "QR", monto: 51 }],
        propinas: [{ recursoId: 3, recurso: "Carla", monto: 5, formaPago: "QR" }],
      }),
    );
    expect(screen.getByText("Monto QR").nextElementSibling).toHaveTextContent(/56,00/);
    expect(screen.getByText("(incluye la propina)")).toBeInTheDocument();
  });

  it("sin propinas, lo de siempre", () => {
    sesion.rubro = "RESTAURANTE";
    dibujar(venta({ pagos: [{ formaPagoId: 10, formaPago: "Efectivo", monto: 80, recibido: 100, entregado: 20 }], cambio: 20 }));
    expect(screen.getByText("Efectivo recibido").nextElementSibling).toHaveTextContent(/100,00/);
    expect(screen.queryByText("(incluye la propina)")).not.toBeInTheDocument();
  });
});

describe("E10: el recibo de las cuotas de un instituto", () => {
  it("cada cuota con lo que queda, el saldo del curso y la próxima cuota", () => {
    sesion.rubro = "ACADEMIA";
    dibujar(
      venta({
        total: 750,
        cuotas: [
          {
            cuotaId: 902,
            concepto: "Barbería · Cuota 2",
            alumno: "Bustillos Rek, Camila",
            cobrado: 500,
            pagado: 500,
            saldo: 250,
            estado: "PARCIAL",
            saldoCurso: 783,
            proximaCuota: { vence: "2026-10-17", monto: 250 },
          },
        ],
      }),
    );
    const bloque = screen.getByLabelText("Cuotas");
    expect(bloque).toHaveTextContent("CUOTAS · BUSTILLOS REK, CAMILA");
    expect(bloque).toHaveTextContent(/Queda Bs\s?250,00/);
    expect(screen.getByText("SALDO DEL CURSO").nextElementSibling).toHaveTextContent(/783,00/);
    expect(bloque).toHaveTextContent(/Próxima cuota: Bs\s?250,00 el 17\/10\/2026/);
  });

  it("D6: con las materias que manda el backend (sin pedir el grupo), el renglón y la cuota dicen el módulo con su nombre", () => {
    sesion.rubro = "ACADEMIA";
    dibujar(
      venta({
        total: 500,
        detalles: [{ productoId: 77, producto: "Barbería", cantidad: 1, precio: 500, subtotal: 500, nota: null, consumo: "LLEVAR", cuotaId: 902 }],
        cuotas: [
          {
            cuotaId: 902,
            concepto: "Cuota 2/3",
            numero: 2,
            totalCuotas: 3,
            carrera: "Barbería",
            materias: [{ id: 31, orden: 2, nombre: "Degradados" }],
            alumno: "Bustillos Rek, Camila",
            cobrado: 500,
            pagado: 500,
            saldo: 0,
            estado: "PAGADA",
            saldoCurso: 250,
            proximaCuota: null,
          },
        ],
      }),
    );
    expect(screen.getByText("Barbería · M2 Degradados")).toBeInTheDocument();
    expect(screen.getByLabelText("Cuotas")).toHaveTextContent("Cuota 2/3 · M2 Degradados");
  });

  it("D6: con los módulos, el renglón dice «Barbería · M2 Degradados» y la cuota su módulo", () => {
    sesion.rubro = "ACADEMIA";
    dibujar(
      venta({
        total: 500,
        detalles: [{ productoId: 77, producto: "Barbería", cantidad: 1, precio: 500, subtotal: 500, nota: null, consumo: "LLEVAR", cuotaId: 902 }],
        cuotas: [
          {
            cuotaId: 902,
            concepto: "Cuota 2/3",
            materias: [{ id: 5, orden: 2, nombre: "Degradados" }],
            alumno: "Bustillos Rek, Camila",
            cobrado: 500,
            pagado: 500,
            saldo: 0,
            estado: "PAGADA",
            saldoCurso: 250,
            proximaCuota: null,
          },
        ],
      }),
    );
    expect(screen.getByText("Barbería · M2 Degradados")).toBeInTheDocument();
    expect(screen.getByLabelText("Cuotas")).toHaveTextContent("Cuota 2/3 · M2 Degradados");
  });

  it("con todo pagado lo dice, y sin cuotas el ticket es el de siempre", () => {
    sesion.rubro = "ACADEMIA";
    dibujar(
      venta({
        cuotas: [
          { cuotaId: 1, concepto: "Cuota única", alumno: "Mateo", cobrado: 1360, pagado: 1360, saldo: 0, estado: "PAGADA", saldoCurso: 0, proximaCuota: null },
        ],
      }),
    );
    expect(screen.getByText("Curso pagado por completo.")).toBeInTheDocument();
  });

  it("el renglón dice qué cuota cobró y el bloque quién pagó, si fue el tutor", () => {
    sesion.rubro = "ACADEMIA";
    dibujar(
      venta({
        total: 750,
        detalles: [
          { productoId: 77, producto: "Barbería y Peluquería", cantidad: 1, precio: 750, subtotal: 750, nota: null, consumo: "LLEVAR", cuotaId: 902 },
        ],
        cuotas: [
          { cuotaId: 902, concepto: "Cuota 2/2", alumno: "Céspedes Molina, Joaquín", cobrado: 750, pagado: 750, saldo: 0, estado: "PAGADA", saldoCurso: 0, proximaCuota: null },
        ],
        pagadorCuotas: { nombre: "Patricia Suárez", rol: "TUTOR" },
      }),
    );
    expect(screen.getByText("Cuota 2/2 · Barbería y Peluquería")).toBeInTheDocument();
    expect(screen.getByText("Pagó: Patricia Suárez (tutor)")).toBeInTheDocument();
  });

  it("al pie, el enlace del estado de cuenta de la inscripción (S3)", async () => {
    sesion.rubro = "ACADEMIA";
    dibujar(
      venta({
        cuotas: [
          { cuotaId: 1, concepto: "M2", alumno: "Camila", cobrado: 300, pagado: 300, saldo: 200, estado: "PARCIAL", saldoCurso: 700, proximaCuota: null },
        ],
        inscripcionCuotas: 102,
      }),
    );
    await act(async () => {});
    expect(screen.getByLabelText("Estado de cuenta")).toHaveTextContent("app.bamardev.com/p/horizonte/pagar/K7Q2abcdef");
  });

  it("cuota de otra sede: el enlace sale de la venta, sin pedirlo al endpoint que da OTRA_SEDE (B-14)", async () => {
    sesion.rubro = "ACADEMIA";
    vi.mocked(apiAcademia.enlacePago).mockClear();
    dibujar(
      venta({
        cuotas: [
          {
            cuotaId: 1,
            concepto: "M2",
            alumno: "Quiñones Vega",
            cobrado: 300,
            pagado: 300,
            saldo: 200,
            estado: "PARCIAL",
            saldoCurso: 500,
            proximaCuota: null,
            inscripcionId: 220,
            enlacePago: "https://app-qa.bamardev.com/p/academiaqa/pagar/AbCdEfGh12345678",
          },
        ],
        inscripcionCuotas: 220,
      }),
    );
    await act(async () => {});
    expect(screen.getByLabelText("Estado de cuenta")).toHaveTextContent("app-qa.bamardev.com/p/academiaqa/pagar/AbCdEfGh12345678");
    expect(apiAcademia.enlacePago).not.toHaveBeenCalled();
  });

  it("si la venta dice que no hay enlace (sin subdominio), no hay pie ni pedido", async () => {
    sesion.rubro = "ACADEMIA";
    vi.mocked(apiAcademia.enlacePago).mockClear();
    dibujar(
      venta({
        cuotas: [
          { cuotaId: 1, concepto: "M2", alumno: "Camila", cobrado: 300, pagado: 300, saldo: 200, estado: "PARCIAL", saldoCurso: 700, proximaCuota: null, inscripcionId: 102, enlacePago: null },
        ],
        inscripcionCuotas: 102,
      }),
    );
    await act(async () => {});
    expect(screen.queryByLabelText("Estado de cuenta")).not.toBeInTheDocument();
    expect(apiAcademia.enlacePago).not.toHaveBeenCalled();
  });
});

describe("con lugar: los botones al lado del ticket (27-oct)", () => {
  /** Un `ResizeObserver` de mentira que informa un ancho fijo: jsdom no mide nada. */
  function conAncho(ancho: number) {
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      avisar: ResizeObserverCallback;
      constructor(avisar: ResizeObserverCallback) {
        this.avisar = avisar;
      }
      observe() {
        this.avisar([{ contentRect: { width: ancho } } as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: ancho } as DOMRect);
    return () => {
      globalThis.ResizeObserver = original;
      rect.mockRestore();
    };
  }

  beforeEach(() => {
    sesion.rubro = "RESTAURANTE";
  });

  it("en la computadora, «Nueva venta» va debajo de «Venta registrada» y no en la barra de abajo", () => {
    // Kevin, cobrando en el Punto de venta del billar: la barra pegada al
    // borde de abajo dejaba media pantalla vacía entre el aviso y los botones.
    const restaurar = conAncho(1200);
    try {
      dibujar(venta());
      const nueva = screen.getByRole("button", { name: "Nueva venta" });
      const columna = screen.getByRole("heading", { name: "Venta registrada" }).parentElement!;
      expect(columna).toContainElement(nueva);
    } finally {
      restaurar();
    }
  });

  it("angosto (celular), la barra de abajo de siempre", () => {
    const restaurar = conAncho(390);
    try {
      dibujar(venta());
      const columna = screen.getByRole("heading", { name: "Venta registrada" }).parentElement!;
      expect(columna).not.toContainElement(screen.getByRole("button", { name: "Nueva venta" }));
    } finally {
      restaurar();
    }
  });
});

describe("bamardev-restaurant: el ticket de un fiado", () => {
  const credito = { clienteNombre: "Pensión Doña Rosa", adelanto: 0, saldo: 80, fechaCompromiso: "2026-11-20" };

  it("sin adelanto dice que se llevó a crédito, no «Pago: —»", () => {
    // QA 29-oct: un fiado sin adelanto no tiene pagos y el ticket decía
    // "Pago: —", como si faltara un dato.
    sesion.rubro = "RESTAURANTE";
    dibujar(venta({ credito } as Partial<Venta>));
    expect(screen.getByText("Pago:").nextElementSibling).toHaveTextContent("A crédito");
    expect(screen.queryByText("—")).not.toBeInTheDocument();
  });

  it("el saldo por cobrar va separado de su monto", () => {
    // QA 29-oct: en el ticket angosto se leía "SALDO POR COBRARBs 37,00".
    sesion.rubro = "RESTAURANTE";
    dibujar(venta({ credito } as Partial<Venta>));
    expect(screen.getByText("SALDO POR COBRAR").parentElement).toHaveClass("gap-2");
  });
});

describe("bamardev-restaurant: el ticket de un pedido dice a quién y a dónde va", () => {
  it("un delivery lleva el cliente, el teléfono, la dirección, el repartidor y la nota", () => {
    // QA 29-oct: el papel que sale con el pedido traía sólo productos y
    // totales. Android (ReciboVentaDialog) ya lo identificaba.
    sesion.rubro = "RESTAURANTE";
    dibujar(
      venta({
        tipoPedido: "DELIVERY",
        clienteNombre: "Marco Rojas",
        clienteTelefono: "70012345",
        clienteDireccion: "Av. Blanco Galindo km 4",
        repartidor: { id: 3, nombre: "Repartidor QA" },
        notaPedido: "Timbre de arriba",
      } as Partial<Venta>),
    );
    expect(screen.getByText("Pedido:").nextElementSibling).toHaveTextContent("Delivery");
    expect(screen.getByText("Cliente:").nextElementSibling).toHaveTextContent("Marco Rojas");
    expect(screen.getByText("Teléfono:").nextElementSibling).toHaveTextContent("70012345");
    expect(screen.getByText("Dirección:").nextElementSibling).toHaveTextContent("Av. Blanco Galindo km 4");
    expect(screen.getByText("Repartidor:").nextElementSibling).toHaveTextContent("Repartidor QA");
    expect(screen.getByText("Nota:").nextElementSibling).toHaveTextContent("Timbre de arriba");
  });

  it("una venta de mostrador no inventa datos de entrega", () => {
    sesion.rubro = "RESTAURANTE";
    dibujar(venta());
    expect(screen.queryByText("Pedido:")).not.toBeInTheDocument();
  });
});

describe("pedidos con número (extra tickets_pedido)", () => {
  beforeEach(() => {
    sesion.rubro = "RESTAURANTE";
  });

  const conNumero = (datos: Partial<Venta> = {}) =>
    venta({
      ticket: { numero: 72, estado: "PREPARANDO" },
      detalles: [
        { productoId: 1, producto: "Brasa cuarto", cantidad: 2, precio: 26, subtotal: 52, nota: "sin ensalada", consumo: "LLEVAR" },
        { productoId: 2, producto: "Coca Cola 1.5L", cantidad: 1, precio: 15, subtotal: 15, nota: null, consumo: "MESA" },
      ],
      ...datos,
    } as Partial<Venta>);

  it("muestra el número grande y el botón imprime recibo y comanda juntos", () => {
    dibujar(conNumero());
    expect(screen.getByText("NÚMERO DE TICKET DEL CLIENTE")).toBeInTheDocument();
    // En la pantalla, en el recibo y en la comanda.
    expect(screen.getAllByText("072")).toHaveLength(3);
    expect(screen.getByRole("button", { name: /Imprimir recibo y comanda/ })).toBeInTheDocument();
    // El "Imprimir" de siempre no aparece: imprimía el recibo sin la comanda
    // y no decía cuál. Cada papel tiene el suyo, con nombre.
    expect(screen.queryByRole("button", { name: /^Imprimir$/ })).not.toBeInTheDocument();
  });

  it("cada papel se imprime solo con el botón de su rótulo, y después vuelven a salir juntos", () => {
    // Kevin, 29-oct: la caja y la cocina pueden tener cada una su impresora y
    // no imprimir juntas; hay que poder mandar dos veces, una a cada una.
    dibujar(conNumero());
    const area = document.getElementById("area-impresion")!;
    let impreso: string | undefined = "sin imprimir";
    const imprimir = vi.spyOn(window, "print").mockImplementation(() => {
      impreso = area.dataset.imprimir;
    });

    fireEvent.click(screen.getByRole("button", { name: "Imprimir solo la comanda" }));
    expect(impreso).toBe("comanda");
    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    expect(area.dataset.imprimir).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: "Imprimir solo el recibo" }));
    expect(impreso).toBe("recibo");

    fireEvent.click(screen.getByRole("button", { name: /Imprimir recibo y comanda/ }));
    expect(impreso).toBeUndefined();
    expect(imprimir).toHaveBeenCalledTimes(3);
    imprimir.mockRestore();
  });

  it("los papeles marcan cuál es cuál para la impresión suelta", () => {
    dibujar(conNumero());
    const area = document.getElementById("area-impresion")!;
    expect(area.querySelector(".recibo-impreso")).toHaveTextContent("Brasa cuarto");
    expect(area.querySelector(".comanda-impresa")).toHaveTextContent("COMANDA · COCINA");
    expect(screen.getByText("Impresora de caja")).toBeInTheDocument();
    expect(screen.getByText("Impresora de cocina")).toBeInTheDocument();
  });

  it("el recibo y la comanda van en la misma área de impresión, la comanda en hoja aparte", () => {
    dibujar(conNumero());
    const area = document.getElementById("area-impresion")!;
    expect(area.querySelectorAll("article")).toHaveLength(2);
    expect(area.querySelector(".comanda-impresa")).not.toBeNull();
    expect(area.querySelector(".comanda-impresa")).toHaveTextContent("COMANDA · COCINA");
  });

  it("la comanda separa en mesa y para llevar, con la nota y sin precios", () => {
    dibujar(conNumero());
    const comanda = document.querySelector(".comanda-impresa") as HTMLElement;
    expect(comanda).toHaveTextContent("EN MESA");
    expect(comanda).toHaveTextContent("PARA LLEVAR");
    expect(comanda).toHaveTextContent("sin ensalada");
    expect(comanda).toHaveTextContent("3 productos");
    expect(comanda.textContent).not.toContain("Bs");
  });

  it("la nota va sólo en la comanda: en el recibo del cliente sobraba", () => {
    // Kevin, 3-nov: "sin ensalada" es para la cocina.
    dibujar(conNumero());
    expect(document.querySelector(".comanda-impresa")).toHaveTextContent("sin ensalada");
    expect(document.querySelector(".recibo-impreso")).not.toHaveTextContent("sin ensalada");
  });

  it("sin número no hay comanda y el recibo sigue llevando la nota", () => {
    dibujar(
      venta({
        detalles: [
          { productoId: 1, producto: "Brasa cuarto", cantidad: 1, precio: 26, subtotal: 26, nota: "sin ensalada", consumo: "LLEVAR" },
        ],
      } as Partial<Venta>),
    );
    expect(screen.getByText("sin ensalada")).toBeInTheDocument();
  });

  it("el comprobante pasa a llamarse Venta: el ticket es el número de arriba", () => {
    dibujar(conNumero());
    expect(screen.getByText("Venta:").nextElementSibling).toHaveTextContent("T-0007");
    expect(screen.queryByText("Ticket:")).not.toBeInTheDocument();
  });

  it("sin número, el recibo sale como siempre", () => {
    dibujar(venta());
    expect(screen.queryByText("NÚMERO DE TICKET DEL CLIENTE")).not.toBeInTheDocument();
    expect(document.querySelector(".comanda-impresa")).toBeNull();
    expect(document.getElementById("area-impresion")?.tagName).toBe("ARTICLE");
  });
});

describe("la letra y el logo del papel (Configuración del recibo, 5-nov)", () => {
  beforeEach(() => {
    sesion.rubro = "RESTAURANTE";
  });
  afterEach(() => {
    disenoRecibo.valor = null;
  });

  const conNumero = () =>
    venta({
      ticket: { numero: 72, estado: "PREPARANDO" },
      detalles: [
        { productoId: 1, producto: "Brasa cuarto", cantidad: 1, precio: 26, subtotal: 26, nota: null, consumo: "LLEVAR" },
      ],
    } as Partial<Venta>);

  it("el logo lleva su alto fijo, no un tope que la impresión borra", () => {
    // index.css, al imprimir, le pone `max-height: none !important` a todo el
    // papel (por los comprobantes que viven en un modal). Con el alto como
    // tope, el logo "Chico" salía de 58 mm, casi del ancho del rollo.
    disenoRecibo.valor = {
      recibo: { ...RECIBO_DE_FABRICA, tamanoLogo: "s", tamanoLetra: "s" },
      logo: "/pantallas/logo/abc",
    };
    dibujar(conNumero());
    const logo = document.querySelector<HTMLImageElement>(".recibo-impreso img")!;
    expect(logo.style.maxHeight).toBe("");
    // 44 px a la vista: la letra chica (0,75) achica el papel, no el logo.
    expect(parseFloat(logo.style.height) * 0.75).toBeCloseTo(44);
  });

  it("cada papel sale con su letra", () => {
    disenoRecibo.valor = {
      recibo: { ...RECIBO_DE_FABRICA, tamanoLetra: "s", tamanoLetraComanda: "l" },
      logo: null,
    };
    dibujar(conNumero());
    expect(document.querySelector<HTMLElement>(".recibo-impreso")!.style.getPropertyValue("--escala-letra")).toBe("0.75");
    // Grande es el papel de siempre: sin escala.
    expect(document.querySelector<HTMLElement>(".comanda-impresa")!.style.getPropertyValue("--escala-letra")).toBe("");
  });

  it("sin diseño del recibo (un negocio sin pantallas), el papel no cambia de letra", () => {
    dibujar(venta());
    expect(document.getElementById("area-impresion")!.style.getPropertyValue("--escala-letra")).toBe("");
  });
});

describe("lo que el dueño saca del papel y el pie de BamarDev (8-nov)", () => {
  beforeEach(() => {
    sesion.rubro = "RESTAURANTE";
  });
  afterEach(() => {
    disenoRecibo.valor = null;
  });

  const conDiseno = (cambios: Partial<AjustesRecibo>) => {
    disenoRecibo.valor = { recibo: { ...RECIBO_DE_FABRICA, ...cambios }, logo: null };
  };
  const LINEA = "INF. BamarDev - 67865462";

  it("de fábrica salen el subtotal, el total y el mensaje", () => {
    conDiseno({});
    dibujar(venta());
    expect(screen.getByText("Subtotal")).toBeInTheDocument();
    expect(screen.getByText("TOTAL")).toBeInTheDocument();
    expect(screen.getByText("¡Gracias por su compra!")).toBeInTheDocument();
  });

  it("un diseño guardado antes de los interruptores no pierde el total", () => {
    // A propósito: sin el campo, el papel sigue como estaba. Tomarlo como
    // apagado le borraba el total a todos los negocios que ya tenían diseño.
    const viejo: Partial<AjustesRecibo> = { ...RECIBO_DE_FABRICA };
    delete viejo.subtotal;
    delete viejo.total;
    delete viejo.mostrarMensaje;
    disenoRecibo.valor = { recibo: viejo as AjustesRecibo, logo: null };
    dibujar(venta());
    expect(screen.getByText("Subtotal")).toBeInTheDocument();
    expect(screen.getByText("TOTAL")).toBeInTheDocument();
    expect(screen.getByText("¡Gracias por su compra!")).toBeInTheDocument();
  });

  it("el subtotal se apaga solo, y el total también", () => {
    conDiseno({ subtotal: false });
    const { unmount } = dibujar(venta());
    expect(screen.queryByText("Subtotal")).not.toBeInTheDocument();
    expect(screen.getByText("TOTAL")).toBeInTheDocument();
    unmount();

    conDiseno({ total: false });
    dibujar(venta());
    expect(screen.getByText("Subtotal")).toBeInTheDocument();
    expect(screen.queryByText("TOTAL")).not.toBeInTheDocument();
  });

  it("sin subtotal, el total no lleva su raya: quedaría pegada a la punteada", () => {
    conDiseno({ subtotal: false });
    dibujar(venta());
    expect(screen.getByText("TOTAL").parentElement).not.toHaveClass("border-t");
  });

  it("con todo apagado no queda un bloque vacío", () => {
    // Dejaba su raya punteada sola, pegada a la del bloque siguiente.
    conDiseno({ subtotal: false, total: false, totalEnLetras: false, pagoYCambio: false });
    dibujar(venta());
    const bloques = Array.from(document.querySelectorAll("#area-impresion dl")).filter((d) => !d.classList.contains("hidden"));
    expect(bloques.every((d) => d.children.length > 0)).toBe(true);
    expect(screen.queryByText("TOTAL")).not.toBeInTheDocument();
  });

  it("un descuento sigue saliendo aunque se apaguen el subtotal y el total", () => {
    conDiseno({ subtotal: false, total: false });
    dibujar(venta({ descuentos: [{ nombre: "Promo martes", monto: 5 }] } as Partial<Venta>));
    expect(screen.getByText("Promo martes")).toBeInTheDocument();
  });

  it("apagar el mensaje no saca la línea de BamarDev", () => {
    conDiseno({ mostrarMensaje: false });
    dibujar(venta());
    expect(screen.queryByText("¡Gracias por su compra!")).not.toBeInTheDocument();
    expect(screen.getByText(LINEA)).toBeInTheDocument();
  });

  it("un mensaje secundario guardado de antes ya no se imprime", () => {
    disenoRecibo.valor = {
      recibo: { ...RECIBO_DE_FABRICA, mensaje2: "Conserve este recibo" } as AjustesRecibo,
      logo: null,
    };
    dibujar(venta());
    expect(screen.queryByText("Conserve este recibo")).not.toBeInTheDocument();
    expect(screen.getByText(LINEA)).toBeInTheDocument();
  });

  it("sin diseño (un negocio sin pantallas) también lleva la línea, en lugar de «Conserve este recibo»", () => {
    dibujar(venta());
    expect(screen.getByText("¡Gracias por su compra!")).toBeInTheDocument();
    expect(screen.getByText("Subtotal")).toBeInTheDocument();
    expect(screen.getByText("TOTAL")).toBeInTheDocument();
    expect(screen.queryByText("Conserve este recibo")).not.toBeInTheDocument();
    expect(screen.getByText(LINEA)).toBeInTheDocument();
  });
});

describe("mesa y para llevar: el modelo que elige cada negocio (8-nov)", () => {
  beforeEach(() => {
    sesion.rubro = "RESTAURANTE";
  });
  afterEach(() => {
    disenoRecibo.valor = null;
  });

  const conModelo = (modeloConsumo: AjustesRecibo["modeloConsumo"]) => {
    disenoRecibo.valor = { recibo: { ...RECIBO_DE_FABRICA, modeloConsumo }, logo: null };
  };
  const lineas = [
    { productoId: 1, producto: "Económico", cantidad: 2, precio: 20, subtotal: 40, nota: "sin ensalada", consumo: "MESA" },
    { productoId: 2, producto: "Económico", cantidad: 1, precio: 20, subtotal: 20, nota: null, consumo: "LLEVAR" },
  ];
  const conNumero = () => venta({ ticket: { numero: 72, estado: "PREPARANDO" }, detalles: lineas } as Partial<Venta>);
  const sinNumero = () => venta({ detalles: lineas } as Partial<Venta>);
  const papel = () => document.querySelector<HTMLElement>("article")!;

  it("separado: un pedido mixto sale en EN MESA y PARA LLEVAR, sin letras", () => {
    conModelo("separado");
    dibujar(conNumero());
    expect(within(papel()).getByText("EN MESA")).toBeInTheDocument();
    expect(within(papel()).getByText("PARA LLEVAR")).toBeInTheDocument();
    expect(within(papel()).queryByText("M")).not.toBeInTheDocument();
    expect(within(papel()).queryByText("LL")).not.toBeInTheDocument();
  });

  it("M y LL: una sola lista con la letra en cada producto, aunque tenga número", () => {
    conModelo("letras");
    dibujar(conNumero());
    expect(within(papel()).queryByText("EN MESA")).not.toBeInTheDocument();
    expect(within(papel()).queryByText("PARA LLEVAR")).not.toBeInTheDocument();
    expect(within(papel()).getByText("M")).toBeInTheDocument();
    expect(within(papel()).getByText("LL")).toBeInTheDocument();
  });

  it("con número la nota sigue yendo sólo en la comanda, en los dos modelos", () => {
    conModelo("letras");
    const { unmount } = dibujar(conNumero());
    expect(within(papel()).queryByText("sin ensalada")).not.toBeInTheDocument();
    unmount();
    conModelo("separado");
    dibujar(conNumero());
    expect(within(papel()).queryByText("sin ensalada")).not.toBeInTheDocument();
  });

  it("separado sin número: el recibo conserva la nota, porque no hay comanda", () => {
    // Sin este cuidado, pasar a bloques borraba la nota del único papel que hay.
    conModelo("separado");
    dibujar(sinNumero());
    expect(within(papel()).getByText("EN MESA")).toBeInTheDocument();
    expect(within(papel()).getByText("sin ensalada")).toBeInTheDocument();
  });

  it("sin diseño (un negocio sin pantallas), sigue con M y LL como siempre", () => {
    dibujar(sinNumero());
    expect(within(papel()).getByText("M")).toBeInTheDocument();
    expect(within(papel()).queryByText("EN MESA")).not.toBeInTheDocument();
  });

  it("un diseño guardado antes de la opción sale separado", () => {
    const viejo: Partial<AjustesRecibo> = { ...RECIBO_DE_FABRICA };
    delete viejo.modeloConsumo;
    disenoRecibo.valor = { recibo: viejo as AjustesRecibo, logo: null };
    dibujar(conNumero());
    expect(within(papel()).getByText("EN MESA")).toBeInTheDocument();
  });

  it("donde no hay mesa ni llevar no salen ni bloques ni letras", () => {
    sesion.rubro = "FARMACIA";
    conModelo("separado");
    dibujar(sinNumero());
    expect(within(papel()).queryByText("EN MESA")).not.toBeInTheDocument();
    expect(within(papel()).queryByText("M")).not.toBeInTheDocument();
  });
});

describe("imprimir solo al cobrar: cada papel por su lado (29-oct)", () => {
  // La caja y la cocina pueden tener cada una su impresora: Configuración
  // deja elegir el recibo, la comanda, o los dos juntos o por separado.
  const conNumero = () =>
    venta({
      ticket: { numero: 72, estado: "PREPARANDO" },
      detalles: [
        { productoId: 1, producto: "Brasa cuarto", cantidad: 1, precio: 26, subtotal: 26, nota: null, consumo: "LLEVAR" },
      ],
    } as Partial<Venta>);

  let impresos: (string | undefined)[];
  beforeEach(() => {
    sesion.rubro = "RESTAURANTE";
    vi.useFakeTimers();
    impresos = [];
    vi.spyOn(window, "print").mockImplementation(() => {
      impresos.push(document.getElementById("area-impresion")?.dataset.imprimir);
    });
  });
  afterEach(() => {
    disenoRecibo.valor = null;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const alCobrar = (recibo: boolean, comanda: boolean, juntos: boolean) => {
    disenoRecibo.valor = { recibo: { ...RECIBO_DE_FABRICA, alCobrar: { recibo, comanda, juntos } }, logo: null };
  };
  const cerrarImpresion = () =>
    act(() => {
      window.dispatchEvent(new Event("afterprint"));
      vi.advanceTimersByTime(400);
    });

  it("por separado: primero el recibo y, al cerrarse, la comanda en su propia impresión", () => {
    alCobrar(true, true, false);
    dibujar(conNumero());
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(impresos).toEqual(["recibo"]);
    cerrarImpresion();
    expect(impresos).toEqual(["recibo", "comanda"]);
    // Cerrada la comanda no se abre nada más, y la pantalla vuelve a tener los dos papeles.
    cerrarImpresion();
    expect(impresos).toHaveLength(2);
    expect(document.getElementById("area-impresion")?.dataset.imprimir).toBeUndefined();
  });

  it("sólo la comanda: sale sola, sin el recibo", () => {
    alCobrar(false, true, true);
    dibujar(conNumero());
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(impresos).toEqual(["comanda"]);
  });

  it("juntos: una sola impresión con los dos papeles, como antes", () => {
    alCobrar(true, true, true);
    dibujar(conNumero());
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(impresos).toEqual([undefined]);
  });

  it("el cajero que apagó «Imprimir al cobrar» no recibe papel solo, aunque el negocio lo tenga prendido (Kevin, 11-dic)", () => {
    sesion.pos = { imprimirAlCobrar: false };
    alCobrar(true, true, true);
    dibujar(conNumero());
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(impresos).toEqual([]);
    // A mano sigue funcionando: el botón no pasa por la impresión automática.
    fireEvent.click(screen.getByRole("button", { name: /Imprimir recibo y comanda/ }));
    expect(impresos).toEqual([undefined]);
  });

  it("con la capa del cajero sin tocar (true) sale lo que eligió el negocio", () => {
    sesion.pos = { imprimirAlCobrar: true };
    alCobrar(false, true, true);
    dibujar(conNumero());
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(impresos).toEqual(["comanda"]);
  });

  it("sin nada elegido no imprime solo", () => {
    alCobrar(false, false, true);
    dibujar(conNumero());
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(impresos).toEqual([]);
  });

  it("reabierto desde el historial no imprime solo ni ofrece la comanda con el foco", () => {
    // 31-oct: "Ver comprobante" de la 0072 una hora después mandaba la
    // comanda otra vez a la cocina (y en modo kiosco salía sin diálogo).
    alCobrar(true, true, true);
    dibujar(conNumero(), { reimpresion: true });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(impresos).toEqual([]);
    expect(screen.queryByRole("button", { name: /Imprimir recibo y comanda/ })).not.toBeInTheDocument();
    const recibo = screen.getByRole("button", { name: "Imprimir recibo" });
    expect(recibo).not.toHaveFocus();
    fireEvent.click(recibo);
    expect(impresos).toEqual(["recibo"]);
    // La comanda, si se perdió, sigue saliendo con el botón de su rótulo.
    fireEvent.click(screen.getByRole("button", { name: "Imprimir solo la comanda" }));
    expect(impresos).toEqual(["recibo", "comanda"]);
  });

  it("si la cajera imprime antes de que llegue el diseño, la impresión sola no se repite", () => {
    // La primera venta del día: el diseño todavía no llegó, Enter imprime, y
    // cuando llegaba (dentro de los 4 s) salía todo otra vez.
    const pantalla = dibujar(conNumero());
    fireEvent.click(screen.getByRole("button", { name: /Imprimir recibo y comanda/ }));
    expect(impresos).toEqual([undefined]);
    cerrarImpresion();
    alCobrar(true, true, true);
    pantalla.rerender(<PantallaRecibo venta={conNumero()} onNuevaVenta={() => {}} onHistorial={() => {}} />);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(impresos).toEqual([undefined]);
  });
});

describe("imprimir solo al cobrar sin tickets: sin número no hay comanda (15-nov)", () => {
  // «Ticket y recibo» es de base en el restaurante desde el 15-nov. El que no
  // usa tickets no tiene número ni comanda: lo que prendió en «Imprimir solo
  // al cobrar» es el recibo del cliente, y antes nunca salía (se esperaba un
  // número que no iba a llegar). Con tickets queda como estaba.
  let impresos: string[];
  beforeEach(() => {
    sesion.rubro = "RESTAURANTE";
    sesion.features = ["pos", "caja", "recibo_pdf"];
    vi.useFakeTimers();
    impresos = [];
    vi.spyOn(window, "print").mockImplementation(() => {
      impresos.push(document.getElementById("area-impresion")?.tagName ?? "nada");
    });
  });
  afterEach(() => {
    disenoRecibo.valor = null;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const alCobrar = (recibo: boolean, comanda: boolean, juntos: boolean) => {
    disenoRecibo.valor = {
      recibo: { ...RECIBO_DE_FABRICA, alCobrar: { recibo, comanda, juntos } },
      logo: null,
      configurado: true,
    };
  };
  const esperar = () =>
    act(() => {
      vi.advanceTimersByTime(1000);
    });

  it("el restaurante sin tickets imprime el recibo aunque la venta no tenga número", () => {
    alCobrar(true, false, true);
    dibujar(venta());
    esperar();
    // Una sola impresión, del único papel que hay: el recibo.
    expect(impresos).toEqual(["ARTICLE"]);
  });

  it("con el recibo y la comanda prendidos (de cuando tenía tickets) sale sólo el recibo, una vez", () => {
    alCobrar(true, true, false);
    dibujar(venta());
    esperar();
    act(() => {
      window.dispatchEvent(new Event("afterprint"));
      vi.advanceTimersByTime(1000);
    });
    expect(impresos).toEqual(["ARTICLE"]);
  });

  it("si lo único prendido es la comanda, no imprime nada", () => {
    alCobrar(false, true, true);
    dibujar(venta());
    esperar();
    expect(impresos).toEqual([]);
  });

  it("si la cajera imprime a mano antes de que llegue el diseño, la impresión sola no se repite", () => {
    // La primera venta del día: el diseño todavía no llegó y aprieta
    // «Imprimir»; cuando llega (dentro de los 4 s), no sale otro recibo.
    const pantalla = dibujar(venta());
    fireEvent.click(screen.getByRole("button", { name: "Imprimir" }));
    expect(impresos).toEqual(["ARTICLE"]);
    alCobrar(true, false, true);
    pantalla.rerender(<PantallaRecibo venta={venta()} onNuevaVenta={() => {}} onHistorial={() => {}} />);
    esperar();
    expect(impresos).toEqual(["ARTICLE"]);
  });

  it("reabierto desde el historial no imprime solo", () => {
    alCobrar(true, false, true);
    dibujar(venta(), { reimpresion: true });
    esperar();
    expect(impresos).toEqual([]);
  });

  it("con tickets, una venta sin número (la cola sin internet) sigue sin imprimir sola", () => {
    sesion.features = ["pos", "caja", "recibo_pdf", "tickets_pedido"];
    alCobrar(true, true, true);
    dibujar(venta({ pendienteSync: true } as Partial<Venta>));
    esperar();
    expect(impresos).toEqual([]);
  });

  it("con tickets y número, como estaba: sólo el recibo si es lo que eligió", () => {
    sesion.features = ["pos", "caja", "recibo_pdf", "tickets_pedido"];
    alCobrar(true, false, true);
    dibujar(venta({ ticket: { numero: 72, estado: "PREPARANDO" } } as Partial<Venta>));
    esperar();
    expect(impresos).toEqual(["DIV"]);
    expect(document.getElementById("area-impresion")?.dataset.imprimir).toBe("recibo");
  });

  it.each(["FARMACIA", "MINIMARKET", "BILLAR", "PELUQUERIA"])("%s: como siempre, sin número no imprime solo", (rubro) => {
    sesion.rubro = rubro;
    alCobrar(true, false, true);
    dibujar(venta());
    esperar();
    expect(impresos).toEqual([]);
  });
});

describe("enviar el recibo por WhatsApp (Derick, 04-nov)", () => {
  it("abre WhatsApp con el chat del cliente y el detalle de la venta", () => {
    const abrir = vi.spyOn(window, "open").mockImplementation(() => null);
    dibujar(venta({ clienteTelefono: "71234567" }));
    fireEvent.click(screen.getByRole("button", { name: "Enviar por WhatsApp" }));
    const url = String(abrir.mock.calls[0][0]);
    expect(url).toMatch(/^https:\/\/wa\.me\/59171234567\?text=/);
    expect(decodeURIComponent(url)).toContain("Negocio de prueba");
    expect(decodeURIComponent(url)).toContain("Pollo entero");
    abrir.mockRestore();
  });

  it("una venta que todavía no subió no se manda", () => {
    dibujar(venta({ pendienteSync: true } as Partial<Venta>));
    expect(screen.queryByRole("button", { name: "Enviar por WhatsApp" })).not.toBeInTheDocument();
  });
});

describe("el recibo con varios locales (PLAN-SUCURSAL-TOTAL, etapa 3)", () => {
  const SUR = { id: 2, nombre: "Sucursal Sur", direccion: "Av. Sur 12", telefono: "700 11111" };

  it("con 2+ sucursales dice de cuál es la venta", () => {
    sesion.locales = 2;
    dibujar(venta({ almacen: SUR }));
    expect(screen.getByText("Sucursal:")).toBeInTheDocument();
    expect(screen.getByText("Sucursal Sur")).toBeInTheDocument();
  });

  it("un instituto con 2+ sedes dice «Sede:» y no «Sucursal:»", () => {
    sesion.locales = 2;
    sesion.rubro = "ACADEMIA";
    dibujar(venta({ almacen: SUR }));
    expect(screen.getByText("Sede:")).toBeInTheDocument();
    expect(screen.queryByText("Sucursal:")).not.toBeInTheDocument();
  });

  it("con un solo local el recibo no cambia: ni la fila ni el nombre", () => {
    sesion.locales = 1;
    const { container } = dibujar(venta({ almacen: SUR }));
    expect(screen.queryByText("Sucursal:")).not.toBeInTheDocument();
    expect(container.textContent).not.toContain("Sucursal Sur");
  });

  it("y es idéntico al de una venta sin local (el HTML, carácter por carácter)", () => {
    sesion.locales = 1;
    const con = dibujar(venta({ almacen: SUR })).container.innerHTML;
    const sin = dibujar(venta()).container.innerHTML;
    expect(con).toBe(sin);
  });

  it("una venta sin local conocido (sin internet, backend viejo) no inventa fila", () => {
    sesion.locales = 3;
    dibujar(venta({ almacen: null }));
    expect(screen.queryByText("Sucursal:")).not.toBeInTheDocument();
  });
});

describe("código de barras, letra gruesa y sucursal (16-nov, para la térmica de 58 mm)", () => {
  const NORTE = { id: 13, nombre: "Norte", direccion: "Calle Norte 45", telefono: "70000200" };
  beforeEach(() => {
    sesion.rubro = "RESTAURANTE";
  });
  afterEach(() => {
    disenoRecibo.valor = null;
  });

  /** Un diseño configurado, con los datos del negocio cargados. */
  const conDiseno = (cambios: Partial<AjustesRecibo> = {}) => {
    disenoRecibo.valor = {
      recibo: { ...RECIBO_DE_FABRICA, direccion: "Av. Principal 1", telefono: "711 11111", ...cambios },
      logo: null,
      configurado: true,
    };
  };
  /** El mismo diseño guardado antes de los cuatro (sin los campos), como lo manda un backend anterior. */
  const disenoViejo = () => {
    const viejo: Partial<AjustesRecibo> = { ...RECIBO_DE_FABRICA, direccion: "Av. Principal 1", telefono: "711 11111" };
    delete viejo.codigoBarras;
    delete viejo.negrita;
    delete viejo.sucursal;
    delete viejo.impresionDirecta;
    disenoRecibo.valor = { recibo: viejo as AjustesRecibo, logo: null, configurado: true };
  };
  const html = (v: Venta) => {
    const { container, unmount } = dibujar(v);
    const salida = container.innerHTML;
    unmount();
    return salida;
  };
  const conNumero = (datos: Partial<Venta> = {}) => venta({ ticket: { numero: 72, estado: "PREPARANDO" }, ...datos });

  it("los de fábrica son el papel de siempre: igual que un diseño guardado antes de los tres", () => {
    for (const v of [venta(), conNumero(), venta({ almacen: NORTE })]) {
      conDiseno();
      const nuevo = html(v);
      disenoViejo();
      expect(nuevo).toBe(html(v));
    }
  });

  it("imprimir directo en la terminal no cambia nada en la web: ni el papel ni cuándo ni qué imprime", () => {
    // Es de la app (terminales con impresora propia). Acá la impresión es la
    // del navegador, igual con cualquier valor.
    vi.useFakeTimers();
    const impresos: string[] = [];
    const imprimir = vi.spyOn(window, "print").mockImplementation(() => {
      const area = document.getElementById("area-impresion");
      impresos.push(`${area?.tagName}:${area?.dataset.imprimir ?? "todo"}`);
    });
    const corrida = (impresionDirecta: boolean) => {
      impresos.length = 0;
      const salida: string[] = [];
      for (const v of [venta(), conNumero()]) {
        conDiseno({ impresionDirecta, alCobrar: { recibo: true, comanda: true, juntos: false } });
        const { container, unmount } = dibujar(v);
        act(() => {
          vi.advanceTimersByTime(1000);
          window.dispatchEvent(new Event("afterprint"));
          vi.advanceTimersByTime(1000);
        });
        salida.push(container.innerHTML);
        unmount();
      }
      return { impresos: [...impresos], salida };
    };
    try {
      const apagado = corrida(false);
      const prendido = corrida(true);
      expect(prendido).toEqual(apagado);
      // Y lo de siempre: sin número el recibo (no usa tickets), con número el
      // recibo y, al cerrarse, la comanda.
      expect(apagado.impresos).toEqual(["ARTICLE:todo", "DIV:recibo", "DIV:comanda"]);
    } finally {
      imprimir.mockRestore();
      vi.useRealTimers();
    }
  });

  it("el código de barras no cambia el papel de la web, ni prendido ni apagado: no lo lleva", () => {
    // A propósito: lo dibuja sólo la app (celular o terminal). El interruptor
    // existe en la web para apagarlo desde la PC; el papel de acá sale igual.
    for (const v of [venta(), conNumero(), venta({ almacen: NORTE })]) {
      conDiseno({ codigoBarras: true });
      const con = html(v);
      conDiseno({ codigoBarras: false });
      expect(html(v)).toBe(con);
    }
  });

  it("letra gruesa: el recibo y la comanda salen engrosados; apagada, como siempre", () => {
    conDiseno({ negrita: true });
    const { unmount } = dibujar(conNumero());
    expect(document.querySelector(".recibo-impreso")).toHaveClass("papel-negrita");
    expect(document.querySelector(".comanda-impresa")).toHaveClass("papel-negrita");
    unmount();

    // Sin número el papel es el área de impresión misma.
    dibujar(venta());
    expect(document.getElementById("area-impresion")).toHaveClass("papel-negrita");
  });

  it("letra gruesa apagada: ni el recibo ni la comanda la llevan", () => {
    conDiseno({ negrita: false });
    dibujar(conNumero());
    expect(document.querySelector(".papel-negrita")).toBeNull();
  });

  it("sucursal prendida: el local de la venta va debajo del nombre del negocio, con SU dirección", () => {
    // También con un solo local: el dueño la prendió.
    sesion.locales = 1;
    conDiseno({ sucursal: true, lema: "Postres" });
    dibujar(venta({ almacen: NORTE }));
    const cabecera = document.querySelector("#area-impresion header")!;
    // Nombre del negocio, lema, la sucursal y su dirección, en ese orden.
    expect(cabecera.textContent).toBe("Negocio de pruebaPostresNorteCalle Norte 45 · Tel. 70000200");
    // Una sola dirección por papel: la del negocio no sale.
    expect(document.body.textContent).not.toContain("Av. Principal 1");
    expect(document.body.textContent).not.toContain("711 11111");
  });

  it("sucursal prendida con 2+ locales: la fila «Sucursal: X» no se repite abajo", () => {
    sesion.locales = 2;
    conDiseno({ sucursal: true });
    dibujar(venta({ almacen: NORTE }));
    expect(screen.queryByText("Sucursal:")).not.toBeInTheDocument();
    expect(screen.getAllByText("Norte")).toHaveLength(1);
  });

  it("lo que la ficha de la sucursal no tiene sale del negocio, como hoy", () => {
    sesion.locales = 1;
    conDiseno({ sucursal: true });
    const { unmount } = dibujar(venta({ almacen: { id: 14, nombre: "Sur" } }));
    expect(document.querySelector("#area-impresion header")!.textContent).toBe(
      "Negocio de pruebaSurAv. Principal 1 · Tel. 711 11111",
    );
    unmount();

    // Con sólo el teléfono en la ficha: la dirección del negocio y el teléfono del local.
    dibujar(venta({ almacen: { id: 14, nombre: "Sur", telefono: "70000300" } }));
    expect(document.querySelector("#area-impresion header")!.textContent).toBe(
      "Negocio de pruebaSurAv. Principal 1 · Tel. 70000300",
    );
  });

  it("sin local en la venta (vieja, o sin internet), nada: ni renglón vacío ni la palabra", () => {
    for (const almacen of [null, undefined]) {
      conDiseno({ sucursal: true });
      const prendida = html(venta({ almacen }));
      conDiseno({ sucursal: false });
      expect(prendida).toBe(html(venta({ almacen })));
    }
  });

  it("sucursal apagada con 2+ locales: la fila «Sucursal: X» y la dirección del local, como hoy", () => {
    sesion.locales = 2;
    conDiseno({ sucursal: false });
    const apagada = html(venta({ almacen: NORTE }));
    disenoViejo();
    expect(html(venta({ almacen: NORTE }))).toBe(apagada);

    conDiseno({ sucursal: false });
    dibujar(venta({ almacen: NORTE }));
    expect(screen.getByText("Sucursal:").nextElementSibling).toHaveTextContent("Norte");
    expect(document.querySelector("#area-impresion header")!.textContent).toBe(
      "Negocio de pruebaCalle Norte 45 · Tel. 70000200",
    );
  });

  it("sin diseño (otros rubros, o el restaurante que nunca lo configuró) nada de esto aparece", () => {
    sesion.locales = 1;
    disenoRecibo.valor = null;
    dibujar(venta({ almacen: NORTE }));
    expect(document.querySelector(".papel-negrita")).toBeNull();
    expect(screen.queryByText("Norte")).not.toBeInTheDocument();
  });
});

describe("el recibo de una venta recién modificada (15-nov)", () => {
  const dibujarModificada = (v: Venta, modificada: Parameters<typeof PantallaRecibo>[0]["modificada"]) =>
    render(<PantallaRecibo venta={v} onNuevaVenta={() => {}} onHistorial={() => {}} modificada={modificada} />);

  it("dice «Venta modificada» y le recuerda a la cajera la plata que tiene que devolver", () => {
    dibujarModificada(venta({ vecesModificada: 1 }), {
      diferencia: -5,
      devolucion: { formaPagoId: 1, nombre: "Efectivo", saleDelCajon: true },
    });
    expect(screen.getByRole("heading", { name: "Venta modificada" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Devolvele Bs 5,00 al cliente en efectivo.");
  });

  it("si el cliente pagó de más, lo dice; y con número de pedido también", () => {
    dibujarModificada(venta({ vecesModificada: 1, ticket: { numero: 72, estado: "PREPARANDO" } }), {
      diferencia: 6,
      devolucion: null,
    });
    expect(screen.getByRole("heading", { name: "Venta modificada" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("El cliente pagó Bs 6,00 de diferencia.");
    // La cocina recibe el pedido como quedó: el botón es el de una venta recién cobrada.
    expect(screen.getByRole("button", { name: "Imprimir recibo y comanda" })).toBeInTheDocument();
  });

  it("sin el aviso, la pantalla de siempre", () => {
    dibujar(venta());
    expect(screen.getByRole("heading", { name: "Venta registrada" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("cobrada por QR y devuelta en efectivo: el papel no dice «Efectivo recibido Bs 0,00» sino lo devuelto", () => {
    dibujar(
      venta({
        total: 75,
        pagos: [
          { formaPagoId: 2, formaPago: "QR", monto: 80, recibido: 80, entregado: 0 },
          { formaPagoId: 1, formaPago: "Efectivo", monto: -5, recibido: 0, entregado: 5 },
        ],
      }),
    );
    expect(screen.queryByText("Efectivo recibido")).not.toBeInTheDocument();
    expect(screen.getByText("Monto QR").nextElementSibling).toHaveTextContent("Bs 80,00");
    expect(screen.getByText("Devuelto en efectivo").nextElementSibling).toHaveTextContent("Bs 5,00");
  });

  it("en efectivo, lo de siempre: recibido y cambio, que ya incluye lo devuelto", () => {
    dibujar(venta({ total: 75, pagos: [{ formaPagoId: 1, formaPago: "Efectivo", monto: 75, recibido: 100, entregado: 25 }] }));
    expect(screen.getByText("Efectivo recibido").nextElementSibling).toHaveTextContent("Bs 100,00");
    expect(screen.getByText("Cambio entregado").nextElementSibling).toHaveTextContent("Bs 25,00");
  });
});

describe("un vaso con toppings en el ticket (PLAN-AGREGADOS §7.3)", () => {
  beforeEach(() => {
    sesion.rubro = "RESTAURANTE";
  });

  const conToppings = () =>
    venta({
      total: 25,
      detalles: [
        { id: 501, lineaPadreId: null, incluido: false, productoId: 12, producto: "Arroz con leche M", cantidad: 1, precio: 20, subtotal: 20, nota: null, consumo: "MESA" },
        { id: 502, lineaPadreId: 501, incluido: true, productoId: 32, producto: "Oreo", cantidad: 1, precio: 0, subtotal: 0, nota: null, consumo: "MESA" },
        { id: 503, lineaPadreId: 501, incluido: true, productoId: 31, producto: "Chubi", cantidad: 1, precio: 0, subtotal: 0, nota: null, consumo: "MESA" },
        { id: 504, lineaPadreId: 501, incluido: false, productoId: 33, producto: "Canela", cantidad: 1, precio: 5, subtotal: 5, nota: null, consumo: "MESA" },
      ],
    });

  it("las hijas van indentadas bajo el vaso: los incluidos lo dicen y el extra lleva su precio", () => {
    dibujar(conToppings());
    expect(screen.getByText("Arroz con leche M")).toBeInTheDocument();
    expect(screen.getByText("+ Oreo")).toBeInTheDocument();
    expect(screen.getByText("+ Chubi")).toBeInTheDocument();
    expect(screen.getAllByText("incluido")).toHaveLength(2);
    const canela = screen.getByText("+ Canela").parentElement!;
    expect(canela).toHaveTextContent(/Bs\s?5/);
  });

  it("las hijas no suman marcas de mesa o llevar: sólo el vaso la lleva", () => {
    dibujar(conToppings());
    expect(screen.getAllByText("M")).toHaveLength(1);
  });
});
