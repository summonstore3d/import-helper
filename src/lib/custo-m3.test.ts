import { describe, expect, it } from "vitest";
import { custoM3Calculado, despesaUtilizadaRateio } from "./custo-m3";

describe("custo do m³ nas premissas fabris", () => {
  it("divide a despesa utilizada no rateio pela capacidade fabril mensal", () => {
    expect(custoM3Calculado(898260.62, 1000)).toBeCloseTo(898.26062, 8);
    expect(custoM3Calculado(898260.62, 2000)).toBeCloseTo(449.13031, 8);
  });
  it("lê o valor monetário de rateio da planilha sem confundir com o percentual", () => {
    for (const valor of ["898,260.62", "R$ 898.260,62"]) {
      expect(despesaUtilizadaRateio({ arquivo: "Despesas.xlsx", abas: [{ nome: "Despesas", linhas: [["TOTAL DESPESAS", "978,066.59"], ["DESPESA UTILIZADA RATEIO", "", valor, "40.70%"]] }] })).toBe(898260.62);
    }
  });
  it("não inventa custo quando a capacidade está zerada ou a despesa não existe", () => {
    expect(custoM3Calculado(898260.62, 0)).toBeNull();
    expect(custoM3Calculado(null, 1000)).toBeNull();
    expect(despesaUtilizadaRateio(null)).toBeNull();
    expect(despesaUtilizadaRateio({ arquivo: "Sem rateio.xlsx", abas: [{ nome: "Despesas", linhas: [["TOTAL DESPESAS", "978,066.59"]] }] })).toBeNull();
  });
  it("aceita despesa zero e rejeita capacidade inválida", () => {
    expect(custoM3Calculado(0, 1000)).toBe(0);
    expect(custoM3Calculado(100, -1)).toBeNull();
    expect(custoM3Calculado(100, Number.NaN)).toBeNull();
  });
});