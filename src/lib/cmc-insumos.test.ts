import { describe, expect, it } from "vitest";
import { cmcCimento, cmcPonderado, lerPosicaoCmc, montarCmc, type PosicaoCmc } from "./cmc-insumos";

const p = (quantidade: number | null, unitario: number | null) => ({ quantidade, unitario });

describe("CMC ponderado dos insumos", () => {
  it("exclui o menor valor quando todos os períodos têm entrada", () => {
    const r = cmcPonderado([p(10, 5), p(10, 1), p(10, 6), p(20, 4), p(10, 5), p(10, 5)]);
    expect(r.criterio).toBe("sem-menor");
    // (50 + 60 + 80 + 50 + 50) / 60
    expect(r.valor).toBeCloseTo(290 / 60, 10);
  });

  it("faz só a média ponderada quando algum período não tem entrada", () => {
    const r = cmcPonderado([p(10, 5), p(0, 1), p(30, 7), p(null, null), p(0, 9), p(0, 9)]);
    expect(r.criterio).toBe("ponderada");
    expect(r.valor).toBeCloseTo((50 + 210) / 40, 10);
  });

  it("sem estoque em nenhum período usa o CMC mais recente; sem CMC não devolve custo", () => {
    expect(cmcPonderado([p(0, 2), p(0, 3)])).toEqual({ valor: 3, criterio: "ultimo" });
    expect(cmcPonderado([p(0, 0), p(null, null)]).valor).toBeNull();
  });

  const posicao: PosicaoCmc = {
    periodos: ["a", "b"],
    itens: [
      { codigo: "1", descricao: "CIMENTO CP IV", unidade: "KG", periodos: [p(100, 1), p(0, 1)] },
      { codigo: "2", descricao: "CIMENTO ENSACADO 50KG", unidade: "UN", periodos: [p(2, 100), p(0, 100)] },
      { codigo: "3", descricao: "AREIA", unidade: "KG", periodos: [p(10, 2), p(10, 4)] },
      { codigo: "4", descricao: "PAPEL", unidade: "UN", periodos: [p(1, 9), p(1, 9)] },
    ],
  };

  it("calcula um único CMC por kg para todos os cimentos, convertendo sacos", () => {
    // 100 kg a R$ 1 + 2 sacos de 50 kg a R$ 100 = R$ 300 / 200 kg
    expect(cmcCimento(posicao).valor).toBeCloseTo(1.5, 10);
  });

  it("leva o cimento único aos cimentos das estruturas e registra itens fora das estruturas", () => {
    const r = montarCmc({
      posicao,
      insumos: [
        { codigo: "1", descricao: "CIMENTO CP IV REF", full: "1 - CIMENTO CP IV REF", custoUnitario: 0.7 },
        { codigo: "9", descricao: "CIMENTO CP5", full: "9 - CIMENTO CP5", custoUnitario: 0.8 },
      ],
      uso: new Map([["1", "1 - CIMENTO CP IV REF"], ["9", "9 - CIMENTO CP5"], ["3", "3 - AREIA MEDIA"]]),
      produtos: new Set(),
    });
    const custo = Object.fromEntries(r.entradas.map((e) => [e.codigo, e]));
    expect(custo["1"]).toEqual({ codigo: "1", descricao: "CIMENTO CP IV REF", custoUnitario: 1.5 });
    expect(custo["9"]?.custoUnitario).toBe(1.5);
    expect(custo["3"]).toEqual({ codigo: "3", descricao: "AREIA MEDIA", custoUnitario: 4 });
    // Itens fora das estruturas e sem cadastro também entram, como novos.
    expect(custo["2"]).toEqual({ codigo: "2", descricao: "CIMENTO ENSACADO 50KG", custoUnitario: 75 });
    expect(custo["4"]).toEqual({ codigo: "4", descricao: "PAPEL", custoUnitario: 9 });
    expect(r.novos).toBe(3);
    expect(r.foraDasEstruturas).toEqual(["2 - CIMENTO ENSACADO 50KG", "4 - PAPEL"]);
  });

  it("lê o layout da Posição de Estoque CMC", () => {
    const lido = lerPosicaoCmc([{ nome: "x", linhas: [
      ["Posição de Estoque CMC"],
      [null, null, null, "2026 / 06 (Junho)", "", "", "2026 / 07 (Julho)", "", ""],
      ["Descrição (completa)", "Local", "Tipo", "Soma de Quantidade", "Soma de CMC Unitário", "Soma de CMC Total", "Soma de Quantidade", "Soma de CMC Unitário", "Soma de CMC Total"],
      ["9905350 - AREIA FINA (KG)", "MP", "x", 10, 0.1, 1, null, null, null],
      ["Total geral", "", "", 10, 0.1, 1, 0, 0, 0],
    ] }]);
    expect(lido?.periodos).toEqual(["2026 / 06 (Junho)", "2026 / 07 (Julho)"]);
    expect(lido?.itens).toEqual([{ codigo: "9905350", descricao: "AREIA FINA", unidade: "KG", periodos: [p(10, 0.1), p(null, null)] }]);
  });
});
