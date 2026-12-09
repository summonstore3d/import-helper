import { describe, expect, it } from "vitest";
import { produtos } from "@/data";
import { DESCONTO_INICIAL, lerTetos, limitarDesconto, precoComDesconto, tetoDoProduto, tetoValido } from "./descontos";

describe("Desconto por produto", () => {
  it("começa em 0% e estabelece teto de 10% para todos", () => {
    expect(DESCONTO_INICIAL).toBe(0);
    expect(produtos.length).toBeGreaterThan(0);
    for (const p of produtos) expect(tetoDoProduto(p.full, {})).toBe(0.10);
  });
  it("aplica desconto ao preço final e arredonda em centavos", () => {
    expect(precoComDesconto(295.54, 0, 0.10)).toBe(295.54);
    expect(precoComDesconto(295.54, 0.10, 0.10)).toBe(265.99);
    expect(precoComDesconto(295.54, 0.05, 0.10)).toBe(280.76);
    expect(precoComDesconto(null, 0.10, 0.10)).toBeNull();
  });
  it("nunca supera o teto, mesmo com entrada excessiva ou negativa", () => {
    expect(limitarDesconto(0.11, 0.10)).toBe(0.10);
    expect(limitarDesconto(-0.01, 0.10)).toBe(0);
    expect(limitarDesconto(0.10, 0.05)).toBe(0.05);
    expect(precoComDesconto(100, 0.90, 0.10)).toBe(90);
  });
  it("preserva o teto individual, incluindo zero, sem afetar outros itens", () => {
    const tetos = lerTetos([{ domain: "discount:TB004", payload: { cap: 0.05 } }, { domain: "discount:TB005", payload: { cap: 0 } }]);
    expect(tetoDoProduto("TB004 - TUBO", tetos)).toBe(0.05);
    expect(tetoDoProduto("TB005 - TUBO", tetos)).toBe(0);
    expect(tetoDoProduto("TB006 - TUBO", tetos)).toBe(0.10);
    expect(tetoValido(0.30)).toBe(true);
  });
});

describe("teto individual acima de 10%", () => {
  it("aceita teto de 12% e bloqueia acima de 30%", () => {
    expect(tetoValido(0.12)).toBe(true);
    expect(tetoValido(0.31)).toBe(false);
    expect(limitarDesconto(0.15, 0.12)).toBe(0.12);
  });
});

import { tetoMaisFrequente, tetosParaReplicar } from "./descontos";

describe("desconto da família", () => {
  it("usa o teto que mais aparece entre os produtos da família", () => {
    expect(tetoMaisFrequente([0.05, 0.1, 0.05, 0.12])).toBe(0.05);
    expect(tetoMaisFrequente([0.1, 0.05])).toBe(0.05);
    expect(tetoMaisFrequente([])).toBe(0.1);
  });

  it("replica o desconto da família só para os produtos da família com teto diferente", () => {
    const atual: Record<string, number> = { TB001: 0.12, TB002: 0.05, TB003: 0, AN001: 0.1 };
    const r = tetosParaReplicar({
      produtos: [{ codigo: "TB001", familia: "TUBO" }, { codigo: "TB002", familia: "TUBO" }, { codigo: "TB003", familia: "TUBO" }, { codigo: "AN001", familia: "ANEL" }],
      familia: "TUBO",
      tetoFamilia: 0.05,
      tetoAtual: (c) => atual[c] ?? 0.1,
    });
    expect(r).toEqual([{ codigo: "TB001", de: 0.12, para: 0.05 }, { codigo: "TB003", de: 0, para: 0.05 }]);
  });

  it("não replica um desconto acima do limite de 30%", () => {
    expect(tetosParaReplicar({ produtos: [{ codigo: "TB001", familia: "TUBO" }], familia: "TUBO", tetoFamilia: 0.31, tetoAtual: () => 0.1 })).toEqual([]);
  });
});
