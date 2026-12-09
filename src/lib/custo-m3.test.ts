import { describe, expect, it } from "vitest";
import { custoM3Calculado, despesaUtilizadaRateio, gastoTotalProduto, percentualGastoMedioTotal } from "./custo-m3";

describe("custo do m³ nas premissas fabris", () => {
  it("calcula gasto total por produto multiplicando custo do m³ pelo volume sem arredondar os fatores", () => {
    expect(gastoTotalProduto(781.10, 0.141)).toBeCloseTo(110.1351, 8);
    expect(gastoTotalProduto(custoM3Calculado(898260.62, 1150), 0.141234)).toBeCloseTo(110.3173394784, 8);
  });
  it("soma ao gasto total o custo da não qualidade: premissa × gasto total", () => {
    expect(gastoTotalProduto(781.10, 0.141, 0.02)).toBeCloseTo(110.1351 + 110.1351 * 0.02, 8);
    expect(gastoTotalProduto(781.10, 0.141, 0)).toBeCloseTo(110.1351, 8);
  });
  it("não inventa gasto sem custo do m³ ou volume e aceita valores zero", () => {
    expect(gastoTotalProduto(null, 0.141)).toBeNull();
    expect(gastoTotalProduto(781.10, null)).toBeNull();
    expect(gastoTotalProduto(781.10, Number.NaN)).toBeNull();
    expect(gastoTotalProduto(-1, 0.141)).toBeNull();
    expect(gastoTotalProduto(781.10, 0)).toBe(0);
  });
  it("usa R$ 898.260,62 e 40,70% da linha renomeada para GASTO UTILIZADO RATEIO", () => {
    const planilha = { arquivo: "Gastos.xlsx", abas: [{ nome: "Gastos", linhas: [["TOTAL GASTO", "978,066.59", "44.31%"], ["GASTO UTILIZADO RATEIO", "", "898,260.62", "40.70%"]] }] };
    expect(despesaUtilizadaRateio(planilha)).toBe(898260.62);
    expect(percentualGastoMedioTotal(planilha)).toBeCloseTo(0.407, 8);
    expect(custoM3Calculado(despesaUtilizadaRateio(planilha), 1150)).toBeCloseTo(781.0961913, 6);
  });
  it("usa os 40,70% da mesma linha do gasto médio total, não o valor monetário ou outra taxa", () => {
    for (const percentual of ["40.70%", "40,70% "]) {
      expect(percentualGastoMedioTotal({ arquivo: "Despesas.xlsx", abas: [{ nome: "Despesas", linhas: [["Média filtrada", "20.0335%"], ["Gasto médio total", "898,260.62", percentual]] }] })).toBeCloseTo(0.407, 8);
    }
  });
  it("não usa o percentual de outra linha quando o gasto médio total está ausente", () => {
    expect(percentualGastoMedioTotal({ arquivo: "Despesas.xlsx", abas: [{ nome: "Despesas", linhas: [["Outra taxa", "20.03%"], ["Gasto médio total", "898,260.62"]] }] })).toBeNull();
    expect(percentualGastoMedioTotal(null)).toBeNull();
  });
  it("lê 40,70% na linha DESPESA UTILIZADA RATEIO da planilha vigente e prioriza gasto médio total se houver", () => {
    const linhas = [["DESPESA UTILIZADA RATEIO", "898,260.62", "40.70%"]];
    expect(percentualGastoMedioTotal({ arquivo: "Despesas.xlsx", abas: [{ nome: "Despesas", linhas }] })).toBeCloseTo(0.407, 8);
    expect(percentualGastoMedioTotal({ arquivo: "Despesas.xlsx", abas: [{ nome: "Despesas", linhas: [...linhas, ["Gasto médio total", "900,000.00", "41.00%"]] }] })).toBeCloseTo(0.41, 8);
  });
  it("divide a despesa utilizada no rateio pela capacidade fabril mensal", () => {
    expect(custoM3Calculado(898260.62, 1000)).toBeCloseTo(898.26062, 8);
    expect(custoM3Calculado(898260.62, 2000)).toBeCloseTo(449.13031, 8);
  });
  it("lê o valor monetário de rateio da planilha sem confundir com o percentual", () => {
    for (const valor of ["898,260.62", "R$ 898.260,62"]) {
      expect(despesaUtilizadaRateio({ arquivo: "Despesas.xlsx", abas: [{ nome: "Despesas", linhas: [["TOTAL DESPESAS", "978,066.59"], ["DESPESA UTILIZADA RATEIO", "", valor, "40.70%"]] }] })).toBe(898260.62);
    }
  });
  it("acompanha o valor da planilha propagada em vez de fixar R$ 898.260,62", () => {
    const planilha = { arquivo: "Gastos.xlsx", abas: [{ nome: "Gastos", linhas: [["GASTO UTILIZADO RATEIO", "898,260.62", "40.70%"]] }] };
    expect(despesaUtilizadaRateio(planilha)).toBe(898260.62);
    planilha.abas[0]?.linhas.splice(0, 1, ["GASTO UTILIZADO RATEIO", "910,000.00", "41.00%"]);
    expect(despesaUtilizadaRateio(planilha)).toBe(910000);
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