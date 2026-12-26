import { describe, expect, it } from "vitest";
import { ApiError } from "../api";
import { puedeVer, rutaInicial } from "../permisos";
import { ctxDe } from "../../test/sesiones";
import { construirMenu, aplanar } from "../menu";
import {
  cuerpoMascota,
  entraEn,
  faltaEnMascota,
  FORM_MASCOTA_VACIO,
  queHacerCon,
  reordenar,
  sugerirJaula,
  textoDuracion,
  textoEspecie,
  textoEstado,
  textoHace,
  textoTamanoJaula,
  textoTamanoMascota,
} from "./jaulas";

/** Las jaulas de espera (26-dic-2026): lo que decide la web sin pantallas. */

describe("los textos", () => {
  it("la jaula es «Chica» y la mascota «Chico»", () => {
    expect(textoTamanoJaula("CHICO")).toBe("Chica");
    expect(textoTamanoJaula("MEDIANO")).toBe("Mediana");
    expect(textoTamanoJaula("GRANDE")).toBe("Grande");
    expect(textoTamanoMascota("CHICO")).toBe("Chico");
    expect(textoTamanoMascota("MEDIANO")).toBe("Mediano");
  });
  it("los estados, como se dicen en el local", () => {
    expect(textoEstado("EN_ESPERA")).toBe("Esperando");
    expect(textoEstado("EN_SERVICIO")).toBe("En baño");
    expect(textoEstado("LISTO")).toBe("Lista para retirar");
    expect(textoEstado("RETIRADO")).toBe("Retirada");
  });
  it("perros y gatos", () => {
    expect(textoEspecie("PERRO")).toBe("Perro");
    expect(textoEspecie("GATO")).toBe("Gato");
  });
  it("cuánto lleva y cuánto estuvo", () => {
    expect(textoHace(0)).toBe("recién");
    expect(textoHace(16)).toBe("hace 16 min");
    expect(textoHace(60)).toBe("hace 1 h");
    expect(textoHace(75)).toBe("hace 1 h 15 min");
    expect(textoDuracion(45)).toBe("45 min");
    expect(textoDuracion(125)).toBe("2 h 5 min");
  });
});

describe("qué jaula sugerir", () => {
  const jaulas = [
    { id: 1, nombre: "Grande 1", tamano: "GRANDE", orden: 0, ocupada: false },
    { id: 2, nombre: "Mediana 1", tamano: "MEDIANO", orden: 1, ocupada: false },
    { id: 3, nombre: "Chica 1", tamano: "CHICO", orden: 2, ocupada: true },
    { id: 4, nombre: "Chica 2", tamano: "CHICO", orden: 3, ocupada: false },
    { id: 5, nombre: "Chica 3", tamano: "CHICO", orden: 1, ocupada: false },
  ];
  it("la mascota entra en una de su tamaño o más grande", () => {
    expect(entraEn("CHICO", "GRANDE")).toBe(true);
    expect(entraEn("MEDIANO", "MEDIANO")).toBe(true);
    expect(entraEn("GRANDE", "MEDIANO")).toBe(false);
  });
  it("la libre más chica donde entra, y entre iguales la primera del orden", () => {
    // La 3 está ocupada; entre la 4 y la 5 gana la de menor orden.
    expect(sugerirJaula(jaulas, "CHICO")?.id).toBe(5);
    expect(sugerirJaula(jaulas, "MEDIANO")?.id).toBe(2);
    expect(sugerirJaula(jaulas, "GRANDE")?.id).toBe(1);
  });
  it("sin una libre donde entre, ninguna", () => {
    const llenas = jaulas.map((j) => (j.tamano === "GRANDE" ? { ...j, ocupada: true } : j));
    expect(sugerirJaula(llenas, "GRANDE")).toBeNull();
  });
});

describe("los errores al meter, mover o retirar", () => {
  const err = (codigo: string) => new ApiError(`mensaje de ${codigo}`, 409, { codigo });
  it("la jaula chica ofrece «Meter igual» con el mensaje del servidor", () => {
    expect(queHacerCon(err("JAULA_CHICA"))).toEqual({ tipo: "CHICA", mensaje: "mensaje de JAULA_CHICA" });
  });
  it("la ya retirada no es un error: se refresca en silencio", () => {
    expect(queHacerCon(err("YA_RETIRADA"))).toEqual({ tipo: "RETIRADA" });
  });
  it("los demás muestran el mensaje tal cual", () => {
    expect(queHacerCon(err("JAULA_OCUPADA"))).toEqual({ tipo: "ERROR", mensaje: "mensaje de JAULA_OCUPADA" });
    expect(queHacerCon(new Error(""), "No se pudo")).toEqual({ tipo: "ERROR", mensaje: "No se pudo" });
  });
});

describe("el orden de las jaulas", () => {
  it("subir una cambia sólo las que se mueven", () => {
    const j = [
      { id: 1, orden: 0 },
      { id: 2, orden: 1 },
      { id: 3, orden: 2 },
    ];
    expect(reordenar(j, 3, "arriba")).toEqual([
      { id: 3, orden: 1 },
      { id: 2, orden: 2 },
    ]);
    expect(reordenar(j, 1, "arriba")).toEqual([]);
    expect(reordenar(j, 3, "abajo")).toEqual([]);
  });
  it("con órdenes repetidos renumera, así el cambio se ve", () => {
    const j = [
      { id: 1, orden: 0 },
      { id: 2, orden: 0 },
      { id: 3, orden: 0 },
    ];
    // Queda 2, 1, 3: la 2 ya tenía el 0; la 1 y la 3 se renumeran.
    expect(reordenar(j, 1, "abajo")).toEqual([
      { id: 1, orden: 1 },
      { id: 3, orden: 2 },
    ]);
  });
});

describe("la mascota nueva", () => {
  it("pide nombre, especie y tamaño, sin elegirlos por defecto", () => {
    expect(faltaEnMascota(FORM_MASCOTA_VACIO)).toMatch(/nombre/);
    expect(faltaEnMascota({ ...FORM_MASCOTA_VACIO, nombre: "Rocky" })).toMatch(/perro o gato/);
    expect(faltaEnMascota({ ...FORM_MASCOTA_VACIO, nombre: "Rocky", especie: "PERRO" })).toMatch(/tamaño/);
    expect(faltaEnMascota({ ...FORM_MASCOTA_VACIO, nombre: "Rocky", especie: "PERRO", tamano: "GRANDE" })).toBeNull();
  });
  it("raza y notas vacías viajan como null", () => {
    expect(
      cuerpoMascota({ nombre: " Mishi ", especie: "GATO", tamano: "CHICO", raza: "  ", notas: "Araña" }),
    ).toEqual({ nombre: "Mishi", especie: "GATO", tamano: "CHICO", raza: null, notas: "Araña" });
  });
});

describe("quién ve las jaulas", () => {
  const conJaulas = ["agenda", "clientes", "jaulas"];
  it("con la feature y el permiso; configurar, sólo el dueño y el encargado", () => {
    expect(puedeVer(ctxDe("ADMIN", "MASCOTAS", conJaulas), "jaulas")).toBe(true);
    expect(puedeVer(ctxDe("CAJERO", "MASCOTAS", conJaulas), "jaulas")).toBe(true);
    expect(puedeVer(ctxDe("PROFESIONAL", "MASCOTAS", conJaulas), "jaulas")).toBe(true);
    expect(puedeVer(ctxDe("SUPERVISOR", "MASCOTAS", conJaulas), "jaulas_config")).toBe(true);
    expect(puedeVer(ctxDe("CAJERO", "MASCOTAS", conJaulas), "jaulas_config")).toBe(false);
  });
  it("es estricta: sin la feature no aparece, aunque la lista venga vacía", () => {
    expect(puedeVer(ctxDe("ADMIN", "MASCOTAS", ["agenda"]), "jaulas")).toBe(false);
    expect(puedeVer(ctxDe("ADMIN", "MASCOTAS", []), "jaulas")).toBe(false);
  });
  it("fuera de belleza no existe, aunque alguien prenda la feature", () => {
    expect(puedeVer(ctxDe("ADMIN", "RESTAURANTE", conJaulas), "jaulas")).toBe(false);
    expect(puedeVer(ctxDe("ADMIN", "PELUQUERIA", conJaulas), "jaulas")).toBe(true);
  });
  it("en el menú va en Atención, debajo de la agenda, y la config con la del negocio", () => {
    const ctx = ctxDe("ADMIN", "MASCOTAS", conJaulas);
    const bloques = construirMenu((s) => puedeVer(ctx, s), "MASCOTAS");
    const atencion = bloques.find((b) => b.bloque === "agenda");
    const rutas = aplanar(atencion?.nodos ?? []).map((n) => n.item.a);
    expect(rutas).toContain("/jaulas");
    expect(rutas.indexOf("/jaulas")).toBeGreaterThan(rutas.indexOf("/agenda"));
    const todas = aplanar(bloques.flatMap((b) => b.nodos)).map((n) => n.item.a);
    expect(todas).toContain("/configuracion/jaulas");
    // Sin la feature, el menú de siempre.
    const sin = ctxDe("ADMIN", "MASCOTAS", ["agenda", "clientes"]);
    const rutasSin = aplanar(construirMenu((s) => puedeVer(sin, s), "MASCOTAS").flatMap((b) => b.nodos)).map((n) => n.item.a);
    expect(rutasSin).not.toContain("/jaulas");
    expect(rutasSin).not.toContain("/configuracion/jaulas");
  });
  it("un rol que sólo mira las jaulas entra ahí y no a «sin acceso»", () => {
    expect(rutaInicial({ rubro: "MASCOTAS", features: ["jaulas"], permisos: ["jaulas.ver"], permisosPropios: [] })).toBe("/jaulas");
  });
});
