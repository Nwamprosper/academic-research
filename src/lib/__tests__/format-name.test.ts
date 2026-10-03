import { describe, expect, it } from "vitest";
import { formatName } from "@/lib/format-name";
import { firstName } from "@/lib/welcome";

describe("formatName", () => {
  it("title-cases names typed in all lower or all upper case", () => {
    expect(formatName("prosper")).toBe("Prosper");
    expect(formatName("PROSPER")).toBe("Prosper");
    expect(formatName("prosper nwam")).toBe("Prosper Nwam");
    expect(formatName("ADAEZE OKAFOR")).toBe("Adaeze Okafor");
  });

  it("trims and collapses whitespace", () => {
    expect(formatName("  prosper \t  nwam  ")).toBe("Prosper Nwam");
    expect(formatName("   ")).toBe("");
    expect(formatName(null)).toBe("");
  });

  it("capitalises after hyphens and apostrophes", () => {
    expect(formatName("mary-jane")).toBe("Mary-Jane");
    expect(formatName("o'neil")).toBe("O'Neil");
    expect(formatName("O’NEIL")).toBe("O’Neil");
    expect(formatName("jean-luc d'arcy")).toBe("Jean-Luc D'Arcy");
  });

  it("keeps deliberate mixed casing as typed", () => {
    expect(formatName("McDonald")).toBe("McDonald");
    expect(formatName("DeShawn")).toBe("DeShawn");
    expect(formatName("Pieter van der Berg")).toBe("Pieter van der Berg");
    expect(formatName("Ludwig van Beethoven")).toBe("Ludwig van Beethoven");
    expect(formatName("Mary-Kate O'Brien")).toBe("Mary-Kate O'Brien");
    expect(formatName("  Ada   Lovelace ")).toBe("Ada Lovelace");
  });

  it("fixes single-case words inside an otherwise mixed name", () => {
    expect(formatName("adaeze OKAFOR")).toBe("Adaeze Okafor");
    expect(formatName("prosper Nwam")).toBe("Prosper Nwam");
    expect(formatName("john McDONALD")).toBe("John McDONALD");
  });

  it("handles accented and non-Latin letters", () => {
    expect(formatName("élodie")).toBe("Élodie");
    expect(formatName("ÉLODIE ÇELIK")).toBe("Élodie Çelik");
    expect(formatName("chịnwe ọkafọ")).toBe("Chịnwe Ọkafọ");
    expect(formatName("şükrü öztürk")).toBe("Şükrü Öztürk");
    expect(formatName("e\u0301lodie")).toBe("Élodie");
  });
});

describe("firstName uses the formatted name", () => {
  it("capitalises the first name however it was typed", () => {
    expect(firstName("prosper")).toBe("Prosper");
    expect(firstName("PROSPER NWAM")).toBe("Prosper");
    expect(firstName("prosper Nwam")).toBe("Prosper");
    expect(firstName("DeShawn Smith")).toBe("DeShawn");
  });
});
