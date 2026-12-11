import { describe, expect, it } from "vitest";
import { mostraDetalhesPrecificacao, mostraMateriaisVendedor } from "./visao-precificacao";

describe("Visão da Precificação", () => {
  it("permite ao administrador ocultar e restaurar os detalhes", () => {
    expect(mostraDetalhesPrecificacao("admin", false)).toBe(true);
    expect(mostraDetalhesPrecificacao("admin", true)).toBe(false);
  });
  it("não permite que a alternância amplie o acesso de vendedores", () => {
    expect(mostraDetalhesPrecificacao("vendedor", false)).toBe(false);
    expect(mostraDetalhesPrecificacao("vendedor", true)).toBe(false);
    expect(mostraDetalhesPrecificacao(null, false)).toBe(false);
  });
  it("preserva os detalhes para gerentes", () => {
    expect(mostraDetalhesPrecificacao("gerente", false)).toBe(true);
    expect(mostraDetalhesPrecificacao("gerente", true)).toBe(true);
  });
  it("mostra materiais sem custos somente na visão do vendedor", () => {
    expect(mostraMateriaisVendedor("vendedor", false)).toBe(true);
    expect(mostraMateriaisVendedor("admin", true)).toBe(true);
    expect(mostraMateriaisVendedor("admin", false)).toBe(false);
    expect(mostraMateriaisVendedor("gerente", false)).toBe(false);
  });
});