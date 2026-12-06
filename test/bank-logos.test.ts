import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { bankInitials, bankKey } from "@/lib/bank-logos";

describe("bankKey", () => {
  test("the names a bank goes by, with or without accents, capitals and the legal form", () => {
    expect(bankKey("BPI")).toBe("bpi");
    expect(bankKey("Banco BPI, S.A.")).toBe("bpi");
    expect(bankKey("Caixa Geral de Depósitos")).toBe("cgd");
    expect(bankKey("CGD")).toBe("cgd");
    expect(bankKey("Millennium bcp")).toBe("millennium");
    expect(bankKey("Banco Comercial Português, S.A.")).toBe("millennium");
    expect(bankKey("Santander Totta")).toBe("santander");
    expect(bankKey("novobanco")).toBe("novobanco");
    expect(bankKey("Novo Banco")).toBe("novobanco");
    expect(bankKey("Crédito Agrícola")).toBe("creditoagricola");
    expect(bankKey("Banco Montepio")).toBe("montepio");
    expect(bankKey("ABANCA")).toBe("abanca");
    expect(bankKey("Bankinter")).toBe("bankinter");
    expect(bankKey("Banco CTT")).toBe("bancoctt");
    expect(bankKey("UCI")).toBe("uci");
  });

  test("ActivoBank is not Millennium, though it belongs to its group", () => {
    expect(bankKey("ActivoBank")).toBe("activobank");
    expect(bankKey("Activo Bank (Millennium bcp)")).toBe("activobank");
  });

  test("whole words only, and nothing for other banks", () => {
    // Made-up banks, as in the demo.
    expect(bankKey("Banco Atlântico")).toBeNull();
    expect(bankKey("Caixa de Crédito do Oeste")).toBeNull();
    expect(bankKey("Banco Horizonte")).toBeNull();
    expect(bankKey("Abancas")).toBeNull();
  });

  test("every bank has its icon", () => {
    const icons = readdirSync(join(process.cwd(), "src/assets/banks")).map((f) => f.replace(/\.png$/, ""));
    const names = ["BPI", "CGD", "Millennium", "Santander", "Novo Banco", "Crédito Agrícola", "Montepio", "ABANCA", "Bankinter", "Banco CTT", "UCI", "ActivoBank"];
    expect(names.map(bankKey).sort()).toEqual(icons.sort());
  });
});

describe("bankInitials", () => {
  test("the first letters of the words that name the bank", () => {
    expect(bankInitials("Banco Atlântico")).toBe("A");
    expect(bankInitials("Caixa de Crédito do Oeste")).toBe("CC");
    expect(bankInitials("Banco Europeu do Sul, S.A.")).toBe("ES");
    expect(bankInitials("Óptimo")).toBe("O");
  });

  test("the first letter when no word names it", () => {
    expect(bankInitials("Banco")).toBe("B");
  });
});
