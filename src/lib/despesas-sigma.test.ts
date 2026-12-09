import { describe, expect, it } from "vitest";
import type { Despesas } from "@/data";
import { despesasPonderadas } from "./correcoes";

function demonstrativo(taxas: number[], receitas = taxas.map(() => 1000)): Despesas {
  return {
    meses: taxas.map((_, i) => `MÊS ${i + 1}`),
    linhas: [
      { nome: "007 - DESPESAS VARIÁVEIS", tipo: "grupo", valores: [] },
      { nome: "CONSULTORIA", tipo: "conta", valores: taxas.map((taxa, i) => ({ valor: taxa * (receitas[i] ?? 0), percentual: null })) },
    ],
    rodape: [{ nome: "Faturamento por Mês:", valores: receitas }],
    mediaDespesas: 0,
  };
}

describe("média filtrada de despesas ±2 desvios-padrão", () => {
  it("exclui um percentual acima de dois desvios-padrão e calcula a média dos restantes", () => {
    const r = despesasPonderadas(demonstrativo([0.2, 0.2, 0.2, 0.2, 0.2, 0.8]));
    expect(r.mediaFiltrada).toBeCloseTo(0.2, 12);
    expect(r.mesesIncluidos).toEqual([true, true, true, true, true, false]);
  });
  it("exclui um percentual abaixo de dois desvios-padrão", () => {
    const r = despesasPonderadas(demonstrativo([0.2, 0.2, 0.2, 0.2, 0.2, 0]));
    expect(r.mediaFiltrada).toBeCloseTo(0.2, 12);
    expect(r.mesesExcluidos).toBe(1);
  });
  it("inclui os limites exatos de média ±2 desvios-padrão populacionais", () => {
    const r = despesasPonderadas(demonstrativo([0, 0, 0, 0, 1]));
    expect(r.limiteSuperior).toBe(1);
    expect(r.mesesConsiderados).toBe(5);
    expect(r.mediaFiltrada).toBe(0.2);
  });
  it("faz média aritmética e não pondera pelo faturamento", () => {
    const r = despesasPonderadas(demonstrativo([0.1, 0.3], [1000, 9000]));
    expect(r.mediaFiltrada).toBeCloseTo(0.2, 12);
  });
  it("preserva meses iguais quando o desvio-padrão é zero", () => {
    const r = despesasPonderadas(demonstrativo([0.25, 0.25]));
    expect(r.desvioPadrao).toBe(0);
    expect(r.mediaFiltrada).toBe(0.25);
    expect(r.mesesExcluidos).toBe(0);
  });
  it("ignora mês sem faturamento positivo", () => {
    const r = despesasPonderadas(demonstrativo([0.1, 0.9], [1000, 0]));
    expect(r.mediaFiltrada).toBe(0.1);
    expect(r.taxasPorMes).toEqual([0.1, null]);
  });
});