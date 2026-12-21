import { describe, expect, it } from "vitest";
import { generateCode, MIN_TAIL_LENGTH, normalizeCode, TAIL_ALPHABET } from "../src/invites/code";

describe("generateCode", () => {
  it("produces SCHOOL-POD-TAIL with a 6-char tail by default", () => {
    const code = generateCode("vphs", "g8");
    expect(code).toMatch(/^VPHS-G8-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6}$/);
  });

  it("never uses ambiguous characters in the tail", () => {
    for (let i = 0; i < 500; i++) {
      const tail = generateCode("VPHS", "G8", 8).split("-")[2];
      expect(tail).not.toMatch(/[01OIL U]/);
    }
    expect(TAIL_ALPHABET).toHaveLength(30);
  });

  it("refuses tails shorter than 6 or longer than 8", () => {
    expect(() => generateCode("VPHS", "G8", MIN_TAIL_LENGTH - 2)).toThrow();
    expect(() => generateCode("VPHS", "G8", 9)).toThrow();
  });

  it("refuses bad slugs", () => {
    expect(() => generateCode("VP-HS", "G8")).toThrow();
    expect(() => generateCode("", "G8")).toThrow();
  });
});

describe("normalizeCode", () => {
  it("trims, uppercases and removes spaces", () => {
    expect(normalizeCode("  vphs-g8-7x2mpq ")).toBe("VPHS-G8-7X2MPQ");
    expect(normalizeCode("VPHS-G8-7X2 MPQ")).toBe("VPHS-G8-7X2MPQ");
  });

  it("rejects malformed input", () => {
    for (const bad of ["", "VPHS-G8", "VPHS-G8-7X2MP", "VPHS-G8-7X2MPQRST", "VPHS-G8-7X2MP0", "VPHS-G8-OILOIL", "VPHS-G8-7X2MPQ;", 42, null, undefined, {}]) {
      expect(normalizeCode(bad)).toBeNull();
    }
  });
});
