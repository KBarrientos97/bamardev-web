import { describe, expect, it } from "vitest";
import { alternarNotaRapida, juntarNotas, MAX_NOTA_LINEA, tieneNotaRapida } from "./notasRapidas";

/**
 * Las notas rápidas escriben en la MISMA nota de la línea (CONTRATO-pos-rapido
 * §5.2): suman su frase al final o la sacan de donde esté, y lo que el cajero
 * escribió a mano queda como estaba.
 */

describe("alternarNotaRapida", () => {
  it("poner: sola en una nota vacía, o al final de lo que ya había", () => {
    expect(alternarNotaRapida("", "Extra ají")).toBe("Extra ají");
    expect(alternarNotaRapida("sin cebolla", "Extra ají")).toBe("sin cebolla, Extra ají");
    expect(alternarNotaRapida("sin cebolla, Extra ají", "Sin sal")).toBe("sin cebolla, Extra ají, Sin sal");
  });

  it("sacar la del medio deja lo demás como estaba, sin comas colgadas", () => {
    expect(alternarNotaRapida("sin cebolla, Extra ají, poco arroz", "Extra ají")).toBe("sin cebolla, poco arroz");
    expect(alternarNotaRapida("Extra ají, sin cebolla", "Extra ají")).toBe("sin cebolla");
    expect(alternarNotaRapida("sin cebolla, Extra ají", "Extra ají")).toBe("sin cebolla");
  });

  it("sacar la única deja la nota vacía", () => {
    expect(alternarNotaRapida("Extra ají", "Extra ají")).toBe("");
    expect(alternarNotaRapida("  Extra ají  ", "Extra ají")).toBe("");
  });

  it("lo escrito a mano alrededor no se toca ni se reordena", () => {
    // Sin espacio después de la coma, como lo tecleó: así queda.
    expect(alternarNotaRapida("bien dorado,Extra ají,para el niño", "Extra ají")).toBe("bien dorado,para el niño");
    // Prender y apagar vuelve a lo que el cajero había escrito.
    const puesta = alternarNotaRapida("sin cebolla y sin tomate", "Extra ají")!;
    expect(puesta).toBe("sin cebolla y sin tomate, Extra ají");
    expect(alternarNotaRapida(puesta, "Extra ají")).toBe("sin cebolla y sin tomate");
    // Una frase que sólo aparece DENTRO de otra parte no es esa parte.
    expect(alternarNotaRapida("nada de sin ají picante", "Sin ají")).toBe("nada de sin ají picante, Sin ají");
    // Una coma que quedó al final no se duplica.
    expect(alternarNotaRapida("sin cebolla, ", "Extra ají")).toBe("sin cebolla, Extra ají");
  });

  it("sin mirar mayúsculas, tildes ni espacios de más", () => {
    expect(alternarNotaRapida("sin cebolla, EXTRA AJI", "Extra ají")).toBe("sin cebolla");
    expect(alternarNotaRapida("extra   ají , sin cebolla", "Extra ají")).toBe("sin cebolla");
    // Si está dos veces (una a mano y otra con el atajo), salen las dos: el atajo queda apagado.
    expect(alternarNotaRapida("extra aji, sin cebolla, Extra ají", "Extra ají")).toBe("sin cebolla");
  });

  it("el tope de 200: si al sumarla se pasa, null (el atajo se apaga); sacar siempre se puede", () => {
    const larga = "x".repeat(MAX_NOTA_LINEA - "Extra ají".length - 2);
    expect(alternarNotaRapida(larga, "Extra ají")).toBe(`${larga}, Extra ají`);
    expect(alternarNotaRapida(larga, "Extra ají")!.length).toBe(MAX_NOTA_LINEA);
    expect(alternarNotaRapida(`${larga}x`, "Extra ají")).toBeNull();
    expect(alternarNotaRapida("x".repeat(MAX_NOTA_LINEA), "Sin sal")).toBeNull();
    expect(alternarNotaRapida(`${"x".repeat(MAX_NOTA_LINEA)}, Sin sal`, "Sin sal")).toBe("x".repeat(MAX_NOTA_LINEA));
  });

  it("una frase vacía no hace nada; una con coma entra sin la coma", () => {
    expect(alternarNotaRapida("sin cebolla", "  ")).toBeNull();
    expect(alternarNotaRapida("", "Ají, aparte")).toBe("Ají aparte");
  });
});

describe("tieneNotaRapida", () => {
  it("alguna parte de la nota es la frase, sin mirar mayúsculas, tildes ni espacios", () => {
    expect(tieneNotaRapida("sin cebolla, extra aji", "Extra ají")).toBe(true);
    expect(tieneNotaRapida("  EXTRA   AJÍ ", "Extra ají")).toBe(true);
    expect(tieneNotaRapida("sin cebolla", "Extra ají")).toBe(false);
    expect(tieneNotaRapida("", "Extra ají")).toBe(false);
    // Dentro de otra parte no cuenta: el atajo se dibuja sin poner.
    expect(tieneNotaRapida("nada de extra ají picante", "Extra ají")).toBe(false);
  });

  it("la ñ es una letra aparte, como en el buscador", () => {
    expect(tieneNotaRapida("para el nino", "Para el niño")).toBe(false);
    expect(tieneNotaRapida("PARA EL NIÑO", "Para el niño")).toBe(true);
  });

  it("una frase vacía nunca está puesta", () => {
    expect(tieneNotaRapida("a, , b", "")).toBe(false);
  });
});

describe("juntarNotas · dos líneas que se juntan en una no pierden ninguna nota", () => {
  it("una vacía (o sólo espacios y comas): la otra, tal cual", () => {
    expect(juntarNotas("", "sin sal")).toBe("sin sal");
    expect(juntarNotas("sin sal", "")).toBe("sin sal");
    expect(juntarNotas("   ", "sin sal")).toBe("sin sal");
    expect(juntarNotas("sin sal", " , ")).toBe("sin sal");
    expect(juntarNotas("", "")).toBe("");
  });

  it("iguales sin mirar mayúsculas, tildes ni espacios de más, parte por parte: `a` tal cual", () => {
    expect(juntarNotas("Extra ají", "extra  AJI")).toBe("Extra ají");
    expect(juntarNotas("sin sal, Extra ají", "SIN SAL ,extra aji")).toBe("sin sal, Extra ají");
    // Las mismas partes en otro orden también: no hay nada que sumar.
    expect(juntarNotas("sin sal, Extra ají", "extra ají, sin sal")).toBe("sin sal, Extra ají");
  });

  it("distintas: `a` y al final las partes de `b` que `a` no dice, recortadas y en su orden", () => {
    expect(juntarNotas("sin sal", "Extra ají")).toBe("sin sal, Extra ají");
    expect(juntarNotas("sin sal, poco arroz", "  Extra ají ,SIN SAL,  para llevar ")).toBe(
      "sin sal, poco arroz, Extra ají, para llevar",
    );
    // Lo que `b` dice dos veces entra una sola.
    expect(juntarNotas("sin sal", "Extra ají, extra aji")).toBe("sin sal, Extra ají");
    // Una parte que sólo aparece DENTRO de otra de `a` no es la misma (como `tieneNotaRapida`).
    expect(juntarNotas("nada de sin sal", "Sin sal")).toBe("nada de sin sal, Sin sal");
  });

  it("`a` no se toca: ni cómo está escrita ni su orden; sólo una coma al final no se duplica", () => {
    expect(juntarNotas("bien dorado,Extra ají", "sin sal")).toBe("bien dorado,Extra ají, sin sal");
    expect(juntarNotas("sin sal,", "Extra ají")).toBe("sin sal, Extra ají");
    // Sin nada que sumar, ni esa coma se toca.
    expect(juntarNotas("sin sal,", "SIN SAL")).toBe("sin sal,");
  });

  it("el tope de 200: se suman sólo las partes de `b` que entren, en orden, sin cortar ninguna", () => {
    const a = "x".repeat(180);
    // «, Extra ají» llega a 191; «, para compartir» pasaría a 207 y queda afuera;
    // «, sin sal» entra justo: 200.
    const junta = juntarNotas(a, "Extra ají, para compartir, sin sal");
    expect(junta).toBe(`${a}, Extra ají, sin sal`);
    expect(junta.length).toBe(MAX_NOTA_LINEA);
    expect(juntarNotas("x".repeat(195), "Extra ají")).toBe("x".repeat(195));
  });

  it("`a` nunca se corta, aunque sola ya llegue o pase del tope", () => {
    const llena = "x".repeat(MAX_NOTA_LINEA);
    expect(juntarNotas(llena, "sin sal")).toBe(llena);
    const larga = "x".repeat(MAX_NOTA_LINEA + 5);
    expect(juntarNotas(larga, "sin sal")).toBe(larga);
  });
});
