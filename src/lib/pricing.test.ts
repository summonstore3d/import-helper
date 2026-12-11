import { describe, expect, it } from "vitest";
import { parametros } from "@/data";
import { DESPESAS_PERCENTUAL, despesasPonderadas, fretePorPeca, logisticaCorrigida, producaoCorrigida, simplesEfetivo } from "./correcoes";
import { bomDoProduto, bomExplodidaDoProduto, precoRapido, totalMP } from "./pricing";

 describe("regras oficiais de precificação", () => {
  it("usa 22,894826% de despesas ajustadas sem duplicar custos do frete", () => {
    expect(parametros.despesasPercentual).toBeCloseTo(0.22894826434794963, 12);
    expect(DESPESAS_PERCENTUAL).toBeCloseTo(0.22894826434794963, 12);
  });
  it("compara média e ponderação sobre despesas sem os cinco custos já incluídos no frete", () => {
    const comparativo = despesasPonderadas();
    // Taxas mensais e médias com duas casas no percentual (regra do dono).
    expect(comparativo.mediaSimples).toBe(0.229);
    expect(comparativo.ponderada).toBe(0.2194);
  });
  it("interpreta diesel como 2,69 km/L", () => {
    expect(logisticaCorrigida().rendimentoKmPorLitro).toBe(2.69);
  });
  it("calcula frete por peça com ida e volta", () => {
    expect(fretePorPeca(50, 4, 1.5)).toBeCloseTo(logisticaCorrigida().custoTotalPorKm * 18.75, 1);
    expect(fretePorPeca(50, 4, 1.5)).toBe(Math.round(fretePorPeca(50, 4, 1.5) * 100) / 100);
  });
  it("precifica o AN002 pelos materiais explodidos do AN001, sem usar um total avulso do componente", () => {
    const an001 = "AN001 - ANEL DN 600 X 750 X 70 PBJE EA2";
    const an002 = "AN002 - ANEL DN 600 X 750 X 70 PBJE EA2 - IMPERMEABILIZADO";
    const explodidos = bomExplodidaDoProduto(an002);
    expect(explodidos).toHaveLength(8);
    expect(totalMP(explodidos)).toBeCloseTo(totalMP(bomDoProduto(an001)) + 1.29 * 8.8, 2);
    const gasto = { custoM3: 780, fatorAguaCimento: 0.38, densidadeConcreto: 2400 };
    expect(precoRapido(an002, "Venda Normal", { itensMP: explodidos, ...gasto })).not.toBeNull();
    expect(precoRapido(an002, "Venda Normal", { itensMP: explodidos, ...gasto })).toBe(precoRapido(an002, "Venda Normal", { itensMP: bomExplodidaDoProduto(an002), ...gasto }));
    const base = producaoCorrigida(an001);
    const impermeabilizado = producaoCorrigida(an002);
    expect(impermeabilizado.componentes?.setor).toBe(base.componentes?.setor);
    expect(impermeabilizado.horasArmacao).toBe(0);
    expect(impermeabilizado.componentes?.armacao).toBe(0);
    expect(impermeabilizado.componentes?.pintura).toBeGreaterThan(0);
  });
  it("calcula a alíquota efetiva do Simples pelo RBT12", () => {
    const resultado = simplesEfetivo(3_000_000);
    expect(resultado.aliquotaEfetiva).toBeCloseTo(
      (3_000_000 * (resultado.aliquotaNominal ?? 0) - (resultado.valorDeduzir ?? 0)) / 3_000_000,
      12,
    );
  });
});
