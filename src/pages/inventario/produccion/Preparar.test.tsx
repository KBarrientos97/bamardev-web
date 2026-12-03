import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LineaPreparado, ListaPreparados, Preparado, Produccion } from "../../../lib/recetas/tiposProduccion";
import { avisaAlCerrar, historialDePrueba } from "../../../test/historial";
import type { Almacen } from "../../../types";

/**
 * «¿Qué preparás hoy?» (CONTRATO-produccion-mermas §3.5): los campos arrancan
 * vacíos, «Vas a usar» dice lo que va a salir de cada insumo con las cuentas
 * del backend, lo que no alcanza se avisa y se puede guardar igual, y se manda
 * una sola vez con su clave.
 */

vi.setConfig({ testTimeout: 30_000 });

const sesion = vi.hoisted(() => ({
  permisos: ["insumos.gestionar", "costos.ver"] as string[],
  sucursalId: null as number | null,
  features: [] as string[],
}));

vi.mock("../../../store/AuthContext", () => ({
  useAuth: () => ({
    usuario: { id: 1, sucursalId: sesion.sucursalId, sucursal: null, permisos: sesion.permisos },
    negocio: { id: 1, tipoNegocio: "RESTAURANTE", features: sesion.features },
    rubro: "RESTAURANTE",
  }),
}));

vi.mock("../../../lib/api", () => ({
  api: { getSucursales: vi.fn(async () => []) },
}));

vi.mock("../../../lib/recetas/apiProduccion", () => ({
  apiProduccion: { preparados: vi.fn(), producir: vi.fn() },
  nuevaClaveDeEnvio: () => "clave-de-prueba",
}));

import { api } from "../../../lib/api";
import { apiProduccion } from "../../../lib/recetas/apiProduccion";
import Preparar from "./Preparar";

function linea(insumoId: number, nombre: string, unidad: string, medida: Partial<LineaPreparado>): LineaPreparado {
  return {
    insumoId,
    nombre,
    unidad,
    sePrepara: false,
    porciones: null,
    cantidad: null,
    porcionNombre: null,
    rindeCantidad: null,
    rindePorciones: null,
    costoBase: null,
    costo: null,
    ...medida,
  };
}

function preparado(id: number, nombre: string, rinde: number | null, lineas: LineaPreparado[], extra: Partial<Preparado> = {}): Preparado {
  return {
    id,
    nombre,
    categoriaId: 1,
    unidad: "Unidad",
    stock: 0,
    porcionNombre: null,
    rindeCantidad: null,
    rindePorciones: null,
    porciones: null,
    seCuenta: true,
    partes: null,
    rinde,
    costo: null,
    enPlatos: 0,
    sinCosto: [],
    lineas,
    ...extra,
  };
}

// El caso del pollo del contrato: un «Pollo» comprado (Bs 26) se prepara para
// broaster y para brasa, cada uno con 1 pollo y 20 g de sal (Bs 20 el kilo).
const POLLO = linea(5, "Pollo", "Unidad", { cantidad: 1, costoBase: 26 });
const SAL = linea(9, "Sal", "Kilogramo", { cantidad: 0.02, costoBase: 20 });
const BROASTER = preparado(8, "Pollo broaster", 1, [POLLO, SAL], { stock: 12 });
const BRASA = preparado(10, "Pollo brasa", 1, [POLLO, SAL], { stock: 3 });
const LLAJUA = preparado(11, "Llajua", null, [], { unidad: "Litro", stock: 2.5 });

const LISTA: ListaPreparados = {
  preparados: [BROASTER, BRASA, LLAJUA],
  insumos: [
    { id: 5, nombre: "Pollo", unidad: "Unidad", stock: 50 },
    { id: 9, nombre: "Sal", unidad: "Kilogramo", stock: 19.5 },
  ],
};

const HECHA: Produccion = {
  id: 77,
  fecha: "2026-11-29T14:00:00.000Z",
  estado: "HECHA",
  nota: null,
  usuario: "Dueño",
  almacen: { id: 1, nombre: "Principal" },
  lineas: [
    { preparadoId: 8, nombre: "Pollo broaster", unidad: "Unidad", cantidad: 30 },
    { preparadoId: 10, nombre: "Pollo brasa", unidad: "Unidad", cantidad: 20 },
  ],
  usados: [
    { insumoId: 5, nombre: "Pollo", unidad: "Unidad", cantidad: 50 },
    { insumoId: 9, nombre: "Sal", unidad: "Kilogramo", cantidad: 1 },
  ],
  costo: 1320,
};

function almacen(id: number, nombre: string, extra: Partial<Almacen> = {}): Almacen {
  return { id, nombre, grupo: null, activo: true, tipo: "SUCURSAL", esPrincipal: false, direccion: null, telefono: null, ...extra };
}

beforeEach(() => {
  vi.clearAllMocks();
  sesion.permisos = ["insumos.gestionar", "costos.ver"];
  sesion.sucursalId = null;
  sesion.features = [];
  vi.mocked(api.getSucursales).mockResolvedValue([almacen(1, "Principal", { esPrincipal: true })]);
  vi.mocked(apiProduccion.preparados).mockResolvedValue(LISTA);
  vi.mocked(apiProduccion.producir).mockResolvedValue(HECHA);
});

async function montar() {
  const onClose = vi.fn();
  const onListo = vi.fn();
  const onArmar = vi.fn();
  // Dentro de un router: el atrás del navegador con cantidades escritas pregunta (3-dic).
  render(
    <MemoryRouter>
      <Preparar onClose={onClose} onListo={onListo} onArmar={onArmar} />
    </MemoryRouter>,
  );
  await screen.findByText("Pollo broaster");
  await act(async () => {});
  return { onClose, onListo, onArmar };
}

const campo = (nombre: string) => screen.getByRole("textbox", { name: `Cuánto preparás de ${nombre}` }) as HTMLInputElement;
const escribir = (nombre: string, valor: string) => fireEvent.change(campo(nombre), { target: { value: valor } });
const guardar = () => screen.getByRole("button", { name: "Guardar" });
const vasAUsar = () => screen.getByRole("region", { name: "Vas a usar" });

describe("¿Qué preparás hoy?", () => {
  it("cada preparado con lo que hay y su campo vacío; sin foco puesto; Guardar apagado hasta escribir algo", async () => {
    await montar();
    expect(screen.getByRole("dialog", { name: "¿Qué preparás hoy?" })).toBeInTheDocument();
    expect(screen.getByText("hay 12")).toBeInTheDocument();
    expect(screen.getByText("hay 2,5 L")).toBeInTheDocument();
    for (const n of ["Pollo broaster", "Pollo brasa"]) expect(campo(n).value).toBe("");
    expect(document.activeElement?.tagName).not.toBe("INPUT");
    expect(guardar()).toBeDisabled();
    // Con un solo local, no se pregunta la sucursal.
    expect(screen.queryByRole("combobox", { name: "Sucursal" })).not.toBeInTheDocument();
    expect(apiProduccion.preparados).toHaveBeenCalledWith(null);
  });

  it("el que no tiene receta no se puede preparar: «Falta su receta · Armarla»", async () => {
    const { onArmar } = await montar();
    expect(campo("Llajua")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Armarla" }));
    expect(onArmar).toHaveBeenCalledWith(LLAJUA);
  });

  it("«Vas a usar»: 30 broaster y 20 brasa usan 50 pollos y 1 kg de sal, con lo que hay y lo que queda", async () => {
    await montar();
    expect(screen.queryByRole("region", { name: "Vas a usar" })).not.toBeInTheDocument();
    escribir("Pollo broaster", "30");
    escribir("Pollo brasa", "20");
    const vas = vasAUsar();
    const pollo = within(vas).getByText("Pollo").closest("li")!;
    expect(within(pollo).getByText("50 unidades")).toBeInTheDocument();
    expect(within(pollo).getByText("hay 50 · quedan 0")).toBeInTheDocument();
    const sal = within(vas).getByText("Sal").closest("li")!;
    expect(within(sal).getByText("1 kg")).toBeInTheDocument();
    expect(within(sal).getByText("hay 19,5 kg · quedan 18,5 kg")).toBeInTheDocument();
    // Alcanza todo: sin el aviso.
    expect(within(vas).queryByText(/no te alcanza/)).not.toBeInTheDocument();
    // Lo que cuesta: 50 × 26 + 1 × 20.
    expect(screen.getByText("Preparar esto te cuesta Bs 1.320,00.")).toBeInTheDocument();
  });

  it("si algo no alcanza se avisa en ámbar con los números y se puede guardar igual", async () => {
    await montar();
    escribir("Pollo broaster", "40");
    escribir("Pollo brasa", "20");
    const vas = vasAUsar();
    expect(within(vas).getByText("hay 50 · faltan 10")).toBeInTheDocument();
    // Desde el 2-dic, con números: uno por insumo que falte.
    expect(within(vas).getByText("No alcanza: Pollo — vas a usar 60 unidades y hay 50 (faltan 10).")).toBeInTheDocument();
    expect(guardar()).toBeEnabled();
  });

  it("guardar con algo que no alcanza pregunta: «Revisar» vuelve sin guardar, «Guardar igual» guarda", async () => {
    const { onListo } = await montar();
    escribir("Pollo broaster", "40");
    escribir("Pollo brasa", "20");
    fireEvent.click(guardar());
    const pregunta = screen.getByRole("dialog", { name: "No alcanza el stock" });
    expect(within(pregunta).getByText("Pollo: vas a usar 60 unidades y hay 50. Si guardás, queda en −10.")).toBeInTheDocument();
    expect(
      within(pregunta).getByText(
        "Si el número te parece raro, revisá la receta: para 1 unidad de Pollo broaster pide 1 unidad de Pollo y para 1 unidad de Pollo brasa pide 1 unidad de Pollo.",
      ),
    ).toBeInTheDocument();
    expect(apiProduccion.producir).not.toHaveBeenCalled();

    // «Revisar» (el de siempre, a la izquierda) vuelve con todo lo escrito.
    const botones = within(pregunta).getAllByRole("button").filter((b) => b.textContent);
    expect(botones.map((b) => b.textContent)).toEqual(["Revisar", "Guardar igual"]);
    fireEvent.click(within(pregunta).getByRole("button", { name: "Revisar" }));
    expect(screen.queryByRole("dialog", { name: "No alcanza el stock" })).not.toBeInTheDocument();
    expect(campo("Pollo broaster").value).toBe("40");
    expect(apiProduccion.producir).not.toHaveBeenCalled();

    fireEvent.click(guardar());
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog", { name: "No alcanza el stock" })).getByRole("button", { name: "Guardar igual" }));
    });
    expect(apiProduccion.producir).toHaveBeenCalledTimes(1);
    expect(onListo).toHaveBeenCalledWith(HECHA);
  });

  it("Escape en la pregunta la cierra a ella, no a «¿Qué preparás hoy?»", async () => {
    const { onClose } = await montar();
    escribir("Pollo broaster", "60");
    fireEvent.click(guardar());
    expect(screen.getByRole("dialog", { name: "No alcanza el stock" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "No alcanza el stock" })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(campo("Pollo broaster").value).toBe("60");
  });

  it("cada fila dice la proporción de su receta, como la tarjeta de Producción", async () => {
    await montar();
    const fila = (nombre: string) => campo(nombre).closest("li")!;
    expect(within(fila("Pollo broaster")).getByText("Para 1 unidad: 1 Pollo y 20 g de Sal")).toBeInTheDocument();
    // Sin receta, no hay proporción: está «Falta su receta».
    expect(within(fila("Llajua")).queryByText(/^Para /)).not.toBeInTheDocument();
  });

  it("un número que no vale dice por qué, debajo del campo", async () => {
    await montar();
    escribir("Pollo broaster", "0");
    expect(campo("Pollo broaster")).toHaveAttribute("aria-invalid", "true");
    expect(guardar()).toBeDisabled();
    const motivo = within(campo("Pollo broaster").closest("li")!).getByText(
      "Tiene que ser más de 0 y hasta 100.000, con 3 decimales como mucho.",
    );
    expect(campo("Pollo broaster")).toHaveAttribute("aria-describedby", motivo.id);
    escribir("Pollo broaster", "3");
    expect(screen.queryByText("Tiene que ser más de 0 y hasta 100.000, con 3 decimales como mucho.")).not.toBeInTheDocument();
  });

  it("Guardar manda sólo lo escrito, con la clave del envío y la nota; avisa lo que devolvió el backend", async () => {
    const { onListo } = await montar();
    escribir("Pollo broaster", "30");
    escribir("Pollo brasa", "20");
    fireEvent.change(screen.getByRole("textbox", { name: "Nota (opcional)" }), { target: { value: "  Para el sábado  " } });
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiProduccion.producir).toHaveBeenCalledTimes(1);
    expect(apiProduccion.producir).toHaveBeenCalledWith({
      nota: "Para el sábado",
      clienteRequestId: "clave-de-prueba",
      lineas: [
        { preparadoId: 8, cantidad: 30 },
        { preparadoId: 10, cantidad: 20 },
      ],
    });
    expect(onListo).toHaveBeenCalledWith(HECHA);
  });

  it("un doble toque manda una sola vez", async () => {
    let soltar: (p: Produccion) => void = () => {};
    vi.mocked(apiProduccion.producir).mockImplementation(() => new Promise<Produccion>((r) => (soltar = r)));
    const { onListo } = await montar();
    escribir("Pollo broaster", "30");
    // El mismo botón dos veces: el segundo toque llega con el envío en vuelo.
    const boton = guardar();
    fireEvent.click(boton);
    fireEvent.click(boton);
    expect(apiProduccion.producir).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
    await act(async () => soltar(HECHA));
    expect(onListo).toHaveBeenCalledTimes(1);
  });

  it("lo mal escrito no se manda: lo dice y no guarda", async () => {
    await montar();
    escribir("Pollo broaster", "30");
    escribir("Pollo brasa", "0,0005");
    expect(campo("Pollo brasa")).toHaveAttribute("aria-invalid", "true");
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiProduccion.producir).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "Revisá cuánto preparás de «Pollo brasa»: tiene que ser más de 0 y hasta 100.000, con 3 decimales como mucho.",
      ),
    ).toBeInTheDocument();
  });

  it("si el backend no guarda, lo dice y se puede volver a intentar con la MISMA clave", async () => {
    vi.mocked(apiProduccion.producir).mockRejectedValueOnce(new Error("Se cortó la conexión."));
    const { onListo } = await montar();
    escribir("Pollo broaster", "30");
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(screen.getByText("Se cortó la conexión.")).toBeInTheDocument();
    expect(onListo).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiProduccion.producir).toHaveBeenCalledTimes(2);
    const claves = vi.mocked(apiProduccion.producir).mock.calls.map(([input]) => input.clienteRequestId);
    expect(claves).toEqual(["clave-de-prueba", "clave-de-prueba"]);
    expect(onListo).toHaveBeenCalledWith(HECHA);
  });

  it("sin «costos.ver» no hay plata", async () => {
    sesion.permisos = ["insumos.gestionar"];
    await montar();
    escribir("Pollo broaster", "30");
    expect(vasAUsar()).toBeInTheDocument();
    expect(screen.queryByText(/te cuesta/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Bs/)).not.toBeInTheDocument();
  });

  it("con el costo de un insumo sin compras: «Costo incompleto»", async () => {
    const sinCostoSal = { ...LISTA, preparados: [preparado(8, "Pollo broaster", 1, [POLLO, { ...SAL, costoBase: null }])] };
    vi.mocked(apiProduccion.preparados).mockResolvedValue(sinCostoSal);
    await montar();
    escribir("Pollo broaster", "10");
    expect(screen.getByText("Preparar esto te cuesta Bs 260,00.")).toBeInTheDocument();
    expect(screen.getByText("Costo incompleto: Sal todavía no tiene ninguna compra.")).toBeInTheDocument();
  });
});

describe("¿Qué preparás hoy? · con más de una sucursal", () => {
  beforeEach(() => {
    sesion.features = ["multi_almacen"];
    vi.mocked(api.getSucursales).mockResolvedValue([
      almacen(1, "Principal", { esPrincipal: true }),
      almacen(2, "Sucursal norte"),
    ]);
  });

  it("la organización elige la sucursal (arranca en la principal) y lo que hay es de esa", async () => {
    await montar();
    const sucursal = await screen.findByRole("combobox", { name: "Sucursal" });
    expect(sucursal).toHaveValue("1");
    expect(apiProduccion.preparados).toHaveBeenLastCalledWith(1);
    await act(async () => {
      fireEvent.change(sucursal, { target: { value: "2" } });
    });
    await screen.findByText("Pollo broaster");
    expect(apiProduccion.preparados).toHaveBeenLastCalledWith(2);
    escribir("Pollo broaster", "5");
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiProduccion.producir).toHaveBeenCalledWith(expect.objectContaining({ almacenId: 2 }));
  });

  it("quien es de un local no elige: manda sin sucursal (el backend usa la suya)", async () => {
    sesion.sucursalId = 2;
    await montar();
    expect(screen.queryByRole("combobox", { name: "Sucursal" })).not.toBeInTheDocument();
    escribir("Pollo broaster", "5");
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiProduccion.producir).toHaveBeenCalledWith(expect.not.objectContaining({ almacenId: expect.anything() }));
  });
});

describe("¿Qué preparás hoy? · salir sin guardar y por qué no se puede guardar (3-dic)", () => {
  it("con todo vacío, una línea dice por qué «Guardar» está apagado; con una cantidad que sirve, se va", async () => {
    await montar();
    expect(guardar()).toBeDisabled();
    expect(screen.getByText("Escribí cuánto preparás de al menos uno.")).toBeInTheDocument();
    escribir("Pollo broaster", "0");
    expect(screen.getByText("Escribí cuánto preparás de al menos uno.")).toBeInTheDocument();
    escribir("Pollo broaster", "5");
    expect(screen.queryByText("Escribí cuánto preparás de al menos uno.")).not.toBeInTheDocument();
    expect(guardar()).toBeEnabled();
  });

  it("sin nada escrito, Cancelar cierra directo; con una cantidad escrita, pregunta", async () => {
    const { onClose } = await montar();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    escribir("Pollo broaster", "5");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    const pregunta = screen.getByRole("dialog", { name: "Salir sin guardar" });
    expect(within(pregunta).getByText("Tenés cantidades escritas que todavía no guardaste. Si salís ahora, se pierden.")).toBeInTheDocument();
    // Escape cierra la pregunta, no la hoja con lo escrito.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Salir sin guardar" })).not.toBeInTheDocument();
    expect(campo("Pollo broaster").value).toBe("5");
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByRole("button", { name: "Salir sin guardar" }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(apiProduccion.producir).not.toHaveBeenCalled();
  });

  describe("el atrás del navegador", () => {
    let h: ReturnType<typeof historialDePrueba>;
    beforeEach(() => {
      h = historialDePrueba(5);
    });
    afterEach(() => h.limpiar());

    it("con cantidades escritas se queda y pregunta; «Salir sin guardar» cierra la hoja sin repetir el viaje", async () => {
      const { onClose } = await montar();
      escribir("Pollo broaster", "5");
      h.viajar(4);
      expect(h.go).toHaveBeenCalledWith(1);
      h.viajar(5);
      expect(h.router).not.toHaveBeenCalled();
      fireEvent.click(within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByRole("button", { name: "Salir sin guardar" }));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(h.go).toHaveBeenCalledTimes(1);
    });

    it("sin nada escrito el atrás hace lo de siempre, y cerrar la pestaña avisa sólo con algo escrito", async () => {
      const { onClose } = await montar();
      expect(avisaAlCerrar()).toBe(false);
      h.viajar(4);
      expect(h.router).toHaveBeenCalledTimes(1);
      expect(onClose).not.toHaveBeenCalled();
      escribir("Pollo broaster", "5");
      expect(avisaAlCerrar()).toBe(true);
    });
  });
});
