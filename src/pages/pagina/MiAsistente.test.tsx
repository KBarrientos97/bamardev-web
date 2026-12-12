import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiAsistente, type ResumenAsistente } from "../../lib/chat/apiAsistente";
import { apiWhatsapp, type EstadoWhatsapp } from "../../lib/chat/apiWhatsapp";
import MiAsistente from "./MiAsistente";

// La pestaña WhatsApp sólo aparece si el servidor tiene montado el canal
// (12-dic): en PROD todavía no existe y Pollos Tío Fabio, que tiene el extra
// `asistente_pagina`, veía una pestaña que decía «todavía no está disponible».

const uso = { conversaciones: 0, mensajes: 0, sinRespuesta: 0, conHoras: 0, mensajesDejados: 0 };
const resumen: ResumenAsistente = {
  preguntas: [],
  sinRespuesta: [],
  mensajes: [],
  noLeidos: 0,
  uso: { mes: uso, dias: [] },
};

const conCanal = { disponible: true, estado: "sin_vincular" } as unknown as EstadoWhatsapp;

function pantalla(url = "/mi-asistente") {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <MiAsistente />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(apiAsistente, "resumen").mockResolvedValue(resumen);
});

describe("Mi asistente › pestaña WhatsApp", () => {
  it("sin el canal en el servidor no se ofrece WhatsApp", async () => {
    vi.spyOn(apiWhatsapp, "ver").mockResolvedValue({ disponible: false, motivo: "sin_canal" });
    pantalla();

    expect(await screen.findByText("Mi asistente")).toBeTruthy();
    // Con la consulta ya resuelta, ni el botón ni el letrero de «no disponible».
    await vi.waitFor(() => expect(apiWhatsapp.ver).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "WhatsApp" })).toBeNull();
    expect(screen.queryByText(/todavía no está disponible/i)).toBeNull();
  });

  it("un enlace directo a ?canal=whatsapp cae a la página cuando no hay canal", async () => {
    vi.spyOn(apiWhatsapp, "ver").mockResolvedValue({ disponible: false, motivo: "sin_canal" });
    pantalla("/mi-asistente?canal=whatsapp");

    expect(await screen.findByText(/El chat automático de tu página/)).toBeTruthy();
    expect(screen.queryByText(/todavía no está disponible/i)).toBeNull();
  });

  it("si la consulta falla tampoco se ofrece (aparece sola cuando responda)", async () => {
    vi.spyOn(apiWhatsapp, "ver").mockRejectedValue(new Error("sin red"));
    pantalla();

    expect(await screen.findByText("Mi asistente")).toBeTruthy();
    await vi.waitFor(() => expect(apiWhatsapp.ver).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "WhatsApp" })).toBeNull();
  });

  it("con el canal montado, la pestaña WhatsApp está", async () => {
    vi.spyOn(apiWhatsapp, "ver").mockResolvedValue(conCanal);
    pantalla();

    expect(await screen.findByRole("button", { name: "WhatsApp" })).toBeTruthy();
  });

  it("«sin página» sí la deja ver: el aviso le dice al dueño qué le falta", async () => {
    vi.spyOn(apiWhatsapp, "ver").mockResolvedValue({ disponible: false, motivo: "sin_pagina" });
    pantalla();

    expect(await screen.findByRole("button", { name: "WhatsApp" })).toBeTruthy();
  });
});
