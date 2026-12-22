import { describe, expect, it } from "vitest";
import { faltaParaMandar, llaveConForma, primerNombre, reglasDelClub } from "./RegistroClub.datos";

const club = { metaHoras: 10, premioBs: 20, diasCanje: [1, 2, 3], venceDias: null };

describe("«Sumate al club»: las reglas en palabras del cliente", () => {
  it("meta, premio y días", () => {
    expect(reglasDelClub(club)).toEqual([
      "Por cada 10 h de mesa ganás Bs 20,00 de descuento en el tiempo de mesa.",
      "Se usa los lunes, martes y miércoles.",
    ]);
  });

  it("media hora en la meta y los fines de semana en plural", () => {
    expect(reglasDelClub({ ...club, metaHoras: 5.5, diasCanje: [7, 6] })).toEqual([
      "Por cada 5 h 30 min de mesa ganás Bs 20,00 de descuento en el tiempo de mesa.",
      "Se usa los sábados y domingos.",
    ]);
  });

  it("todos los días no se nombran; si vence, se dice cuánto dura", () => {
    expect(reglasDelClub({ ...club, diasCanje: [1, 2, 3, 4, 5, 6, 7], venceDias: 30 })).toEqual([
      "Por cada 10 h de mesa ganás Bs 20,00 de descuento en el tiempo de mesa.",
      "Se usa cualquier día.",
      "Cada recompensa dura 30 días.",
    ]);
    expect(reglasDelClub({ ...club, venceDias: 1 })[2]).toBe("Cada recompensa dura 1 día.");
  });
});

describe("«Sumate al club»: qué se puede mandar", () => {
  it("pide nombre y un celular con sus números", () => {
    expect(faltaParaMandar("", "70012345")).toBe("Poné tu nombre y apellido");
    expect(faltaParaMandar(" K ", "70012345")).toBe("Poné tu nombre y apellido");
    expect(faltaParaMandar("Kevin", "700")).toBe("Poné tu celular completo");
    expect(faltaParaMandar("Kevin Barrientos", "+591 700-12345")).toBeNull();
  });

  it("la llave tiene la forma de la del backend", () => {
    expect(llaveConForma("a".repeat(32))).toBe(true);
    expect(llaveConForma("corta")).toBe(false);
    expect(llaveConForma("con espacio y mas de veinte letras")).toBe(false);
  });

  it("saluda por el primer nombre", () => {
    expect(primerNombre("  Kevin   Barrientos ")).toBe("Kevin");
    expect(primerNombre("")).toBe("");
  });
});
