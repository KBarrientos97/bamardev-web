import { describe, expect, it } from "vitest";
import {
  descripcionDeEspera,
  enlaceWhatsapp,
  fotoDeEstados,
  mesasLiberadas,
  mesasParaSentar,
  siguienteParaTipo,
  textoFranjaEspera,
  tiempoDeEspera,
  type Espera,
} from "./ListaEspera.datos";

const fila = (id: number, tipoCodigo: string | null = null, nombre = `P${id}`): Espera => ({
  id,
  nombre,
  telefono: null,
  personas: null,
  tipoCodigo,
  nota: null,
  creadoEn: "2026-12-12T20:00:00.000Z",
});

describe("tiempoDeEspera", () => {
  const t0 = Date.UTC(2026, 11, 12, 20, 0, 0);
  it("dice «hace N min»", () => {
    expect(tiempoDeEspera(t0, t0 + 12 * 60_000)).toBe("hace 12 min");
  });
  it("menos de un minuto es «recién», no «hace 0 min»", () => {
    expect(tiempoDeEspera(t0, t0 + 30_000)).toBe("recién");
    // Un reloj del equipo atrasado no da tiempos negativos.
    expect(tiempoDeEspera(t0, t0 - 5_000)).toBe("recién");
  });
  it("pasada la hora usa horas y minutos", () => {
    expect(tiempoDeEspera(t0, t0 + 65 * 60_000)).toBe("hace 1 h 5 min");
    expect(tiempoDeEspera(t0, t0 + 120 * 60_000)).toBe("hace 2 h");
  });
});

describe("enlaceWhatsapp", () => {
  it("con 8 dígitos le antepone 591", () => {
    const e = enlaceWhatsapp("7001 1223", "Juan");
    expect(e).toContain("https://wa.me/59170011223?text=");
    expect(decodeURIComponent(e!.split("text=")[1])).toBe("Hola Juan, tu mesa ya está lista. ¡Te esperamos!");
  });
  it("si ya trae el código de país no lo duplica", () => {
    expect(enlaceWhatsapp("+591 70011223", "Ana")).toContain("wa.me/59170011223?");
  });
  it("sin teléfono usable no hay enlace", () => {
    expect(enlaceWhatsapp(null, "Juan")).toBeNull();
    expect(enlaceWhatsapp("123", "Juan")).toBeNull();
  });
});

describe("la franja de la TV", () => {
  it("junta los primeros nombres", () => {
    expect(textoFranjaEspera(["Juan Quispe", "María José", "Pedro"])).toBe("Juan · María · Pedro");
  });
  it("vacía si no hay nadie", () => {
    expect(textoFranjaEspera([])).toBe("");
  });
  it("con más de los que entran dice cuántos faltan", () => {
    const nombres = Array.from({ length: 11 }, (_, i) => `P${i}`);
    expect(textoFranjaEspera(nombres)).toBe("P0 · P1 · P2 · P3 · P4 · P5 · P6 · P7 · +3");
  });
});

describe("a quién le toca la mesa que se liberó", () => {
  it("el primero que sirve para ese tipo", () => {
    const lista = [fila(1, "cacho"), fila(2, "pool"), fila(3, null)];
    expect(siguienteParaTipo(lista, "pool")?.id).toBe(2);
    expect(siguienteParaTipo(lista, "carambola")?.id).toBe(3);
  });
  it("si nadie sirve, ninguno", () => {
    expect(siguienteParaTipo([fila(1, "cacho")], "pool")).toBeNull();
  });
  it("describe con las personas", () => {
    expect(descripcionDeEspera({ nombre: "Juan", personas: 3 })).toBe("Juan (3 personas)");
    expect(descripcionDeEspera({ nombre: "Juan", personas: 1 })).toBe("Juan (1 persona)");
    expect(descripcionDeEspera({ nombre: "Juan", personas: null })).toBe("Juan");
  });
});

describe("mesas liberadas entre dos tableros", () => {
  const antes = fotoDeEstados([
    { id: 1, estado: "abierta" },
    { id: 2, estado: "libre" },
    { id: 3, estado: "fuera" },
  ]);
  it("sólo las que pasaron a libre", () => {
    const ahora = [
      { id: 1, estado: "libre" },
      { id: 2, estado: "libre" },
      { id: 3, estado: "fuera" },
    ];
    expect(mesasLiberadas(antes, ahora)).toEqual([1]);
  });
  it("sin foto anterior no avisa nada: el primer tablero no «libera» mesas", () => {
    expect(mesasLiberadas(null, [{ id: 1, estado: "libre" }])).toEqual([]);
  });
  it("una mesa nueva que nace libre no es una liberación", () => {
    expect(mesasLiberadas(antes, [{ id: 9, estado: "libre" }])).toEqual([]);
  });
});

describe("mesas para sentar", () => {
  const mesas = [
    { id: 1, estado: "libre", tipo: "pool" },
    { id: 2, estado: "abierta", tipo: "pool" },
    { id: 3, estado: "libre", tipo: "cacho" },
  ];
  it("sin preferencia, todas las libres", () => {
    expect(mesasParaSentar(mesas, null).mesas.map((m) => m.id)).toEqual([1, 3]);
  });
  it("con preferencia, las de ese tipo", () => {
    expect(mesasParaSentar(mesas, "cacho")).toMatchObject({ preferida: true });
    expect(mesasParaSentar(mesas, "cacho").mesas.map((m) => m.id)).toEqual([3]);
  });
  it("si no hay libre de ese tipo, ofrece las demás y lo dice", () => {
    const r = mesasParaSentar(mesas, "carambola");
    expect(r.preferida).toBe(false);
    expect(r.mesas.map((m) => m.id)).toEqual([1, 3]);
  });
});
