import { checkCnpj, formatCnpj, withCheckDigits } from "./cnpj";

describe("checkCnpj", () => {
  it("accepts a valid CNPJ with or without punctuation", () => {
    expect(checkCnpj("11.222.333/0001-81")).toEqual({ valid: true, formatted: "11.222.333/0001-81" });
    expect(checkCnpj("11222333000181").valid).toBe(true);
  });

  it("explains why a CNPJ is invalid", () => {
    expect(checkCnpj("11.222.333/0001-82")).toMatchObject({ valid: false, reason: expect.stringMatching(/verificadores/) });
    expect(checkCnpj("11.222.333/0001")).toMatchObject({ valid: false, reason: expect.stringMatching(/12 dígitos/) });
    expect(checkCnpj("00.000.000/0000-00")).toMatchObject({ valid: false, reason: expect.stringMatching(/mesmo dígito/) });
    expect(checkCnpj(null)).toMatchObject({ valid: false, reason: expect.stringMatching(/não informa/) });
  });

  it("builds check digits that it then accepts", () => {
    for (const base of ["123456780001", "987654320001", "450123980001"]) {
      expect(checkCnpj(withCheckDigits(base)).valid).toBe(true);
    }
    expect(formatCnpj("123")).toBe("123");
  });
});
