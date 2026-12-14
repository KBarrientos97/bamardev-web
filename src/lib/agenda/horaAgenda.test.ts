import { describe, expect, it } from "vitest";
import { inicioDeTira } from "./horaAgenda";

describe("inicioDeTira", () => {
  const domingo = "2026-12-13";

  it("arranca en hoy, aunque sea domingo", () => {
    expect(inicioDeTira(domingo, domingo)).toBe(domingo);
    expect(inicioDeTira("2026-12-19", domingo)).toBe(domingo);
  });

  it("avanza y retrocede de a 7 días contados desde hoy", () => {
    expect(inicioDeTira("2026-12-20", domingo)).toBe("2026-12-20");
    expect(inicioDeTira("2026-12-12", domingo)).toBe("2026-12-06");
    expect(inicioDeTira("2027-01-04", domingo)).toBe("2027-01-03");
  });
});
