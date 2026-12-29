import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** «Pagar al personal» (billar, Kevin, 27-dic): quién, qué período, lo que trabajó, las extra y con qué. */

const personal = vi.hoisted(() => vi.fn());
const pagos = vi.hoisted(() => vi.fn());
const pagar = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ rubro: "BILLAR", puede: (_: string): boolean => true }));
vi.mock("./apiSueldos", () => ({ apiSueldos: { personal, pagos, pagar } }));
vi.mock("../../../store/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../../../lib/useSucursalGasto", () => ({
  useSucursalDelGasto: () => ({ elegir: false, validar: () => null, paraEnviar: () => null }),
}));

import type { CadaCuanto, FormaSueldo, PagosDePersona, PatronDeDia } from "./apiSueldos";
import { BotonPagarPersonal } from "./BotonPagarPersonal";
import PagarPersonal from "./PagarPersonal";

const diasDesde = (desde: string, n: number) =>
  Array.from({ length: n }, (_, i) => new Date(Date.parse(`${desde}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
const SEMANA = {
  cada: "SEMANA" as CadaCuanto,
  desde: "2026-12-21",
  hasta: "2026-12-27",
  titulo: "Semana del 21 al 27 dic",
  dias: diasDesde("2026-12-21", 7),
  hoy: "2026-12-27",
  anterior: "2026-12-14",
  siguiente: null,
};
const MES = {
  cada: "MES" as CadaCuanto,
  desde: "2026-12-01",
  hasta: "2026-12-31",
  titulo: "Diciembre 2026",
  dias: diasDesde("2026-12-01", 31),
  hoy: "2026-12-27",
  anterior: "2026-11-01",
  siguiente: null,
};

const persona = (nombre: string, forma: FormaSueldo, montoBs: number | null, cada: CadaCuanto = "SEMANA", horaExtraBs: number | null = 15) => ({
  id: 1,
  nombre,
  cargo: null,
  conUsuario: false,
  activo: true,
  forma,
  montoBs,
  porDia: [] as PatronDeDia[],
  deHoy: null,
  cada,
  horaExtraBs,
  pagadoHoy: 0,
  pagadoAparte: null,
});
const tocar = (nombre: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: nombre }));
  });
const escribir = (campo: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(campo), { target: { value } });
const total = () => screen.getByTestId("total-pago");

/** Abre el diálogo y elige a la única persona de la lista. */
async function abrir(p: ReturnType<typeof persona>, datos: Partial<PagosDePersona> = {}) {
  personal.mockResolvedValue([p]);
  pagos.mockResolvedValue({ personalId: 1, periodo: SEMANA, pagos: [], sueltos: [], ...datos });
  const onPagado = vi.fn();
  render(<PagarPersonal onClose={vi.fn()} onPagado={onPagado} />);
  fireEvent.click(await screen.findByRole("button", { name: p.nombre }));
  await screen.findByText(datos.periodo?.titulo ?? SEMANA.titulo);
  return onPagado;
}

beforeEach(() => {
  auth.rubro = "BILLAR";
  auth.puede = () => true;
  personal.mockReset();
  pagos.mockReset();
  pagar.mockReset();
  pagar.mockResolvedValue({ gastoId: 9 });
});

describe("PagarPersonal", () => {
  it("por día, el caso de La Tacada: 6 días a 75 y 5 h extra a 15 son 525, en un solo pago", async () => {
    const onPagado = await abrir(persona("Rosa", "DIA", 75));
    expect(screen.getByText(/Gana Bs 75,00 por día y cobra cada semana\./)).toBeInTheDocument();
    expect(screen.getByLabelText("Sueldo por día")).toHaveValue("75,00");
    expect(screen.getByLabelText("Bs por hora extra")).toHaveValue("15,00");
    expect(total()).toHaveTextContent("Bs 0,00");
    await tocar("Pagar a Rosa");
    expect(screen.getByText("Elegí los días que trabajó.")).toBeInTheDocument();
    await tocar("Todos");
    await tocar("Dom 27");
    escribir("Horas extra", "5");
    expect(screen.getByText("6 días × Bs 75,00 = Bs 450,00")).toBeInTheDocument();
    expect(screen.getByText("5 h extra × Bs 15,00 = Bs 75,00")).toBeInTheDocument();
    expect(total()).toHaveTextContent("Bs 525,00");
    await tocar("Pagar a Rosa");
    expect(screen.getByText("Elegí cómo le pagaste.")).toBeInTheDocument();
    await tocar("QR");
    const boton = screen.getByRole("button", { name: "Pagar a Rosa" });
    await act(async () => {
      fireEvent.click(boton);
      fireEvent.click(boton);
    });
    expect(pagar).toHaveBeenCalledExactlyOnceWith({
      personalId: 1,
      cada: "SEMANA",
      desde: "2026-12-21",
      forma: "DIA",
      tarifaBs: 75,
      dias: SEMANA.dias.slice(0, 6),
      horasExtra: 5,
      valorHoraExtraBs: 15,
      monto: 525,
      metodoPago: "QR",
      sucursalId: null,
    });
    // Queda abierto para pagarle al que sigue.
    expect(screen.getByText("Listo: Rosa, Bs 525,00 por QR.")).toBeInTheDocument();
    expect(screen.queryByTestId("total-pago")).not.toBeInTheDocument();
    expect(onPagado).toHaveBeenCalledTimes(1);
  });

  it("un día distinto: el lunes medio día, y se puede volver a todos iguales", async () => {
    await abrir(persona("Rosa", "DIA", 100));
    for (const d of ["Lun 21", "Mié 23", "Vie 25", "Sáb 26", "Dom 27"]) await tocar(d);
    escribir("Horas extra", "5");
    expect(total()).toHaveTextContent("Bs 575,00");
    await tocar(/Algún día fue distinto/);
    // Hasta cambiar uno, es la misma cuenta.
    expect(total()).toHaveTextContent("Bs 575,00");
    await tocar("Cambiar el Lun 21");
    await tocar("Medio día");
    expect(screen.getByTestId("monto-2026-12-21")).toHaveTextContent("Bs 50,00");
    expect(screen.getByText("4 días × Bs 100,00 = Bs 400,00")).toBeInTheDocument();
    expect(screen.getByText("1 medio día × Bs 50,00 = Bs 50,00")).toBeInTheDocument();
    expect(total()).toHaveTextContent("Bs 525,00");
    // Otro monto, a mano; y por horas, a lo que vale su hora extra.
    escribir("Bs por ese día", "60");
    expect(total()).toHaveTextContent("Bs 535,00");
    await tocar("Por hora");
    escribir("Horas del Lun 21", "3");
    expect(total()).toHaveTextContent("Bs 520,00");
    await tocar("Medio día");
    await tocar("Efectivo");
    await tocar("Todos iguales");
    expect(total()).toHaveTextContent("Bs 575,00");
    await tocar(/Algún día fue distinto/);
    await tocar("Cambiar el Lun 21");
    await tocar("Medio día");
    await tocar("Pagar a Rosa");
    const entero = (dia: string) => ({ dia, tipo: "DIA", horas: null, tarifaBs: 100 });
    expect(pagar).toHaveBeenCalledExactlyOnceWith({
      personalId: 1,
      cada: "SEMANA",
      desde: "2026-12-21",
      forma: "DIA",
      tarifaBs: 100,
      porDia: [
        { dia: "2026-12-21", tipo: "MEDIO", horas: null, tarifaBs: 50 },
        ...["2026-12-23", "2026-12-25", "2026-12-26", "2026-12-27"].map(entero),
      ],
      horasExtra: 5,
      valorHoraExtraBs: 15,
      monto: 525,
      metodoPago: "EFECTIVO",
      sucursalId: null,
    });
  });

  it("según el día: «Todos» marca los que trabaja, y sólo se escriben las horas", async () => {
    const porDia: PatronDeDia[] = [
      ...[0, 1, 2].map((dia) => ({ dia, forma: "HORA" as const, montoBs: 15 })),
      ...[4, 5, 6].map((dia) => ({ dia, forma: "DIA" as const, montoBs: 100 })),
    ];
    await abrir({ ...persona("Rosa", "SEGUN_DIA", null), porDia });
    expect(screen.getByText(/lun a mié Bs 15,00 la hora; vie a dom Bs 100,00 el día\. Cobra cada semana\./)).toBeInTheDocument();
    expect(screen.queryByLabelText("Sueldo por día")).not.toBeInTheDocument();
    await tocar("Todos");
    expect(screen.getByRole("button", { name: "Jue 24" })).toHaveAttribute("aria-pressed", "false");
    expect(total()).toHaveTextContent("Bs 300,00");
    await tocar("QR");
    await tocar("Pagar a Rosa");
    expect(screen.getByText("Poné cuántas horas trabajó el lun 21.")).toBeInTheDocument();
    for (const d of ["Lun 21", "Mar 22", "Mié 23"]) escribir(`Horas del ${d}`, "4");
    expect(screen.getByText("12 h × Bs 15,00 = Bs 180,00")).toBeInTheDocument();
    expect(total()).toHaveTextContent("Bs 480,00");
    await tocar("Pagar a Rosa");
    const enviado = pagar.mock.calls[0][0];
    expect(enviado).toMatchObject({ forma: "SEGUN_DIA", tarifaBs: 0, monto: 480 });
    expect(enviado.dias).toBeUndefined();
    expect(enviado.porDia).toHaveLength(6);
    expect(enviado.porDia[0]).toEqual({ dia: "2026-12-21", tipo: "HORA", horas: 4, tarifaBs: 15 });
  });

  it("según el día y cobra cada día: el día ya está puesto, y sólo horas extra también vale", async () => {
    const lunes = { ...SEMANA, cada: "DIA" as CadaCuanto, hasta: "2026-12-21", titulo: "Lun 21 dic", dias: ["2026-12-21"] };
    await abrir({ ...persona("Rosa", "SEGUN_DIA", null, "DIA"), porDia: [{ dia: 0, forma: "HORA", montoBs: 15 }] }, { periodo: lunes });
    await tocar("Efectivo");
    await tocar("Pagar a Rosa");
    expect(screen.getByText("Poné cuántas horas trabajó el lun 21.")).toBeInTheDocument();
    escribir("Horas extra", "2");
    expect(total()).toHaveTextContent("Bs 30,00");
    await tocar("Pagar a Rosa");
    expect(pagar.mock.calls[0][0]).toMatchObject({ porDia: [], horasExtra: 2, monto: 30 });
  });

  it("por hora: pide las horas, con las extra aparte y a otro precio sólo en este pago", async () => {
    await abrir(persona("Beto", "HORA", 12.5));
    expect(screen.queryByText("¿Qué días trabajó?")).not.toBeInTheDocument();
    escribir("Horas trabajadas", "32");
    expect(total()).toHaveTextContent("Bs 400,00");
    escribir("Horas extra", "2,3");
    await tocar("Efectivo");
    await tocar("Pagar a Beto");
    expect(screen.getByText(/de media en media/)).toBeInTheDocument();
    escribir("Horas extra", "2,5");
    escribir("Bs por hora extra", "20");
    expect(total()).toHaveTextContent("Bs 450,00");
    await tocar("Pagar a Beto");
    expect(pagar).toHaveBeenCalledWith(
      expect.objectContaining({ forma: "HORA", tarifaBs: 12.5, horas: 32, horasExtra: 2.5, valorHoraExtraBs: 20, monto: 450 }),
    );
    expect(pagar.mock.calls[0][0]).not.toHaveProperty("dias");
  });

  it("por mes: nada que contar; el total se puede corregir y volver a la cuenta", async () => {
    await abrir(persona("Ana", "MES", 2500, "MES", null), { periodo: MES });
    expect(screen.getByLabelText("Sueldo del mes")).toHaveValue("2.500,00");
    expect(total()).toHaveTextContent("Bs 2.500,00");
    await tocar("Corregir el total a mano");
    expect(screen.getByLabelText("Total a mano")).toHaveValue("2.500,00");
    await tocar("Volver a la cuenta (Bs 2.500,00)");
    expect(total()).toHaveTextContent("Bs 2.500,00");
    await tocar("Corregir el total a mano");
    escribir("Total a mano", "2400");
    await tocar("Todavía no le pagué");
    await tocar("Anotar lo que le debo");
    expect(pagar).toHaveBeenCalledWith(
      expect.objectContaining({ cada: "MES", desde: "2026-12-01", tarifaBs: 2500, monto: 2400, corregido: true, metodoPago: null }),
    );
    expect(screen.getByText(/a Ana le debés Bs 2.400,00/)).toBeInTheDocument();
  });

  it("por día y cada mes: el almanaque, con los días ya pagados en gris", async () => {
    await abrir(persona("Rosa", "DIA", 80, "MES"), {
      periodo: MES,
      pagos: [{ texto: "semana 21 al 27 dic", dias: SEMANA.dias, monto: 525, pendiente: true }],
    });
    expect(screen.getByText("semana 21 al 27 dic: Bs 525,00 (todavía sin pagar)")).toBeInTheDocument();
    // El 1 de diciembre de 2026 es martes.
    expect(screen.getByRole("button", { name: "Mar 1" })).toHaveStyle({ gridColumnStart: "2" });
    await tocar("Los que faltan");
    expect(screen.getByRole("button", { name: "Lun 21, ya pagado" })).toHaveAttribute("aria-pressed", "false");
    expect(total()).toHaveTextContent("Bs 1.600,00");
    // Los que todavía no llegaron no entran solos: se tocan a propósito.
    expect(screen.getByRole("button", { name: "Lun 28" })).toHaveAttribute("aria-pressed", "false");
    await tocar("Lun 28");
    expect(total()).toHaveTextContent("Bs 1.680,00");
  });

  it("antes de que termine el mes, de un toque se marcan los días hasta hoy", async () => {
    await abrir(persona("Rosa", "DIA", 60, "MES"), { periodo: MES });
    await tocar("Hasta hoy");
    expect(total()).toHaveTextContent("Bs 1.620,00");
    expect(screen.getByRole("button", { name: "Ninguno" })).toBeInTheDocument();
  });

  it("avisa lo que ya le pagó; repetir un día se dice y viaja como a propósito", async () => {
    await abrir(persona("Rosa", "DIA", null, "SEMANA", null), {
      pagos: [{ texto: "22 dic, de la caja", dias: ["2026-12-22"], monto: 80, pendiente: false }],
      sueltos: [{ id: 7, concepto: "Sueldo Rosa", dia: "2026-12-27", monto: 480 }],
    });
    expect(screen.getByText("22 dic, de la caja: Bs 80,00")).toBeInTheDocument();
    expect(screen.getByText(/ya hay «Sueldo Rosa» de Bs 480,00/)).toBeInTheDocument();
    await tocar("Los que faltan");
    expect(screen.queryByText(/se le va a pagar otra vez/)).not.toBeInTheDocument();
    await tocar("Efectivo");
    await tocar("Pagar a Rosa");
    expect(screen.getByText("Poné cuánto se le paga por día.")).toBeInTheDocument();
    escribir(/^Sueldo por día/, "80");
    await tocar("Mar 22, ya pagado");
    expect(screen.getByText(/se le va a pagar otra vez/)).toBeInTheDocument();
    await tocar("Pagar a Rosa");
    expect(pagar).toHaveBeenCalledWith(expect.objectContaining({ monto: 560, confirmarRepetido: true }));
  });

  it("quien gana por hora con un día ya pagado: hay que decir que es un pago aparte", async () => {
    await abrir(persona("Beto", "HORA", 10), {
      pagos: [{ texto: "22 dic, de la caja", dias: ["2026-12-22"], monto: 80, pendiente: false }],
    });
    escribir("Horas trabajadas", "8");
    await tocar("Efectivo");
    await tocar("Pagar a Beto");
    expect(screen.getByText(/En esas fechas ya hay un pago anotado/)).toBeInTheDocument();
    expect(pagar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: /pago aparte/ }));
    await tocar("Pagar a Beto");
    expect(pagar).toHaveBeenCalledWith(expect.objectContaining({ monto: 80, confirmarRepetido: true }));
  });

  it("sólo las horas extra: no pisa nada y no pide días", async () => {
    await abrir(persona("Rosa", "DIA", 75), {
      pagos: [{ texto: "semana 21 al 27 dic", dias: SEMANA.dias, monto: 450, pendiente: false }],
    });
    escribir("Horas extra", "5");
    await tocar("Efectivo");
    await tocar("Pagar a Rosa");
    expect(pagar).toHaveBeenCalledWith(expect.objectContaining({ dias: [], horasExtra: 5, monto: 75 }));
    expect(pagar.mock.calls[0][0]).not.toHaveProperty("confirmarRepetido");
  });

  it("se puede ir al período anterior; a uno que no empezó, no", async () => {
    await abrir(persona("Rosa", "DIA", 75));
    expect(screen.getByRole("button", { name: "Siguiente" })).toBeDisabled();
    pagos.mockResolvedValue({
      personalId: 1,
      periodo: { ...SEMANA, desde: "2026-12-14", titulo: "Semana del 14 al 20 dic", siguiente: "2026-12-21" },
      pagos: [],
      sueltos: [],
    });
    await tocar("Anterior");
    expect(await screen.findByText("Semana del 14 al 20 dic")).toBeInTheDocument();
    expect(pagos).toHaveBeenLastCalledWith(1, "2026-12-14");
  });

  it("si el servidor dice que no, se ve por qué y no se pierde lo cargado", async () => {
    pagar.mockRejectedValue(new Error("Rosa ya tiene un pago anotado en esas fechas"));
    await abrir(persona("Rosa", "DIA", 75));
    await tocar("Lun 21");
    await tocar("Efectivo");
    await tocar("Pagar a Rosa");
    expect(screen.getByText("Rosa ya tiene un pago anotado en esas fechas")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lun 21" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("el botón es sólo del billar", () => {
  it("en el billar abre; en otro rubro, o sin el permiso, no dibuja nada", async () => {
    const { container, rerender } = render(<BotonPagarPersonal onPagado={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Pagar al personal" })).toBeInTheDocument();
    auth.rubro = "RESTAURANTE";
    rerender(<BotonPagarPersonal onPagado={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
    auth.rubro = "BILLAR";
    auth.puede = (s) => s !== "mesas_billar";
    rerender(<BotonPagarPersonal onPagado={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
