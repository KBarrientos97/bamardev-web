import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PedidoPlataforma } from "../../lib/pedidosPlataforma/tipos";
import type { Caja, Credito, CupoEstado, Venta } from "../../types";
import { cupoEmprendedor } from "../../test/cupoFixtures";

/**
 * El detalle de una venta en "Ventas del turno".
 *
 * En bamardev-restaurant cada renglón dice si fue para la mesa o para llevar,
 * como siempre. En una farmacia no hay mesas: la venta se guarda como de local
 * y cada medicamento salía marcado "Mesa".
 */

const sesion = vi.hoisted(() => ({
  rubro: "RESTAURANTE" as string | undefined,
  cupo: null as CupoEstado | null,
  refrescarCupo: vi.fn(async () => {}),
  /** Sin features: la web falla abierto (`tieneFeature`). */
  features: undefined as string[] | undefined,
  /** Quien autoriza con PIN se autoriza a sí mismo (no le pide usuario). */
  permisos: ["ventas.anular", "autorizar.pin"] as string[],
  /** Las capacidades que el plan NO incluye (`incluye` da false). */
  sinCapacidades: [] as string[],
  /** ¿Ve las cuentas por cobrar? */
  creditos: false,
  /** Cuántos locales activos tiene el negocio (la sesión lo trae del login). */
  sucursalesActivas: undefined as number | undefined,
}));

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    rubro: sesion.rubro,
    negocio: { features: sesion.features, sucursalesActivas: sesion.sucursalesActivas },
    usuario: { rol: "ADMIN", permisos: sesion.permisos },
    puede: (s: string) => (s === "creditos" ? sesion.creditos : false),
    incluye: (c: string) => !sesion.sinCapacidades.includes(c),
    cupo: sesion.cupo,
    refrescarCupo: sesion.refrescarCupo,
  }),
}));

vi.mock("../../lib/api", () => ({
  api: {
    getVentas: vi.fn(),
    getVenta: vi.fn(),
    getPedidosPendientes: vi.fn(),
    getCreditos: vi.fn(),
    getResumenCreditos: vi.fn(),
    getFormasPago: vi.fn(),
    entregarPedido: vi.fn(),
    anularVenta: vi.fn(),
    pedidosPlataformaDeLaCaja: vi.fn(),
  },
}));

// El QR del negocio se baja del servidor: acá basta con el botón de "llegó".
vi.mock("../../components/QrCobro", () => ({
  QrParaCobrar: ({ onConfirmar, monto }: { onConfirmar: () => void; monto?: string }) => (
    <button onClick={onConfirmar}>Llegó el QR de {monto}</button>
  ),
}));

import { api } from "../../lib/api";
import PantallaHistorial from "./PantallaHistorial";

const venta = {
  id: 7,
  comprobante: "T-0007",
  estado: "APROBADO",
  fecha: "2026-09-30T19:00:00",
  total: 80,
  items: 2,
  detalles: [
    {
      productoId: 1,
      producto: "Pollo entero",
      cantidad: 1,
      precio: 60,
      subtotal: 60,
      nota: "sin cebolla",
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
  pagos: [{ formaPago: "Efectivo", monto: 80 }],
  formasPago: ["Efectivo"],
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
} as unknown as Venta;

beforeEach(() => {
  vi.clearAllMocks();
  // Cada test parte del restaurante: el que prueba otro rubro lo pone, y así
  // no se le pega al siguiente.
  sesion.rubro = "RESTAURANTE";
  sesion.cupo = null;
  sesion.features = undefined;
  sesion.permisos = ["ventas.anular", "autorizar.pin"];
  sesion.sinCapacidades = [];
  sesion.creditos = false;
  sesion.sucursalesActivas = undefined;
  vi.mocked(api.getVentas).mockResolvedValue([venta]);
  vi.mocked(api.getVenta).mockResolvedValue(venta);
  vi.mocked(api.getPedidosPendientes).mockResolvedValue([]);
  vi.mocked(api.getCreditos).mockResolvedValue([]);
  vi.mocked(api.getResumenCreditos).mockResolvedValue({});
  vi.mocked(api.getFormasPago).mockResolvedValue([
    { id: 10, nombre: "Efectivo" },
    { id: 11, nombre: "QR" },
  ]);
  vi.mocked(api.pedidosPlataformaDeLaCaja).mockResolvedValue({ pedidos: [] });
});

/** "Ventas del turno" de la caja 1, sin abrir nada. */
function montarHistorial() {
  render(
    <MemoryRouter>
      <PantallaHistorial caja={{ id: 1 } as Caja} onAtras={() => {}} onCierre={() => {}} onVerComprobante={() => {}} />
    </MemoryRouter>,
  );
}

async function abrirDetalle() {
  render(
    <MemoryRouter>
      <PantallaHistorial
        caja={{ id: 1 } as Caja}
        onAtras={() => {}}
        onCierre={() => {}}
        onVerComprobante={() => {}}
      />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /T-0007/ }));
  await screen.findByText("Pollo entero");
}

describe("bamardev-restaurant: cada renglón dice mesa o llevar", () => {
  it("como siempre", async () => {
    sesion.rubro = "RESTAURANTE";
    await abrirDetalle();
    expect(screen.getByText("Mesa")).toBeInTheDocument();
    expect(screen.getByText("Llevar")).toBeInTheDocument();
    expect(screen.getByText("sin cebolla")).toBeInTheDocument();
  });

  it("la nota se parte en cualquier lado: una palabra larga sin espacios no se sale de la línea (3-dic)", async () => {
    sesion.rubro = "RESTAURANTE";
    await abrirDetalle();
    expect(screen.getByText("sin cebolla")).toHaveClass("min-w-0", "wrap-anywhere");
  });
});

describe("farmacia: no hay mesas", () => {
  it("los renglones no dicen Mesa ni Llevar, y la nota sigue", async () => {
    sesion.rubro = "FARMACIA";
    await abrirDetalle();
    expect(screen.queryByText("Mesa")).not.toBeInTheDocument();
    expect(screen.queryByText("Llevar")).not.toBeInTheDocument();
    expect(screen.getByText("sin cebolla")).toBeInTheDocument();
  });
});

describe("peluquería (QA ronda 1)", () => {
  it("M-09: los renglones no dicen Mesa ni Llevar", async () => {
    sesion.rubro = "PELUQUERIA";
    await abrirDetalle();
    expect(screen.queryByText("Mesa")).not.toBeInTheDocument();
    expect(screen.queryByText("Llevar")).not.toBeInTheDocument();
  });

  it("B-21: anular no promete devolver stock de servicios", async () => {
    sesion.rubro = "PELUQUERIA";
    await abrirDetalle();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Anular venta" }));
    });
    const dialogo = screen.getByRole("dialog", { name: "Anular venta" });
    expect(dialogo).toHaveTextContent("si tenía productos, vuelven al inventario");
    expect(dialogo).not.toHaveTextContent("el stock vuelve al inventario");
  });

  it("restaurante: el texto de siempre", async () => {
    sesion.rubro = "RESTAURANTE";
    await abrirDetalle();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Anular venta" }));
    });
    expect(screen.getByRole("dialog", { name: "Anular venta" })).toHaveTextContent(
      "La venta queda anulada y el stock vuelve al inventario.",
    );
  });
});

describe("instituto (D5): la caja no trata la cuota como un producto", () => {
  const deCuotas = {
    ...venta,
    detalles: [{ productoId: 9, producto: "Barbería", cantidad: 1, precio: 750, subtotal: 750, nota: null, consumo: "LLEVAR", cuotaId: 11 }],
    cuotas: [
      {
        cuotaId: 11,
        concepto: "Cuota 1/3",
        numero: 1,
        totalCuotas: 3,
        carrera: "Barbería",
        materias: [{ id: 5, orden: 2, nombre: "Degradados" }],
        alumno: "Camila",
        cobrado: 750,
        pagado: 750,
        saldo: 0,
        estado: "PAGADA",
        saldoCurso: 1500,
        proximaCuota: null,
      },
    ],
  } as unknown as Venta;

  async function anular() {
    sesion.rubro = "ACADEMIA";
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Anular venta" }));
    });
    return screen.getByRole("dialog", { name: "Anular venta" });
  }

  function abrir(v: Venta) {
    vi.mocked(api.getVentas).mockResolvedValue([v]);
    vi.mocked(api.getVenta).mockResolvedValue(v);
    render(
      <MemoryRouter>
        <PantallaHistorial caja={{ id: 1 } as Caja} onAtras={() => {}} onCierre={() => {}} onVerComprobante={() => {}} />
      </MemoryRouter>,
    );
    return screen.findByRole("button", { name: /T-0007/ });
  }

  it("una venta con cuotas dice «Cuota 1/3 · Barbería» y que la cuota vuelve a quedar pendiente", async () => {
    sesion.rubro = "ACADEMIA";
    fireEvent.click(await abrir(deCuotas));
    expect(await screen.findByText(/Cuota 1\/3 · Barbería/)).toBeInTheDocument();
    // D6: los módulos con su nombre, de las materias de la cuota (sin pedir el grupo).
    expect(screen.getByText("M2 Degradados")).toBeInTheDocument();
    const dialogo = await anular();
    expect(dialogo).toHaveTextContent("la cuota vuelve a quedar pendiente");
    expect(dialogo).not.toHaveTextContent("stock");
  });

  it("mientras el detalle no cargó, en un instituto no promete devolver stock", async () => {
    sesion.rubro = "ACADEMIA";
    vi.mocked(api.getVentas).mockResolvedValue([venta]);
    // El detalle nunca llega: no se sabe qué cobró.
    vi.mocked(api.getVenta).mockReturnValue(new Promise(() => {}));
    render(
      <MemoryRouter>
        <PantallaHistorial caja={{ id: 1 } as Caja} onAtras={() => {}} onCierre={() => {}} onVerComprobante={() => {}} />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: /T-0007/ }));
    const dialogo = await anular();
    expect(dialogo).toHaveTextContent("si cobró cuotas, vuelven a quedar pendientes");
    expect(dialogo).not.toHaveTextContent("stock");
  });

  it("Lista 2 #9: los motivos de anular una cuota hablan de cuotas, no de «Producto equivocado»", async () => {
    sesion.rubro = "ACADEMIA";
    fireEvent.click(await abrir(deCuotas));
    await screen.findByText(/Cuota 1\/3 · Barbería/);
    const dialogo = await anular();
    for (const motivo of ["Error al cobrar", "Se cobró dos veces", "Cuota de otro estudiante", "Otro"]) {
      expect(within(dialogo).getByRole("button", { name: motivo })).toBeInTheDocument();
    }
    expect(within(dialogo).queryByRole("button", { name: "Producto equivocado" })).not.toBeInTheDocument();
    expect(within(dialogo).queryByRole("button", { name: "Devolución del cliente" })).not.toBeInTheDocument();
  });

  it("una venta de productos en el instituto conserva los motivos de siempre", async () => {
    sesion.rubro = "ACADEMIA";
    fireEvent.click(await abrir(venta));
    await screen.findByText("Pollo entero");
    const dialogo = await anular();
    expect(within(dialogo).getByRole("button", { name: "Producto equivocado" })).toBeInTheDocument();
    expect(within(dialogo).queryByRole("button", { name: "Cuota de otro estudiante" })).not.toBeInTheDocument();
  });

  it("con el detalle leído y sin cuotas, la venta es de productos y vale el texto de siempre", async () => {
    sesion.rubro = "ACADEMIA";
    fireEvent.click(await abrir(venta));
    await screen.findByText("Pollo entero");
    const dialogo = await anular();
    expect(dialogo).toHaveTextContent("el stock vuelve al inventario");
    expect(dialogo).not.toHaveTextContent("si cobró cuotas");
  });
});

describe("anular una venta cobrada por QR (los dos rubros)", () => {
  // El bug: lo cobrado por QR no se podía anular. Anular no es devolver la
  // plata, es el asiento: bloquearlo dejaba el stock (y en farmacia el libro de
  // controlados) mintiendo, mientras el cliente igual se iba con su plata.
  const mixta = {
    ...venta,
    pagos: [
      { formaPago: "Efectivo", monto: 30 },
      { formaPago: "QR", monto: 50 },
    ],
    formasPago: ["Efectivo", "QR"],
  } as unknown as Venta;

  beforeEach(() => {
    sesion.rubro = "RESTAURANTE";
    vi.mocked(api.getVentas).mockResolvedValue([mixta]);
    vi.mocked(api.getVenta).mockResolvedValue(mixta);
    vi.mocked(api.anularVenta).mockResolvedValue({ ...mixta, estado: "ANULADO" } as Venta);
  });

  it("se ofrece anular, y el diálogo dice por dónde vuelve cada parte de la plata", async () => {
    await abrirDetalle();
    expect(screen.queryByText("Esta venta no se puede anular")).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Anular venta" }));
    });
    const dialogo = screen.getByRole("dialog", { name: "Anular venta" });
    expect(dialogo).toHaveTextContent(/Bs 50,00 por QR: devolvelos por QR o transferencia/);
    expect(dialogo).toHaveTextContent("No salen de la caja");
    expect(dialogo).toHaveTextContent(/Bs 30,00 en efectivo: salen de la caja/);
  });

  it("pide el motivo antes de anular, y lo manda con el PIN", async () => {
    await abrirDetalle();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Anular venta" }));
    });
    const dialogo = screen.getByRole("dialog", { name: "Anular venta" });
    fireEvent.change(within(dialogo).getByLabelText("PIN de autorización"), {
      target: { value: "1234" },
    });
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Anular" }));
    });
    expect(dialogo).toHaveTextContent("Elegí el motivo");
    expect(api.anularVenta).not.toHaveBeenCalled();

    fireEvent.click(within(dialogo).getByRole("button", { name: "Devolución del cliente" }));
    fireEvent.change(within(dialogo).getByLabelText("Detalle del motivo"), {
      target: { value: "no era el que quería" },
    });
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Anular" }));
    });
    expect(api.anularVenta).toHaveBeenCalledWith(7, {
      autorizadorPin: "1234",
      motivo: "Devolución del cliente · no era el que quería",
    });
  });

  it("una venta anulada dice el motivo", async () => {
    const anulada = {
      ...mixta,
      estado: "ANULADO",
      motivoAnulacion: "Error al cobrar",
      anulacionAutorizadaPor: "Regente",
    } as unknown as Venta;
    vi.mocked(api.getVentas).mockResolvedValue([anulada]);
    vi.mocked(api.getVenta).mockResolvedValue(anulada);
    await abrirDetalle();
    expect(screen.getByText("Motivo: Error al cobrar")).toBeInTheDocument();
    expect(screen.getByText("Autorizó: Regente")).toBeInTheDocument();
  });
});

describe("QA PER-08: el recibo de una venta de mostrador se vuelve a dar", () => {
  it("una venta cobrada en el local ofrece el comprobante y lo abre con la venta completa", async () => {
    const onVerComprobante = vi.fn();
    render(
      <MemoryRouter>
        <PantallaHistorial
          caja={{ id: 1 } as Caja}
          onAtras={() => {}}
          onCierre={() => {}}
          onVerComprobante={onVerComprobante}
        />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: /T-0007/ }));
    await screen.findByText("Pollo entero");
    fireEvent.click(screen.getByRole("button", { name: "Ver comprobante" }));
    expect(onVerComprobante).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }));
  });

  it("una anulada no", async () => {
    const anulada = { ...venta, estado: "ANULADO" } as Venta;
    vi.mocked(api.getVentas).mockResolvedValue([anulada]);
    vi.mocked(api.getVenta).mockResolvedValue(anulada);
    await abrirDetalle();
    expect(screen.queryByRole("button", { name: "Ver comprobante" })).not.toBeInTheDocument();
  });
});

describe("QA DIA-15: un fiado no figura como una venta pagada en efectivo", () => {
  const listar = async () => {
    render(
      <MemoryRouter>
        <PantallaHistorial caja={{ id: 1 } as Caja} onAtras={() => {}} onCierre={() => {}} onVerComprobante={() => {}} />
      </MemoryRouter>,
    );
    return (await screen.findByRole("button", { name: /T-0007/ })).textContent;
  };
  const credito = { montoTotal: 70, adelanto: 20, saldo: 50 } as Venta["credito"];

  it("con adelanto dice cuánto se pagó y cuánto quedó fiado", async () => {
    vi.mocked(api.getVentas).mockResolvedValue([{ ...venta, total: 70, credito }]);
    expect(await listar()).toMatch(/Efectivo Bs.20,00 · Fiado Bs.50,00/);
  });

  it("sin adelanto, «Fiado/Crédito»", async () => {
    vi.mocked(api.getVentas).mockResolvedValue([
      { ...venta, formasPago: [], pagos: [], credito: { ...credito!, adelanto: 0 } },
    ]);
    expect(await listar()).toMatch(/Fiado\/Crédito/);
  });

  it("una venta pagada, como siempre", async () => {
    const texto = await listar();
    expect(texto).toMatch(/· Efectivo/);
    expect(texto).not.toMatch(/Fiado/);
  });
});

describe("Plan Emprendedor: anular devuelve el lugar del día (D10)", () => {
  async function anularLaVenta() {
    vi.mocked(api.anularVenta).mockResolvedValue({ ...venta, estado: "ANULADO" } as Venta);
    await abrirDetalle();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Anular venta" }));
    });
    const dialogo = screen.getByRole("dialog", { name: "Anular venta" });
    fireEvent.change(within(dialogo).getByLabelText("PIN de autorización"), { target: { value: "1234" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Devolución del cliente" }));
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Anular" }));
    });
    expect(api.anularVenta).toHaveBeenCalled();
  }

  it("con cupo, después de anular se vuelve a pedir el contador (si no, el POS seguía bloqueado)", async () => {
    sesion.cupo = cupoEmprendedor({ ventas: 50, saldo: 0 });
    await anularLaVenta();
    expect(sesion.refrescarCupo).toHaveBeenCalledTimes(1);
  });

  it("sin cupo (Básico, Profesional) no pide nada de más", async () => {
    await anularLaVenta();
    expect(sesion.refrescarCupo).not.toHaveBeenCalled();
  });
});

describe("los pedidos por entregar según el plan", () => {
  function abrir() {
    render(
      <MemoryRouter>
        <PantallaHistorial caja={{ id: 1 } as Caja} onAtras={() => {}} onCierre={() => {}} onVerComprobante={() => {}} />
      </MemoryRouter>,
    );
  }

  it("un restaurante Básico (recoger sin delivery) ve sus pedidos para recoger", async () => {
    // 14-oct: sólo se pedían con `delivery`. El pedido para recoger de otro
    // turno no aparecía y quedaba sin cobrar.
    sesion.features = ["pos", "caja", "recoger"];
    const pedido = { ...venta, id: 9, comprobante: "T-0009", tipoPedido: "RECOGER", estadoEntrega: "PENDIENTE", clienteNombre: "Ana" } as Venta;
    vi.mocked(api.getPedidosPendientes).mockResolvedValue([pedido]);
    abrir();
    expect(await screen.findByText("Ana")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cobrar y entregar" })).toBeInTheDocument();
  });

  it("un delivery por un servicio externo dice «Envío por Yango», no deja un repartidor vacío (PLAN-DELIVERY-EXTERNO)", async () => {
    sesion.features = ["pos", "caja", "delivery"];
    const pedido = {
      ...venta,
      id: 9,
      comprobante: "T-0009",
      tipoPedido: "DELIVERY",
      estadoEntrega: "PENDIENTE",
      clienteNombre: "Lucía",
      clienteDireccion: "Calle Los Tajibos 23",
      repartidor: null,
      entregaExterna: "Yango",
    } as Venta;
    vi.mocked(api.getPedidosPendientes).mockResolvedValue([pedido]);
    abrir();
    expect(await screen.findByText(/Calle Los Tajibos 23 · Envío por Yango/)).toBeInTheDocument();
    // Un delivery no tiene botón acá: lo avanza la bandeja de pedidos web.
    expect(screen.queryByRole("button", { name: "Cobrar y entregar" })).not.toBeInTheDocument();
  });

  it("sin recoger ni delivery (un salón de belleza) no se piden: sería un 403 (QA M-11)", async () => {
    sesion.features = ["pos", "caja", "agenda"];
    abrir();
    await screen.findByRole("button", { name: /T-0007/ });
    expect(api.getPedidosPendientes).not.toHaveBeenCalled();
  });
});

describe("ventas a revisar (C1)", () => {
  // El backend acepta la venta (ya se cobró, casi siempre sin señal) pero la
  // marca: la marca tiene que verse en la lista y en el detalle, con el porqué.
  const marcada = {
    ...venta,
    requiereRevision: true,
    motivosRevision: ["PRECIO_NO_RECONOCIDO", "STOCK_NEGATIVO"],
  } as unknown as Venta;
  const limpia = { ...venta, id: 8, comprobante: "T-0008" } as unknown as Venta;

  function montar() {
    render(
      <MemoryRouter>
        <PantallaHistorial
          caja={{ id: 1 } as Caja}
          onAtras={() => {}}
          onCierre={() => {}}
          onVerComprobante={() => {}}
        />
      </MemoryRouter>,
    );
  }

  it("la lista la marca con el motivo en palabras, y el detalle lo repite", async () => {
    vi.mocked(api.getVentas).mockResolvedValue([marcada]);
    vi.mocked(api.getVenta).mockResolvedValue(marcada);
    await abrirDetalle();
    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByText("A revisar")).toBeInTheDocument();
    expect(within(dialogo).getByText("Precio que nunca existió en el catálogo")).toBeInTheDocument();
    expect(within(dialogo).getByText("Dejó stock negativo")).toBeInTheDocument();
  });

  it("en la fila: la marca y los motivos juntos", async () => {
    vi.mocked(api.getVentas).mockResolvedValue([marcada]);
    montar();
    const fila = await screen.findByRole("button", { name: /T-0007/ });
    expect(fila).toHaveTextContent("A revisar");
    expect(fila).toHaveTextContent("Precio que nunca existió en el catálogo · Dejó stock negativo");
  });

  it("sin el campo (backend anterior) no se marca nada ni aparece el filtro", async () => {
    montar();
    const fila = await screen.findByRole("button", { name: /T-0007/ });
    expect(fila).not.toHaveTextContent("A revisar");
    expect(screen.queryByRole("button", { name: /^A revisar \(/ })).not.toBeInTheDocument();
  });

  it("el filtro deja sólo las marcadas y el total del turno no cambia", async () => {
    vi.mocked(api.getVentas).mockResolvedValue([marcada, limpia]);
    montar();
    await screen.findByRole("button", { name: /T-0008/ });
    fireEvent.click(screen.getByRole("button", { name: "A revisar (1)" }));
    expect(screen.getByRole("button", { name: /T-0007/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /T-0008/ })).not.toBeInTheDocument();
    // El resumen de arriba es del turno entero, no de lo filtrado.
    expect(screen.getByText(/2 ventas/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Todo (2)" }));
    expect(screen.getByRole("button", { name: /T-0008/ })).toBeInTheDocument();
  });

  it("un motivo que la web no conoce se muestra crudo, no se pierde", async () => {
    const rara = { ...marcada, motivosRevision: ["OTRO_MOTIVO_NUEVO"] } as unknown as Venta;
    vi.mocked(api.getVentas).mockResolvedValue([rara]);
    montar();
    expect(await screen.findByRole("button", { name: /T-0007/ })).toHaveTextContent(
      "OTRO_MOTIVO_NUEVO",
    );
  });
});

describe("los filtros rápidos del turno (22-nov)", () => {
  /** Una venta del turno: de mostrador y cobrada, salvo lo que se le cambie. */
  const deTurno = (id: number, hora: string, total: number, extra: Record<string, unknown> = {}) =>
    ({
      ...venta,
      id,
      comprobante: `T-000${id}`,
      fecha: `2026-11-22T${hora}:00.000Z`,
      total,
      pagos: [{ formaPago: "Efectivo", monto: total }],
      ...extra,
    }) as unknown as Venta;
  const dePlataforma = (id: number, hora: string, extra: Partial<PedidoPlataforma> = {}): PedidoPlataforma => ({
    id,
    clienteRequestId: `req-${id}`,
    plataforma: "YANGO",
    codigoExterno: `A-${id}`,
    fecha: `2026-11-22T${hora}:00.000Z`,
    almacen: { id: 3, nombre: "Central" },
    usuario: { id: 7, nombre: "Cajera" },
    cajaId: 1,
    total: 70,
    sinStock: false,
    anuladoEn: null,
    motivoAnulacion: null,
    detalles: [{ productoId: 5, nombre: "Combo", cantidad: 1, precio: 70, subtotal: 70 }],
    ...extra,
  });

  /** Las filas que se ven, en orden: «T-000N» las ventas y el N° de la app los pedidos. */
  const filasVisibles = () =>
    screen
      .getAllByRole("button", { name: /^T-000\d|^Ver el pedido/ })
      .map((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").match(/T-000\d|[A-Z]-\d+/)?.[0]);
  const pastilla = (nombre: string) => screen.getByRole("button", { name: nombre });
  const filtros = () => screen.queryByRole("group", { name: "Filtrar las ventas del turno" });

  beforeEach(() => {
    sesion.features = ["pos", "caja", "delivery", "recoger", "pedidos_yango", "pedidos_pedidosya"];
    sesion.permisos = ["ventas.anular", "autorizar.pin", "plataformas.registrar"];
  });

  it("con de todo en el turno: una pastilla por cosa, cada una deja lo suyo y los totales no cambian", async () => {
    vi.mocked(api.getVentas).mockResolvedValue([
      deTurno(1, "19:00", 80),
      deTurno(2, "18:00", 50, { vecesModificada: 1 }),
      deTurno(3, "17:00", 30, { tipoPedido: "DELIVERY", prepagado: true, estadoEntrega: "ENTREGADO" }),
      deTurno(4, "16:00", 40, { tipoPedido: "RECOGER", prepagado: true, estadoEntrega: "ENTREGADO" }),
      deTurno(5, "15:00", 99, { estado: "ANULADO" }),
    ]);
    vi.mocked(api.pedidosPlataformaDeLaCaja).mockResolvedValue({
      pedidos: [
        dePlataforma(31, "18:30"),
        dePlataforma(32, "16:30", {
          plataforma: "PEDIDOS_YA",
          codigoExterno: "B-32",
          total: 40,
          subtotal: 45,
          descuento: 5,
          observaciones: "sin ají",
        }),
      ],
    });
    montarHistorial();
    await screen.findByRole("button", { name: /Ver el pedido de PedidosYa/ });

    const nombres = within(filtros()!)
      .getAllByRole("button")
      .map((b) => b.textContent);
    expect(nombres).toEqual([
      "Todo (7)",
      "Ventas (3)",
      "Delivery (1)",
      "Recojo (1)",
      "Yango (1)",
      "PedidosYa (1)",
      "Modificadas (1)",
      "Anuladas (1)",
    ]);
    expect(pastilla("Todo (7)")).toHaveAttribute("aria-pressed", "true");
    expect(filasVisibles()).toEqual(["T-0001", "A-31", "T-0002", "T-0003", "B-32", "T-0004", "T-0005"]);

    const totales = () => {
      // Las cuatro vivas (80 + 50 + 30 + 40); ni la anulada ni los pedidos suman.
      expect(screen.getByText(/4 ventas/)).toHaveTextContent(/4 ventas · Bs\s?200[.,]00/);
      expect(screen.getByText(/Yango: 1 pedido/)).toHaveTextContent(
        /Yango: 1 pedido · Bs\s?70[.,]00 · PedidosYa: 1 pedido · Bs\s?40[.,]00/,
      );
    };
    totales();

    const casos: [string, string[]][] = [
      // La anulada es de mostrador: sale en «Ventas», tachada como siempre.
      ["Ventas (3)", ["T-0001", "T-0002", "T-0005"]],
      ["Delivery (1)", ["T-0003"]],
      ["Recojo (1)", ["T-0004"]],
      ["Yango (1)", ["A-31"]],
      ["PedidosYa (1)", ["B-32"]],
      ["Modificadas (1)", ["T-0002"]],
      ["Anuladas (1)", ["T-0005"]],
    ];
    for (const [nombre, filas] of casos) {
      fireEvent.click(pastilla(nombre));
      expect(pastilla(nombre)).toHaveAttribute("aria-pressed", "true");
      expect(filasVisibles()).toEqual(filas);
      totales();
    }

    fireEvent.click(pastilla("Todo (7)"));
    expect(filasVisibles()).toHaveLength(7);
  });

  it("un pedido de plataforma anulado sale en «Anuladas» y también en su plataforma", async () => {
    vi.mocked(api.getVentas).mockResolvedValue([deTurno(1, "19:00", 80), deTurno(5, "15:00", 99, { estado: "ANULADO" })]);
    vi.mocked(api.pedidosPlataformaDeLaCaja).mockResolvedValue({
      pedidos: [dePlataforma(31, "18:30"), dePlataforma(33, "14:00", { anuladoEn: "2026-11-22T14:10:00.000Z" })],
    });
    montarHistorial();
    await screen.findByRole("button", { name: /Ver el pedido de Yango N° A-33/ });
    fireEvent.click(pastilla("Anuladas (2)"));
    expect(filasVisibles()).toEqual(["T-0005", "A-33"]);
    fireEvent.click(pastilla("Yango (2)"));
    expect(filasVisibles()).toEqual(["A-31", "A-33"]);
  });

  it("sólo ventas de mostrador: no hay pastillas, se ve como siempre", async () => {
    vi.mocked(api.getVentas).mockResolvedValue([deTurno(1, "19:00", 80), deTurno(2, "18:00", 50), deTurno(3, "17:00", 30)]);
    montarHistorial();
    await screen.findByRole("button", { name: /T-0003/ });
    expect(filtros()).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Todo/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Ventas \(/ })).not.toBeInTheDocument();
    expect(filasVisibles()).toEqual(["T-0001", "T-0002", "T-0003"]);
  });

  it("si la pastilla elegida deja de existir al recargar, vuelve a «Todo» con la lista entera", async () => {
    const modificada = deTurno(2, "18:00", 50, { vecesModificada: 1 });
    vi.mocked(api.getVentas).mockResolvedValue([deTurno(1, "19:00", 80), modificada]);
    vi.mocked(api.getVenta).mockResolvedValue(modificada);
    montarHistorial();
    await screen.findByRole("button", { name: /T-0002/ });
    fireEvent.click(pastilla("Modificadas (1)"));
    expect(filasVisibles()).toEqual(["T-0002"]);

    // Se anula la modificada: al recargar ya no hay ninguna «Modificada».
    const anulada = { ...modificada, estado: "ANULADO" } as Venta;
    vi.mocked(api.anularVenta).mockResolvedValue(anulada);
    vi.mocked(api.getVentas).mockResolvedValue([deTurno(1, "19:00", 80), anulada]);
    fireEvent.click(screen.getByRole("button", { name: /T-0002/ }));
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Anular venta" }));
    });
    const dialogo = screen.getByRole("dialog", { name: "Anular venta" });
    fireEvent.change(within(dialogo).getByLabelText("PIN de autorización"), { target: { value: "1234" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Devolución del cliente" }));
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Anular" }));
    });

    expect(await screen.findByRole("button", { name: "Anuladas (1)" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Modificadas/ })).not.toBeInTheDocument();
    expect(pastilla("Todo (2)")).toHaveAttribute("aria-pressed", "true");
    expect(filasVisibles()).toEqual(["T-0001", "T-0002"]);
  });
});

describe("DEL-4: lo vendido del turno no cuenta los pedidos que se cobran al entregar", () => {
  const pedido = (extra: Partial<Venta>) => ({ ...venta, ...extra }) as Venta;
  /** Contra entrega y todavía en la calle: está en la caja, sin un peso cobrado. */
  const delivery = pedido({
    id: 9,
    comprobante: "T-0009",
    tipoPedido: "DELIVERY",
    prepagado: false,
    estadoEntrega: "PENDIENTE",
    total: 50,
    formasPago: [],
    pagos: [],
  });
  /** Se cobró al entregarlo: ya es plata del turno. */
  const recojoEntregado = pedido({
    id: 10,
    comprobante: "T-0010",
    tipoPedido: "RECOGER",
    prepagado: false,
    estadoEntrega: "ENTREGADO",
    total: 30,
  });
  /** Cobrado al tomarlo y esperando que el cliente pase. */
  const recojoPagado = pedido({
    id: 11,
    comprobante: "T-0011",
    tipoPedido: "RECOGER",
    prepagado: true,
    estadoEntrega: "PENDIENTE",
    total: 20,
  });

  beforeEach(() => {
    vi.mocked(api.getVentas).mockResolvedValue([venta, delivery, recojoEntregado, recojoPagado]);
  });

  it("el encabezado y «Vendido» suman lo cobrado, sin el delivery que nadie cobró todavía", async () => {
    // El bug: 80 + 50 + 30 + 20 = 180 «vendidos», con 50 que estaban en la
    // calle. La app y Reportes cuentan 130.
    montarHistorial();
    await screen.findByRole("button", { name: /T-0009/ });
    expect(screen.getByText("3 ventas · Bs 130,00")).toBeInTheDocument();
    const resumen = within(screen.getByRole("region", { name: "Resumen del turno" }));
    expect(resumen.getByText("Bs 130,00")).toBeInTheDocument();
  });

  it("cada pedido dice si está por entregar o entregado, y el que no se cobró, que cobra al entregar", async () => {
    montarHistorial();
    const sinCobrar = await screen.findByRole("button", { name: /T-0009/ });
    expect(sinCobrar).toHaveTextContent("Por entregar");
    expect(sinCobrar).toHaveTextContent("Cobra al entregar");
    expect(screen.getByRole("button", { name: /T-0010/ })).toHaveTextContent("Entregado");
    const pagado = screen.getByRole("button", { name: /T-0011/ });
    expect(pagado).toHaveTextContent("Por entregar");
    expect(pagado).not.toHaveTextContent("Cobra al entregar");
    // Una venta de mostrador no lleva marca de entrega.
    expect(screen.getByRole("button", { name: /T-0007/ })).not.toHaveTextContent(/entregar|Entregado/);
  });
});

describe("lo vendido del turno con un fiado: entero, y lo fiado aparte (29-oct)", () => {
  it("el fiado suma entero y la nota dice cuánto no entró a la caja, como el cierre", async () => {
    // Android restaba el saldo («Ventas de hoy» Bs 80 contra Bs 164 del
    // cierre) y la web sumaba entero sin decir nada, así que la cajera veía
    // más de lo que tenía en el cajón. Ahora las dos, como el «Total vendido»
    // del cierre: el vendido entero y «Incluye Bs X fiado, no entró a caja».
    const fiada = {
      ...venta,
      id: 12,
      comprobante: "T-0012",
      total: 84,
      credito: { clienteNombre: "Pensión Doña Rosa", montoTotal: 84, adelanto: 0, saldo: 84 },
    } as unknown as Venta;
    vi.mocked(api.getVentas).mockResolvedValue([venta, fiada]);
    montarHistorial();
    await screen.findByRole("button", { name: /T-0012/ });
    expect(screen.getByText("2 ventas · Bs 164,00")).toBeInTheDocument();
    expect(screen.getByText("· Bs 84,00 fiado")).toBeInTheDocument();
    const resumen = within(screen.getByRole("region", { name: "Resumen del turno" }));
    expect(resumen.getByText("Bs 164,00")).toBeInTheDocument();
    expect(resumen.getByText("Incluye Bs 84,00 fiado, no entró a caja")).toBeInTheDocument();
  });

  it("sin fiado no hay nota", async () => {
    vi.mocked(api.getVentas).mockResolvedValue([venta]);
    montarHistorial();
    await screen.findByRole("button", { name: /T-0007/ });
    expect(screen.queryByText(/fiado, no entró a caja/)).not.toBeInTheDocument();
  });
});

describe("BUG-finanzas-10: lo fiado en el turno aparece en las cuentas por cobrar", () => {
  const abierto = {
    id: 1,
    codigo: "CR-1",
    ventaId: 7,
    clienteId: 3,
    clienteNombre: "Pensión Doña Rosa",
    clienteTelefono: null,
    montoTotal: 56,
    adelanto: 0,
    saldo: 56,
    fechaCompromiso: "2026-11-05",
    estado: "PENDIENTE",
    vencido: false,
    diasParaVencer: 8,
  } as Credito;

  beforeEach(() => {
    sesion.creditos = true;
    vi.mocked(api.getCreditos).mockResolvedValue([abierto]);
  });

  it("«· Bs X fiado en tu turno» sale con el número del resumen de créditos", async () => {
    // El renglón existía en CuentasPorCobrar, pero nadie le pasaba el número.
    vi.mocked(api.getResumenCreditos).mockResolvedValue({ fiadoEnTurno: 56 });
    montarHistorial();
    expect(await screen.findByText(/Bs 56,00 fiado en tu turno/)).toBeInTheDocument();
  });

  it("sin el dato (un servidor anterior, o falla) el bloque sale como siempre, sin ese renglón", async () => {
    vi.mocked(api.getResumenCreditos).mockRejectedValue(new Error("sin red"));
    montarHistorial();
    expect(await screen.findByText(/1 crédito abierto/)).toBeInTheDocument();
    expect(screen.queryByText(/fiado en tu turno/)).not.toBeInTheDocument();
  });

  it("nada fiado en el turno: no dice «Bs 0,00 fiado»", async () => {
    vi.mocked(api.getResumenCreditos).mockResolvedValue({ fiadoEnTurno: 0 });
    montarHistorial();
    expect(await screen.findByText(/1 crédito abierto/)).toBeInTheDocument();
    expect(screen.queryByText(/fiado en tu turno/)).not.toBeInTheDocument();
  });
});

describe("CAJA-5 / DEL-1: «Cobrar y entregar» un pedido para recoger, también mixto", () => {
  const recojo = {
    ...venta,
    id: 9,
    comprobante: "T-0009",
    tipoPedido: "RECOGER",
    estadoEntrega: "PENDIENTE",
    prepagado: false,
    clienteNombre: "Ana",
    total: 100,
  } as Venta;

  beforeEach(() => {
    sesion.features = ["pos", "caja", "recoger", "pago_qr_mixto"];
    vi.mocked(api.getPedidosPendientes).mockResolvedValue([recojo]);
    vi.mocked(api.entregarPedido).mockResolvedValue({ ...recojo, estadoEntrega: "ENTREGADO" } as Venta);
  });

  async function abrirCobro() {
    montarHistorial();
    fireEvent.click(await screen.findByRole("button", { name: "Cobrar y entregar" }));
    const dialogo = screen.getByRole("dialog", { name: "Cobrar y entregar" });
    // Las formas de pago llegan del servidor.
    await act(async () => {});
    return dialogo;
  }

  const confirmar = async (dialogo: HTMLElement) => {
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Cobrar y entregar" }));
    });
  };

  it("una parte por QR y el resto en efectivo: los dos pagos suman el total, y da el vuelto", async () => {
    // El bug: sólo Efectivo o QR. El cliente que pagaba una parte de cada
    // uno se cargaba todo a un medio y los dos arqueos quedaban descuadrados.
    const dialogo = await abrirCobro();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Mixto" }));
    fireEvent.change(within(dialogo).getByLabelText(/Monto pagado por QR/), { target: { value: "60" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Llegó el QR de Bs 60,00" }));
    expect(dialogo).toHaveTextContent("Falta cubrir Bs 40,00");
    fireEvent.change(within(dialogo).getByLabelText(/Efectivo recibido/), { target: { value: "50" } });
    expect(dialogo).toHaveTextContent("Cambio: Bs 10,00");
    await confirmar(dialogo);
    expect(api.entregarPedido).toHaveBeenCalledWith(9, [
      { formaPagoId: 11, monto: 60 },
      { formaPagoId: 10, monto: 40, recibido: 50 },
    ]);
  });

  it("si el QR cubre todo, pide cobrar con QR (el backend rechaza un efectivo de 0)", async () => {
    const dialogo = await abrirCobro();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Mixto" }));
    fireEvent.change(within(dialogo).getByLabelText(/Monto pagado por QR/), { target: { value: "100" } });
    await confirmar(dialogo);
    expect(dialogo).toHaveTextContent("Si el QR cubre todo, cobrá con el método QR.");
    expect(api.entregarPedido).not.toHaveBeenCalled();
  });

  it("sin confirmar que llegó el QR, no entrega", async () => {
    const dialogo = await abrirCobro();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Mixto" }));
    fireEvent.change(within(dialogo).getByLabelText(/Monto pagado por QR/), { target: { value: "60" } });
    fireEvent.change(within(dialogo).getByLabelText(/Efectivo recibido/), { target: { value: "40" } });
    await confirmar(dialogo);
    expect(dialogo).toHaveTextContent("Confirmá que el pago por QR llegó antes de entregar.");
    expect(api.entregarPedido).not.toHaveBeenCalled();
  });

  it("en efectivo, con el atajo del monto justo", async () => {
    const dialogo = await abrirCobro();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Bs 100,00" }));
    await confirmar(dialogo);
    expect(api.entregarPedido).toHaveBeenCalledWith(9, [{ formaPagoId: 10, monto: 100, recibido: 100 }]);
  });

  it("sin QR en el plan no hay Mixto ni QR: se cobra en efectivo", async () => {
    sesion.sinCapacidades = ["pago_qr_mixto"];
    const dialogo = await abrirCobro();
    expect(within(dialogo).queryByRole("button", { name: "Mixto" })).not.toBeInTheDocument();
    expect(within(dialogo).queryByRole("button", { name: "QR" })).not.toBeInTheDocument();
    expect(within(dialogo).getByLabelText(/Efectivo recibido/)).toBeInTheDocument();
  });
});

describe("farmacia (guarda de DEL-4 y CAJA-5): los pedidos se cuentan y se cobran como en el restaurante", () => {
  // A propósito, sin mirar el rubro, como la app (`construirHistorial` y
  // `CobrarFragment.paraEntregar`): farmacia, minimarket, ferretería y
  // repuestos también pueden tomar delivery y recojo. Si alguien ata esto al
  // restaurante, la farmacia vuelve a contar como vendido lo que el
  // repartidor todavía no cobró, y a cargar a un solo medio el recojo que se
  // paga mitad por QR.
  beforeEach(() => {
    sesion.rubro = "FARMACIA";
    sesion.features = ["pos", "caja", "delivery", "recoger", "pago_qr_mixto"];
  });

  it("un delivery contra entrega sin cobrar no suma en «N ventas · Bs X» ni en «Vendido», y dice «Por entregar»", async () => {
    const delivery = {
      ...venta,
      id: 9,
      comprobante: "T-0009",
      tipoPedido: "DELIVERY",
      prepagado: false,
      estadoEntrega: "PENDIENTE",
      total: 50,
      formasPago: [],
      pagos: [],
    } as unknown as Venta;
    vi.mocked(api.getVentas).mockResolvedValue([venta, delivery]);
    montarHistorial();
    const fila = await screen.findByRole("button", { name: /T-0009/ });
    // Antes: «2 ventas · Bs 130,00», con 50 que estaban en la calle.
    expect(screen.getByText("1 venta · Bs 80,00")).toBeInTheDocument();
    const resumen = within(screen.getByRole("region", { name: "Resumen del turno" }));
    expect(resumen.getByText("Bs 80,00")).toBeInTheDocument();
    expect(fila).toHaveTextContent("Por entregar");
    expect(fila).toHaveTextContent("Cobra al entregar");
  });

  it("«Cobrar y entregar» un recojo ofrece Mixto si el plan tiene QR/mixto, y manda los dos pagos", async () => {
    const recojo = {
      ...venta,
      id: 9,
      comprobante: "T-0009",
      tipoPedido: "RECOGER",
      estadoEntrega: "PENDIENTE",
      prepagado: false,
      clienteNombre: "Ana",
      total: 100,
    } as unknown as Venta;
    vi.mocked(api.getPedidosPendientes).mockResolvedValue([recojo]);
    vi.mocked(api.entregarPedido).mockResolvedValue({ ...recojo, estadoEntrega: "ENTREGADO" } as Venta);
    montarHistorial();
    fireEvent.click(await screen.findByRole("button", { name: "Cobrar y entregar" }));
    const dialogo = screen.getByRole("dialog", { name: "Cobrar y entregar" });
    // Las formas de pago llegan del servidor.
    await act(async () => {});
    fireEvent.click(within(dialogo).getByRole("button", { name: "Mixto" }));
    fireEvent.change(within(dialogo).getByLabelText(/Monto pagado por QR/), { target: { value: "60" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Llegó el QR de Bs 60,00" }));
    fireEvent.change(within(dialogo).getByLabelText(/Efectivo recibido/), { target: { value: "40" } });
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Cobrar y entregar" }));
    });
    expect(api.entregarPedido).toHaveBeenCalledWith(9, [
      { formaPagoId: 11, monto: 60 },
      { formaPagoId: 10, monto: 40, recibido: 40 },
    ]);
  });
});

describe("BUG-admin-7: «Anular» depende del permiso, no de la feature autorizacion_pin", () => {
  it("sin la feature (el backend la desató del PIN el 19-oct) igual se ofrece anular", async () => {
    sesion.sinCapacidades = ["autorizacion_pin"];
    await abrirDetalle();
    expect(screen.getByRole("button", { name: "Anular venta" })).toBeInTheDocument();
  });

  it("sin el permiso de anular no se ofrece, aunque el plan tenga la feature", async () => {
    sesion.permisos = ["autorizar.pin"];
    await abrirDetalle();
    expect(screen.queryByRole("button", { name: "Anular venta" })).not.toBeInTheDocument();
  });
});

describe("QA R1 N17: «Efectivo recibido» de un recoger de la página arranca con lo que dijo el cliente", () => {
  const recojoWeb = {
    ...venta,
    id: 19,
    comprobante: "T-0019",
    tipoPedido: "RECOGER",
    estadoEntrega: "PENDIENTE",
    prepagado: false,
    clienteNombre: "Beto",
    total: 35,
    pedidoWeb: { id: 3, numero: 42, latitud: null, longitud: null, referencia: null, formaPago: "EFECTIVO", pagaCon: 50, salioEn: null },
  } as Venta;

  async function abrir(v: Venta) {
    sesion.features = ["pos", "caja", "recoger", "pago_qr_mixto"];
    vi.mocked(api.getPedidosPendientes).mockResolvedValue([v]);
    montarHistorial();
    fireEvent.click(await screen.findByRole("button", { name: "Cobrar y entregar" }));
    const dialogo = screen.getByRole("dialog", { name: "Cobrar y entregar" });
    await act(async () => {});
    return dialogo;
  }

  it("con «paga con Bs 50» y un total de Bs 35, ya viene Bs 50 y el cambio calculado", async () => {
    const dialogo = await abrir(recojoWeb);
    expect(within(dialogo).getByLabelText("Efectivo recibido")).toHaveValue("50,00");
    expect(within(dialogo).getByText(/Cambio: Bs 15,00/)).toBeInTheDocument();
  });

  it("sin «paga con», o un recoger que no vino de la página, arranca vacío como siempre", async () => {
    const dialogo = await abrir({ ...recojoWeb, pedidoWeb: { ...recojoWeb.pedidoWeb!, pagaCon: null } } as Venta);
    expect(within(dialogo).getByLabelText("Efectivo recibido")).toHaveValue("");
  });

  it("un recoger de la caja (sin pedido de la página) no cambia", async () => {
    const dialogo = await abrir({ ...recojoWeb, pedidoWeb: null } as Venta);
    expect(within(dialogo).getByLabelText("Efectivo recibido")).toHaveValue("");
  });
});

describe("M6 (QA R2): los pendientes dicen de qué local son cuando hay varios", () => {
  const deBrisas = {
    ...venta,
    id: 21,
    comprobante: "T-0021",
    tipoPedido: "RECOGER",
    estadoEntrega: "PENDIENTE",
    prepagado: false,
    clienteNombre: "Ana",
    total: 100,
    almacen: { id: 3, nombre: "Las Brisas" },
  } as unknown as Venta;

  beforeEach(() => {
    sesion.features = ["pos", "caja", "recoger", "multi_almacen"];
    vi.mocked(api.getPedidosPendientes).mockResolvedValue([deBrisas]);
  });

  it("con dos locales, el pendiente trae el nombre del suyo", async () => {
    sesion.sucursalesActivas = 2;
    montarHistorial();
    await screen.findByRole("button", { name: "Cobrar y entregar" });
    expect(screen.getByText("Las Brisas")).toBeInTheDocument();
  });

  it("con un solo local no se agrega nada (el negocio de una sede no cambia)", async () => {
    sesion.sucursalesActivas = 1;
    montarHistorial();
    await screen.findByRole("button", { name: "Cobrar y entregar" });
    expect(screen.queryByText("Las Brisas")).not.toBeInTheDocument();
  });
});

describe("Modificar una venta ya cobrada (15-nov)", () => {
  /** La venta de mostrador del turno abierto (la caja 1 de `montar`). */
  const delTurno = { ...venta, cajaId: 1 } as Venta;
  const onModificar = vi.fn();

  async function abrir(completa: Venta, lista: Venta = completa) {
    vi.mocked(api.getVentas).mockResolvedValue([lista]);
    vi.mocked(api.getVenta).mockResolvedValue(completa);
    render(
      <MemoryRouter>
        <PantallaHistorial
          caja={{ id: 1 } as Caja}
          onAtras={() => {}}
          onCierre={() => {}}
          onVerComprobante={() => {}}
          onModificar={onModificar}
        />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: /T-0007/ }));
    await screen.findByText("Pollo entero");
  }

  it("la venta de mostrador del turno se puede modificar, y se abre con la venta ENTERA", async () => {
    await abrir(delTurno);
    fireEvent.click(screen.getByRole("button", { name: "Modificar venta" }));
    // La entera (con renglones, pagos y versión), no el resumen de la lista.
    expect(onModificar).toHaveBeenCalledWith(delTurno);
  });

  it("sin el permiso de anular no se ofrece: es la misma puerta", async () => {
    sesion.permisos = ["ventas.historial"];
    await abrir(delTurno);
    expect(screen.queryByRole("button", { name: "Modificar venta" })).not.toBeInTheDocument();
  });

  it("no se ofrece en una farmacia: su venta lleva lote y receta", async () => {
    sesion.rubro = "FARMACIA";
    await abrir(delTurno);
    expect(screen.queryByRole("button", { name: "Modificar venta" })).not.toBeInTheDocument();
  });

  it.each([
    ["de otro turno (la caja abierta es otra)", { cajaId: 99 }],
    ["fiada", { credito: { id: 1, adelanto: 0, saldo: 80 } }],
    ["de una mesa del salón", { mesa: "M1" }],
    ["con descuento", { descuentoTotal: 5 }],
    ["anulada", { estado: "ANULADO" }],
    ["un pedido para recoger", { tipoPedido: "RECOGER", estadoEntrega: "ENTREGADO" }],
  ])("no se ofrece en una venta %s", async (_caso, cambio) => {
    await abrir({ ...delTurno, ...cambio } as Venta);
    expect(screen.queryByRole("button", { name: "Modificar venta" })).not.toBeInTheDocument();
  });

  it("sin quien abra el cambio (otra pantalla que reusa el historial) tampoco", async () => {
    vi.mocked(api.getVenta).mockResolvedValue(delTurno);
    await abrirDetalle();
    expect(screen.queryByRole("button", { name: "Modificar venta" })).not.toBeInTheDocument();
  });

  /**
   * 2-dic: el servidor la rechaza al final («Esta venta tiene platos con
   * receta…»), y la web dejaba entrar al cambio, pedía el PIN y recién ahí
   * fallaba. Ahora no se ofrece y se dice por qué, como con los toppings.
   */
  it("con platos con receta (lo dice el servidor con `conRecetas`) no se ofrece, y dice por qué", async () => {
    await abrir({ ...delTurno, conRecetas: true } as Venta);
    expect(screen.queryByRole("button", { name: "Modificar venta" })).not.toBeInTheDocument();
    expect(screen.getByText("Esta venta tiene platos con receta: para cambiarla, anulala y cargala de nuevo.")).toBeInTheDocument();
  });

  it("un servidor anterior, sin `conRecetas`: alcanza con una línea con su armado, que se lee debajo del nombre", async () => {
    const conArmado = {
      ...delTurno,
      detalles: [{ ...delTurno.detalles![0], armadoTexto: "Pierna y contra · Sin fideo" }, delTurno.detalles![1]],
    } as Venta;
    await abrir(conArmado);
    expect(screen.queryByRole("button", { name: "Modificar venta" })).not.toBeInTheDocument();
    expect(screen.getByText("Esta venta tiene platos con receta: para cambiarla, anulala y cargala de nuevo.")).toBeInTheDocument();
    const armado = screen.getByText("Pierna y contra · Sin fideo");
    // Debajo del nombre, como en el comprobante.
    expect(screen.getByText("Pollo entero").closest("p")!.compareDocumentPosition(armado) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(armado.className).toContain("italic");
  });

  it("sin recetas, nada de eso: se ofrece y no se dice nada", async () => {
    await abrir({ ...delTurno, conRecetas: false } as Venta);
    expect(screen.getByRole("button", { name: "Modificar venta" })).toBeInTheDocument();
    expect(screen.queryByText(/platos con receta/)).not.toBeInTheDocument();
  });

  const modificada = {
    ...delTurno,
    total: 75,
    vecesModificada: 1,
    modificadaEn: "2026-09-30T19:10:00",
    modificaciones: [
      {
        id: 3,
        fecha: "2026-09-30T19:10:00",
        usuario: "Cata Cajera",
        autorizadoPor: "Ana Encargada",
        motivo: "El cliente cambió de idea",
        totalAntes: 80,
        totalDespues: 75,
        diferencia: -5,
        pagos: [{ formaPagoId: 10, formaPago: "Efectivo", monto: -5 }],
        antes: [
          { productoId: 1, producto: "Pollo entero", cantidad: 1, precio: 60, subtotal: 60, consumo: "MESA", nota: null },
          { productoId: 2, producto: "Gaseosa 2L", cantidad: 1, precio: 20, subtotal: 20, consumo: "LLEVAR", nota: null },
        ],
        despues: [
          { productoId: 1, producto: "Pollo entero", cantidad: 1, precio: 60, subtotal: 60, consumo: "MESA", nota: null },
          { productoId: 3, producto: "Gaseosa 1L", cantidad: 1, precio: 15, subtotal: 15, consumo: "LLEVAR", nota: null },
        ],
      },
    ],
  } as Venta;

  it("la lista marca la venta modificada, y el detalle cuenta el cambio entero", async () => {
    await abrir(modificada, { ...venta, vecesModificada: 1 } as Venta);
    // En la lista, sin abrir nada.
    expect(screen.getByText("Modificada")).toBeInTheDocument();
    const caja = screen.getByText("Venta modificada").parentElement!;
    expect(caja).toHaveTextContent("de Bs 80,00 a Bs 75,00: se devolvieron Bs 5,00 en efectivo");
    expect(caja).toHaveTextContent("Salió: 1× Gaseosa 2L");
    expect(caja).toHaveTextContent("Entró: 1× Gaseosa 1L");
    expect(caja).toHaveTextContent("Motivo: El cliente cambió de idea");
    expect(caja).toHaveTextContent("Lo hizo Cata Cajera · autorizó Ana Encargada con su PIN");
  });

  it("una venta que nunca se modificó no dice nada de cambios", async () => {
    await abrir(delTurno);
    expect(screen.queryByText("Modificada")).not.toBeInTheDocument();
    expect(screen.queryByText("Venta modificada")).not.toBeInTheDocument();
  });

  it("la plata devuelta en efectivo de una venta cobrada por QR se dice con palabras, no como un pago negativo", async () => {
    await abrir({
      ...modificada,
      pagos: [
        { formaPagoId: 11, formaPago: "QR", monto: 80 },
        { formaPagoId: 10, formaPago: "Efectivo", monto: -5 },
      ],
    } as Venta);
    const fila = screen.getByText("Devuelto en efectivo").parentElement!;
    expect(fila).toHaveTextContent("− Bs 5,00");
  });
});
