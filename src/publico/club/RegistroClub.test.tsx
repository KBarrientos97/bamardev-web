import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorClub, type ClubPublicoApi } from "./apiRegistroClub";

const verClub = vi.fn();
const anotarme = vi.fn();
vi.mock("./apiRegistroClub", async (orig) => {
  const real = await orig<typeof import("./apiRegistroClub")>();
  return {
    ...real,
    verClub: (...a: unknown[]) => verClub(...a),
    anotarme: (...a: unknown[]) => anotarme(...a),
  };
});

import RegistroClub from "./RegistroClub";

const LLAVE = "abcdefghijklmnopqrstuvwxyz012345";

const club = (extra: Partial<ClubPublicoApi> = {}): ClubPublicoApi => ({
  negocio: "Billar El Taco",
  moneda: "BOB",
  activo: true,
  metaHoras: 10,
  premioBs: 20,
  diasCanje: [1, 2, 3],
  venceDias: null,
  ...extra,
});

function abrir(llave = LLAVE) {
  return render(
    <MemoryRouter initialEntries={[`/club/${llave}`]}>
      <Routes>
        <Route path="/club/:llave" element={<RegistroClub />} />
      </Routes>
    </MemoryRouter>,
  );
}

const escribir = (etiqueta: string, valor: string) =>
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });

describe("«Sumate al club»: la página del cliente", () => {
  beforeEach(() => {
    verClub.mockReset();
    anotarme.mockReset();
  });

  it("muestra el billar y las reglas, y anota al cliente", async () => {
    verClub.mockResolvedValue(club());
    anotarme.mockResolvedValue({ ok: true, nombre: "Kevin Barrientos" });
    abrir();
    expect(await screen.findByText("Sumate al club de jugadores")).toBeTruthy();
    expect(screen.getByText("Billar El Taco")).toBeTruthy();
    expect(screen.getByText("Por cada 10 h de mesa ganás Bs 20,00 de descuento en el tiempo de mesa.")).toBeTruthy();
    expect(screen.getByText("Se usa los lunes, martes y miércoles.")).toBeTruthy();

    const boton = screen.getByRole("button", { name: "Sumarme al club" }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    escribir("Nombre y apellido", "Kevin Barrientos");
    escribir("Tu celular", "70012345");
    expect(boton.disabled).toBe(false);
    fireEvent.click(boton);

    expect(await screen.findByText("¡Listo, Kevin!")).toBeTruthy();
    expect(screen.getByText("Ya estás en el club de jugadores de Billar El Taco.")).toBeTruthy();
    expect(anotarme).toHaveBeenCalledWith(LLAVE, { nombre: "Kevin Barrientos", celular: "70012345" });
  });

  it("un «no» del servidor se muestra y lo escrito queda para corregir", async () => {
    verClub.mockResolvedValue(club());
    anotarme.mockRejectedValue(
      new ErrorClub("Ese celular ya está en el club: cuando juegues, decíselo a la cajera", 409, "CELULAR_REPETIDO"),
    );
    abrir();
    await screen.findByText("Sumate al club de jugadores");
    escribir("Nombre y apellido", "Kevin Barrientos");
    escribir("Tu celular", "70012345");
    fireEvent.click(screen.getByRole("button", { name: "Sumarme al club" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Ese celular ya está en el club: cuando juegues, decíselo a la cajera",
    );
    expect((screen.getByLabelText("Nombre y apellido") as HTMLInputElement).value).toBe("Kevin Barrientos");
    expect((screen.getByLabelText("Tu celular") as HTMLInputElement).value).toBe("70012345");
  });

  it("con el club apagado no muestra el formulario", async () => {
    verClub.mockResolvedValue(club({ activo: false }));
    abrir();
    expect(await screen.findByText("El club todavía no está abierto")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sumarme al club" })).toBeNull();
  });

  it("una llave vieja o inventada dice que el enlace ya no anda", async () => {
    verClub.mockRejectedValue(new ErrorClub("Este enlace ya no anda", 404));
    abrir();
    expect(await screen.findByText("Este enlace ya no anda")).toBeTruthy();
  });

  it("una llave sin forma ni pregunta al servidor", () => {
    abrir("corta");
    expect(screen.getByText("Este enlace ya no anda")).toBeTruthy();
    expect(verClub).not.toHaveBeenCalled();
  });

  it("sin conexión deja reintentar", async () => {
    verClub.mockRejectedValueOnce(new ErrorClub("No se pudo conectar.", 0)).mockResolvedValueOnce(club());
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Sumate al club de jugadores")).toBeTruthy();
  });
});
