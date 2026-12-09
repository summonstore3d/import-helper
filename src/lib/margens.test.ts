import { describe, expect, it } from "vitest";
import { produtos } from "@/data";
import { margemDoProduto, margemValida, lerMargens } from "./margens";
import { bomDoProduto, calcularPreco, parametrosPadrao, precoRapido } from "./pricing";

describe("Margens individuais", () => {
  it("inicia todos os produtos em 25%", () => {
    expect(produtos.length).toBeGreaterThan(0);
    for (const produto of produtos) expect(margemDoProduto(produto.full, {})).toBe(0.25);
    expect(parametrosPadrao().margem).toBe(0.25);
  });
  it("altera somente a margem do produto escolhido e preserva zero", () => {
    const margens = lerMargens([{ domain: "margin:TB004", payload: { margin: 0.30 } }, { domain: "margin:TB005", payload: { margin: 0 } }]);
    expect(margemDoProduto("TB004 - TUBO", margens)).toBe(0.30);
    expect(margemDoProduto("TB005 - TUBO", margens)).toBe(0);
    expect(margemDoProduto("TB006 - TUBO", margens)).toBe(0.25);
  });
  it("usa a margem individual no preço rápido", () => {
    const produto = "TB004 - TUBO DN 300 X 2000 X 50 PBJE EA2";
    const p = parametrosPadrao();
    const expected = calcularPreco({ produto, cenario: "Venda Normal", itensMP: bomDoProduto(produto), ...p, margem: 0.30, frota: false, custoM3: 780, fatorAguaCimento: 0.38, densidadeConcreto: 2400 });
    expect(expected.preco).not.toBeNull();
    expect(precoRapido(produto, "Venda Normal", { itensMP: bomDoProduto(produto), margem: 0.30, custoM3: 780, fatorAguaCimento: 0.38, densidadeConcreto: 2400 })).toBe(expected.preco);
    expect(precoRapido(produto, "Venda Normal", { itensMP: bomDoProduto(produto), custoM3: 780, fatorAguaCimento: 0.38, densidadeConcreto: 2400 })).not.toBe(expected.preco);
  });
  it("recusa percentuais inválidos", () => {
    expect(margemValida(-0.01)).toBe(false);
    expect(margemValida(1)).toBe(false);
    expect(margemValida(NaN)).toBe(false);
    expect(margemValida(0.25)).toBe(true);
  });
});
import { margensParaReplicar } from "./margens";

describe("replicar a margem da família", () => {
  it("leva a margem da família só aos produtos da família que estão com margem diferente", () => {
    const atual: Record<string, number> = { TB001: 0.3, TB002: 0.25, TB003: 0.18, AN001: 0.4 };
    const r = margensParaReplicar({
      produtos: [{ codigo: "TB001", familia: "TUBO" }, { codigo: "TB002", familia: "TUBO" }, { codigo: "TB003", familia: "TUBO" }, { codigo: "AN001", familia: "ANEL" }],
      familia: "TUBO",
      margemFamilia: 0.25,
      margemAtual: (c) => atual[c] ?? 0.25,
    });
    expect(r).toEqual([{ codigo: "TB001", de: 0.3, para: 0.25 }, { codigo: "TB003", de: 0.18, para: 0.25 }]);
  });

  it("não replica uma margem inválida", () => {
    expect(margensParaReplicar({ produtos: [{ codigo: "TB001", familia: "TUBO" }], familia: "TUBO", margemFamilia: 1, margemAtual: () => 0.3 })).toEqual([]);
  });
});
