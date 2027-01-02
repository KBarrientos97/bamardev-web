import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SOBRAS_SUGERIDAS } from "../../lib/sobras";

const fijarUsaSobras = vi.hoisted(() => vi.fn());
vi.mock("../../store/AuthContext", () => ({ useAuth: () => ({ fijarUsaSobras }) }));
vi.mock("../../lib/api", () => ({ api: { configSobras: vi.fn(), cambiarConfigSobras: vi.fn() } }));

import { api } from "../../lib/api";
import { TarjetaSobras } from "./TarjetaSobras";

const INTERRUPTOR = "Anotar la comida que sobró al cerrar la caja";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.cambiarConfigSobras).mockImplementation(async (c) => ({ activo: true, lista: [], ...c }));
});

describe("Configuración › Caja: comida que sobró", () => {
  it("prenderla por primera vez deja lista la de una pollería, con un toque", async () => {
    vi.mocked(api.configSobras).mockResolvedValue({ activo: false, lista: [] });
    render(<TarjetaSobras />);
    fireEvent.click(await screen.findByRole("switch", { name: INTERRUPTOR }));
    await waitFor(() =>
      expect(api.cambiarConfigSobras).toHaveBeenCalledWith({ activo: true, lista: [...SOBRAS_SUGERIDAS] }),
    );
    expect(await screen.findByText("Arroz (porción)")).toBeInTheDocument();
  });

  it("volver a prenderla respeta la lista que ya tenía", async () => {
    vi.mocked(api.configSobras).mockResolvedValue({ activo: false, lista: ["Yuca"] });
    render(<TarjetaSobras />);
    fireEvent.click(await screen.findByRole("switch", { name: INTERRUPTOR }));
    await waitFor(() => expect(api.cambiarConfigSobras).toHaveBeenCalledWith({ activo: true }));
  });

  it("agrega y quita; una repetida no entra y sin ninguna se apaga", async () => {
    vi.mocked(api.configSobras).mockResolvedValue({ activo: true, lista: ["Ala"] });
    render(<TarjetaSobras />);
    const campo = await screen.findByLabelText("Agregar a la lista");
    fireEvent.change(campo, { target: { value: "ala" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    expect(screen.getByText("«ala» ya está en la lista.")).toBeInTheDocument();
    expect(api.cambiarConfigSobras).not.toHaveBeenCalled();

    fireEvent.change(campo, { target: { value: "Yuca" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    await waitFor(() => expect(api.cambiarConfigSobras).toHaveBeenCalledWith({ lista: ["Ala", "Yuca"] }));
    fireEvent.click(await screen.findByRole("button", { name: "Quitar Yuca de la lista" }));
    await waitFor(() => expect(api.cambiarConfigSobras).toHaveBeenLastCalledWith({ lista: ["Ala"] }));
    await waitFor(() => expect(screen.queryByText("Yuca")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Quitar Ala de la lista" }));
    await waitFor(() => expect(api.cambiarConfigSobras).toHaveBeenLastCalledWith({ activo: false, lista: [] }));
    // La sesión se entera: con eso aparece y se va su reporte.
    await waitFor(() => expect(fijarUsaSobras).toHaveBeenLastCalledWith(false));
  });

  it("con un servidor que todavía no la conoce, no aparece", async () => {
    vi.mocked(api.configSobras).mockRejectedValue(new Error("404"));
    const { container } = render(<TarjetaSobras />);
    await waitFor(() => expect(api.configSobras).toHaveBeenCalled());
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
