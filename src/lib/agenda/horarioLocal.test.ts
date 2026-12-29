import { describe, expect, it } from "vitest";
import { enHoras, listaDias, losDias, renglonesFalta, textoCompletado } from "./horarioLocal";

const de = (desde: string, hasta: string) => ({ desde, hasta });

describe("lo que falta, en palabras", () => {
  it("los días se leen como se dicen", () => {
    expect(listaDias([7])).toBe("domingo");
    expect(listaDias([7, 6])).toBe("sábado y domingo");
    expect(listaDias([1, 2, 3, 4, 5, 6])).toBe("lunes a sábado");
    expect(listaDias([1, 3, 5])).toBe("lunes, miércoles y viernes");
    expect(losDias(7)).toBe("los domingos");
    expect(losDias(1)).toBe("los lunes");
  });

  it("las horas, sin el cero de adelante", () => {
    expect(enHoras([de("09:00", "13:00"), de("15:00", "19:00")])).toBe("de 9:00 a 13:00 y de 15:00 a 19:00");
  });

  it("primero el día sin nadie; las puntas iguales, en un solo renglón", () => {
    expect(
      renglonesFalta([
        ...[2, 3, 4, 5, 6].map((dia) => ({ dia, nadie: false, tramos: [de("18:00", "19:00")] })),
        { dia: 7, nadie: true, tramos: [de("09:00", "19:00")] },
      ]),
    ).toEqual([
      "Domingo: el local abre, pero no atiende nadie. No se puede reservar.",
      "Martes a sábado: de 18:00 a 19:00 no atiende nadie.",
    ]);
    expect(renglonesFalta([])).toEqual([]);
  });

  it("al terminar dice con quién", () => {
    const sucursal = { sucursalId: 1, sucursal: "Centro", horario: null, faltan: [], equipo: [] };
    expect(textoCompletado({ actualizados: [{ id: 1, nombre: "Ana" }], omitidos: [], sucursal })).toBe(
      "Listo: ya se puede reservar en esas horas con Ana.",
    );
    expect(textoCompletado({ actualizados: [], omitidos: [], sucursal })).toBe("");
  });
});
