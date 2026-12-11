import { describe, expect, it } from "vitest";
import { buscarSimilares } from "./busca-similar";

const produtos = [
  "TB004 - TUBO PBJE EA2 DN 600",
  "TB005 - TUBO PBJE EA2 DN 800",
  "AN002 - ANEL DE BORRACHA 600 X 16 MM",
  "CP001 - CAIXA DE PASSAGEM 60 X 60",
];

const buscar = (termo: string) => buscarSimilares(produtos, termo, (produto) => produto);

describe("busca inteligente de produtos", () => {
  it("sempre sugere os produtos mais próximos quando não existe correspondência direta", () => {
    const resultado = buscar("TBO 60O");
    expect(resultado.aproximada).toBe(true);
    expect(resultado.itens.length).toBeGreaterThan(0);
    expect(resultado.itens[0]).toBe("TB004 - TUBO PBJE EA2 DN 600");
  });

  it("reconhece erro de digitação no código e coloca o código mais próximo primeiro", () => {
    const resultado = buscar("TB04");
    expect(resultado.itens[0]).toBe("TB004 - TUBO PBJE EA2 DN 600");
  });

  it("ignora acentos e aceita palavras fora de ordem", () => {
    expect(buscar("600 tubo").itens[0]).toBe("TB004 - TUBO PBJE EA2 DN 600");
    expect(buscar("borracha anel").itens[0]).toBe("AN002 - ANEL DE BORRACHA 600 X 16 MM");
  });

  it("mantém todos os produtos com a busca vazia e limita apenas as sugestões", () => {
    expect(buscar("").itens).toEqual(produtos);
    expect(buscar("sem nenhuma semelhanca").itens.length).toBeGreaterThan(0);
    expect(buscarSimilares(produtos, "xyz", (produto) => produto, 2).itens).toHaveLength(2);
  });

  it("não inventa produto quando o cadastro está vazio", () => {
    expect(buscarSimilares([], "tubo", (produto: string) => produto)).toEqual({ itens: [], aproximada: false });
  });

  it("aplica os mesmos critérios às linhas do catálogo e respeita a família selecionada", () => {
    const linhas = produtos.map((full) => ({ full, categoria: full.includes("TUBO") ? "TUBOS" : "OUTROS" }));
    const tubos = linhas.filter((linha) => linha.categoria === "TUBOS");
    const resultado = buscarSimilares(tubos, "TBO 60O", (linha) => linha.full);
    expect(resultado.aproximada).toBe(true);
    expect(resultado.itens.map((linha) => linha.full)).toEqual([produtos[0], produtos[1]]);
    expect(buscarSimilares(linhas, "600 tubo", (linha) => linha.full).itens.map((linha) => linha.full))
      .toEqual(buscar("600 tubo").itens);
  });
});
