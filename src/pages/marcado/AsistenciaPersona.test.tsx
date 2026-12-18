import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { AsistenciaDePersona, DiaDeAsistencia } from "../../lib/marcado/apiMarcado";

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({ usuario: { id: 1, permisos: ["marcado.ver"] }, puede: () => true }),
}));

import { DetalleAsistencia } from "./AsistenciaPersona";

/**
 * La asistencia de una persona (17-dic-2026): de acá sale el descuento por
 * atrasos y faltas, así que lo que se muestra tiene que ser lo que calculó el
 * backend, sin redondeos ni días corridos.
 */

const dia = (d: Partial<DiaDeAsistencia>): DiaDeAsistencia => ({
  fecha: "2026-12-14",
  dia: 1,
  horario: [{ desde: "09:00", hasta: "13:00" }],
  tramos: [],
  marcas: [],
  minutos: 0,
  atrasoMin: 0,
  salidaAntesMin: 0,
  falta: false,
  ...d,
});

const datos = (p: Partial<AsistenciaDePersona> = {}): AsistenciaDePersona => ({
  persona: { id: 7, nombre: "Pedro Flores", cargo: null },
  desde: "2026-12-14",
  hasta: "2026-12-16",
  toleranciaMin: 10,
  conHorario: true,
  dias: [
    dia({
      fecha: "2026-12-14",
      dia: 1,
      tramos: [{ entrada: "09:20", salida: "12:30" }],
      marcas: [
        { id: 1, tipo: "ENTRADA", hora: "09:20", metodo: "QR", sucursal: "Centro", banderas: ["LEJOS"], revisada: false, distanciaM: 850 },
        { id: 2, tipo: "SALIDA", hora: "12:30", metodo: "QR", sucursal: "Centro", banderas: ["SIN_UBICACION", "OTRO_CELULAR"], revisada: true, distanciaM: null },
      ],
      minutos: 190,
      atrasoMin: 20,
      salidaAntesMin: 30,
    }),
    dia({ fecha: "2026-12-15", dia: 2, falta: true }),
    dia({
      fecha: "2026-12-16",
      dia: 3,
      tramos: [{ entrada: "08:58", salida: "13:01" }],
      minutos: 243,
    }),
  ],
  totales: { minutos: 433, atrasoMin: 20, atrasos: 1, salidaAntesMin: 30, faltas: 1, paraRevisar: 1 },
  ...p,
});

const pintar = (d: AsistenciaDePersona, configura = false) =>
  render(
    <MemoryRouter>
      <DetalleAsistencia datos={d} configura={configura} />
    </MemoryRouter>,
  );

const fila = (fecha: string) => document.querySelector(`tr[data-fecha="${fecha}"]`) as HTMLElement;

describe("Asistencia por persona", () => {
  it("los totales del período", () => {
    pintar(datos());
    const total = (etiqueta: string) => screen.getByText(etiqueta).nextElementSibling?.textContent;
    expect(total("Horas trabajadas")).toBe("7 h 13 min");
    expect(total("Atrasos")).toBe("1 · 20 min");
    expect(total("Salidas antes de hora")).toBe("30 min");
    expect(total("Faltas")).toBe("1");
    expect(total("Para revisar")).toBe("1");
  });

  it("el atraso en rojo, la salida antes y la falta, día por día", () => {
    pintar(datos());
    const lunes = fila("2026-12-14");
    expect(within(lunes).getByText("lun 14/12")).toBeTruthy();
    expect(within(lunes).getByText("09:00–13:00")).toBeTruthy();
    expect(within(lunes).getByText("09:20–12:30")).toBeTruthy();
    const atraso = within(lunes).getByText("20 min");
    expect(atraso.className).toMatch(/text-danger-text/);
    expect(within(lunes).getByText("30 min")).toBeTruthy();
    expect(within(lunes).queryByText("Falta")).toBeNull();

    const martes = fila("2026-12-15");
    expect(within(martes).getByText("Falta")).toBeTruthy();

    // A horario: sin atraso, sin rojo.
    const miercoles = fila("2026-12-16");
    expect(miercoles.querySelector(".text-danger-text")).toBeNull();
    expect(within(miercoles).queryByText("Falta")).toBeNull();
  });

  it("las señales de cada marca: lejos con la distancia, sin ubicación y las de siempre", () => {
    pintar(datos());
    const lunes = fila("2026-12-14");
    expect(within(lunes).getByText(/Entrada 09:20: Lejos del local · a 850 m/)).toBeTruthy();
    const salida = within(lunes).getByText(/Salida 12:30:/);
    expect(salida.textContent).toContain("Sin ubicación");
    expect(salida.textContent).toContain("Marcó desde un celular distinto al de siempre");
    expect(salida.textContent).toContain("(revisada)");
  });

  it("los días van del más nuevo al más viejo", () => {
    pintar(datos());
    const fechas = Array.from(document.querySelectorAll("tr[data-fecha]")).map((f) => f.getAttribute("data-fecha"));
    expect(fechas).toEqual(["2026-12-16", "2026-12-15", "2026-12-14"]);
  });

  it("sin horario lo dice, y al dueño le da el enlace para cargarlo", () => {
    const { unmount } = pintar(datos({ conHorario: false }), true);
    expect(screen.getByRole("status").textContent).toContain("Sin horario cargado: no se calculan atrasos ni faltas");
    expect(screen.getByRole("link", { name: "Cargar su horario" }).getAttribute("href")).toBe("/configuracion/marcado?horario=7");
    unmount();
    pintar(datos({ conHorario: false }), false);
    expect(screen.queryByRole("link", { name: "Cargar su horario" })).toBeNull();
  });
});
