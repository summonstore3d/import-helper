import { describe, expect, it } from "vitest";
import { bom, produtos } from "@/data";
import { explodirBom, type LinhaBom } from "./explosao-bom";

const AN001 = "AN001 - ANEL DN 600 X 750 X 70 PBJE EA2";
const AN002 = "AN002 - ANEL DN 600 X 750 X 70 PBJE EA2 - IMPERMEABILIZADO";
const catalogo = new Set(produtos.map((p) => p.full));
const estaticas = (produto: string): LinhaBom[] => bom.filter((l) => l.produto === produto);

function linha(item: string, quantidade: number | null, custoTotal: number | null = null): LinhaBom {
  return { item, tipo: "Matéria Prima", quantidade, unidade: "KG", custoUnitario: 2, custoTotal };
}

describe("explosão de produtos usados como componentes", () => {
  it("AN002 herda os 7 materiais do AN001, inclusive anel e espaçador, e mantém o hidroasfalto", () => {
    const resultado = explodirBom(AN002, estaticas, catalogo);
    expect(resultado.problemas).toEqual([]);
    expect(resultado.itens).toHaveLength(8);
    expect(resultado.itens.some((i) => i.item === AN001)).toBe(false);

    const anel = resultado.itens.find((i) => i.item.includes("ANEL DE BORRACHA 600 X 16 MM"));
    expect(anel?.quantidade).toBe(1);
    expect(anel?.origens).toEqual([AN001]);

    const espacador = resultado.itens.find((i) => i.item.includes("ESPACADOR DPV 15"));
    expect(espacador?.quantidade).toBe(4);
    expect(resultado.itens.find((i) => i.item.includes("HIDROASFALTO"))?.quantidade).toBe(1.287);
  });

  it("multiplica quantidades e custos pelo consumo do produto-componente", () => {
    const dados: Record<string, LinhaBom[]> = {
      FILHO: [linha("AREIA", 3, 6)],
      PAI: [{ ...linha("FILHO", 2, 12), tipo: "Produto Acabado", unidade: "UN" }],
    };
    const resultado = explodirBom("PAI", (p) => dados[p] ?? [], new Set(["FILHO", "PAI"]));
    expect(resultado.itens).toHaveLength(1);
    expect(resultado.itens[0]?.quantidade).toBe(6);
    expect(resultado.itens[0]?.custoTotal).toBe(12);
    expect(resultado.itens[0]?.origens).toEqual(["FILHO"]);
  });

  it("consolida material repetido sem perder as duas origens", () => {
    const dados: Record<string, LinhaBom[]> = {
      FILHO: [linha("AREIA", 3, 6)],
      PAI: [{ ...linha("FILHO", 2, 12), tipo: "Produto Acabado", unidade: "UN" }, linha("AREIA", 1, 2)],
    };
    const resultado = explodirBom("PAI", (p) => dados[p] ?? [], new Set(["FILHO", "PAI"]));
    expect(resultado.itens).toHaveLength(1);
    expect(resultado.itens[0]?.quantidade).toBe(7);
    expect(resultado.itens[0]?.custoTotal).toBe(14);
  });

  it("detecta referência circular sem loop e bloqueia o custo do componente", () => {
    const dados: Record<string, LinhaBom[]> = {
      A: [{ ...linha("B", 1), tipo: "Produto Acabado", unidade: "UN" }],
      B: [{ ...linha("A", 1), tipo: "Produto Acabado", unidade: "UN" }],
    };
    const resultado = explodirBom("A", (p) => dados[p] ?? [], new Set(["A", "B"]));
    expect(resultado.problemas[0]?.tipo).toBe("ciclo");
    expect(resultado.itens[0]?.referenciaInvalida).toBe(true);
    expect(resultado.itens[0]?.custoUnitario).toBeNull();
  });

  it("marca produto-componente sem estrutura em vez de ignorá-lo", () => {
    const dados: Record<string, LinhaBom[]> = {
      PAI: [{ ...linha("FILHO", 1), tipo: "Produto Acabado", unidade: "UN" }],
      FILHO: [],
    };
    const resultado = explodirBom("PAI", (p) => dados[p] ?? [], new Set(["PAI", "FILHO"]));
    expect(resultado.problemas[0]?.tipo).toBe("sem-estrutura");
    expect(resultado.itens[0]?.referenciaInvalida).toBe(true);
  });
});
