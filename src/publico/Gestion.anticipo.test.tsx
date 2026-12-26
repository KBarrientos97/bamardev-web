import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ver = vi.fn();
vi.mock("./apiReserva", async (orig) => {
  const real = await orig<typeof import("./apiReserva")>();
  return { ...real, apiReserva: { ...real.apiReserva, ver: (...a: unknown[]) => ver(...a) } };
});
vi.mock("./useEscritorio", () => ({ useEscritorio: () => false }));
// El marco y la grilla de horarios no son lo que se prueba acá.
vi.mock("./SelectorHorario", () => ({ default: () => null }));

import Gestion from "./Gestion";
import { NegocioCtx } from "./util";
import type { CitaPublica } from "./apiReserva";

const TEXTO = "Ya pagaste el anticipo: para cancelar, comunicate con el negocio.";

function cita(extra: Partial<CitaPublica> = {}, puede: Partial<CitaPublica["puede"]> = {}): CitaPublica {
  return {
    codigo: "ABC123",
    estado: "RESERVADA",
    inicio: "2026-12-30T14:00:00.000Z",
    fin: "2026-12-30T15:00:00.000Z",
    primerNombre: "Ana",
    servicios: [{ id: 1, nombre: "Baño", duracionMin: 60 }],
    profesional: null,
    sucursal: { slug: "centro", nombre: "Centro", direccion: null, telefono: "70012345" },
    negocio: { nombre: "Espuma Pet", telefono: null },
    motivoRechazo: null,
    canceladaPorCliente: false,
    borradoSolicitado: false,
    ventanaCancelacionHoras: 0,
    limiteCambiosEn: "2026-12-30T14:00:00.000Z",
    anticipo: { monto: 50, pct: 20, estado: "APROBADO", pagarHasta: null },
    puede: { confirmar: false, cancelar: false, reprogramar: false, pedirBorrado: false, motivoNoCancelar: TEXTO, ...puede },
    ...extra,
  };
}

function montar() {
  return render(
    <MemoryRouter initialEntries={["/c/tok"]}>
      <NegocioCtx.Provider value={{ sub: "espuma", datos: null, cargando: false, error: "", noDisponible: false }}>
        <Routes>
          <Route path="/c/:token" element={<Gestion />} />
        </Routes>
      </NegocioCtx.Provider>
    </MemoryRouter>,
  );
}

describe("Gestion: el enlace del cliente con el anticipo pagado", () => {
  beforeEach(() => ver.mockReset());

  it("no muestra «Cancelar mi cita»: dice por qué y ofrece llamar al negocio", async () => {
    // Decisión de Kevin (18-dic): con el anticipo pagado el cliente no cancela
    // solo; antes cancelaba y la plata ya pagada quedaba colgada.
    ver.mockResolvedValue(cita());
    montar();
    expect(await screen.findByText(new RegExp(TEXTO))).toBeTruthy();
    expect(screen.queryByText("Cancelar mi cita")).toBeNull();
    expect(screen.getByText("Llamar: 70012345")).toBeTruthy();
  });

  it("sin anticipo pagado el botón sigue y no hay aviso", async () => {
    ver.mockResolvedValue(
      cita({ anticipo: null }, { cancelar: true, motivoNoCancelar: null }),
    );
    montar();
    expect(await screen.findByText("Cancelar mi cita")).toBeTruthy();
    expect(screen.queryByText(new RegExp(TEXTO))).toBeNull();
  });

  it("esperando el pago no ofrece «Hacer otra reserva»: invitaba a duplicarla", async () => {
    ver.mockResolvedValue(
      cita(
        { estado: "PENDIENTE_PAGO", anticipo: { monto: 50, pct: 20, estado: "ESPERANDO_PAGO", pagarHasta: null } },
        { subirComprobante: true, motivoNoCancelar: null },
      ),
    );
    montar();
    expect(await screen.findByText("Enviar comprobante")).toBeTruthy();
    expect(screen.queryByText("Hacer otra reserva")).toBeNull();
  });

  it("vencida por no pagar: dice un solo motivo, no «nadie la confirmó»", async () => {
    ver.mockResolvedValue(
      cita(
        { estado: "EXPIRADA", anticipo: { monto: 50, pct: 20, estado: "VENCIDO", pagarHasta: null } },
        { motivoNoCancelar: null },
      ),
    );
    montar();
    expect(await screen.findByText(/No llegó el comprobante a tiempo/)).toBeTruthy();
    expect(screen.queryByText(/Nadie la confirmó/)).toBeNull();
  });
});
