import { describe, expect, it } from "vitest";
import { lerMargensDescontos, montarMargensDescontos, resumoMargensDescontosTexto } from "./margens-descontos";

const planilha = [{
  nome: "Preços",
  linhas: [
    [null, "ID", "Nome", "ValorFinal", "Margem (%)", "Desconto (%)", "TipoDeVenda", "Custo base (R$)", "Outros %", "DESCONTO VENDEDOR"],
    [null, "AN001", "ANEL", 482.01, 0.3, 0, "VENDA", 143.9, 0.4, 12],
    [null, "CI001", "CAIXA", 100, 0.2, 0, "VENDA", 50, 0.4, 5],
    [null, "GAL001", "GALERIA", 100, null, 0, "VENDA", 50, 0.4, null],
    [null, "TB038", "TUBO", 100, 0, 0, "VENDA", 50, 0.4, 0],
    [null, "XX999", "FORA", 100, 0.25, 0, "VENDA", 50, 0.4, 10],
  ] as unknown[][],
}];

describe("planilha de margens e descontos", () => {
  it("lê a margem da coluna E e o desconto máximo da coluna J, convertendo 12 em 12%", () => {
    const linhas = lerMargensDescontos(planilha);
    expect(linhas?.[0]).toEqual({ codigo: "AN001", margem: 0.3, teto: 0.12 });
    expect(linhas?.[2]).toEqual({ codigo: "GAL001", margem: null, teto: null });
  });

  it("aceita a margem digitada em percentual e o cabeçalho Desconto Máximo", () => {
    const linhas = lerMargensDescontos([{ nome: "x", linhas: [["Código", "Margem%", "Desconto Máximo"], ["AN001", 30, "12%"]] }]);
    expect(linhas).toEqual([{ codigo: "AN001", margem: 0.3, teto: 0.12 }]);
  });

  it("não reconhece planilha sem as colunas", () => {
    expect(lerMargensDescontos([{ nome: "x", linhas: [["Produto", "Preço"], ["AN001", 10]] }])).toBeNull();
  });

  it("grava só o que muda e ignora códigos não cadastrados", () => {
    const { gravar, resumo } = montarMargensDescontos({
      linhas: lerMargensDescontos(planilha) ?? [],
      codigos: ["AN001", "CI001", "GAL001", "TB038"],
      margens: { AN001: 0.25, CI001: 0.2, GAL001: 0.25, TB038: 0.25 },
      tetos: { AN001: 0.12, CI001: 0.1, GAL001: 0.05, TB038: 0.05 },
      margemDaFamilia: () => 0.25,
    });
    expect(gravar).toEqual([{ codigo: "AN001", margem: 0.3 }, { codigo: "CI001", teto: 0.05 }]);
    expect(resumo).toMatchObject({ margens: 1, tetos: 1, iguais: 2, foraDoCatalogo: ["XX999"], invalidos: [] });
    expect(resumoMargensDescontosTexto(resumo)).toContain("Margem atualizada em 1 produto e teto de desconto em 1");
  });

  it("margem zerada ou em branco vira a margem da família e desconto zerado ou em branco vira 5%", () => {
    const { gravar, resumo } = montarMargensDescontos({
      linhas: [{ codigo: "TB038", margem: 0, teto: 0 }, { codigo: "AN001", margem: null, teto: null }],
      codigos: ["TB038", "AN001"],
      margens: { TB038: 0.4, AN001: 0.3 },
      tetos: { TB038: 0.1, AN001: 0 },
      margemDaFamilia: (codigo) => (codigo === "TB038" ? 0.32 : 0.25),
    });
    expect(gravar).toEqual([{ codigo: "TB038", margem: 0.32, teto: 0.05 }, { codigo: "AN001", margem: 0.25, teto: 0.05 }]);
    expect(resumo).toMatchObject({ margens: 2, tetos: 2, margemDaFamilia: 2, tetoZerado: 2, semValor: 0 });
    expect(resumoMargensDescontosTexto(resumo)).toContain("2 com desconto zerado ou em branco no arquivo receberam teto de 5%");
  });

  it("ignora teto acima de 30% e margem de 100% ou mais", () => {
    const { gravar, resumo } = montarMargensDescontos({
      linhas: [{ codigo: "AN001", margem: 1, teto: 0.4 }],
      codigos: ["AN001"],
      margens: {},
      tetos: {},
      margemDaFamilia: () => 0.25,
    });
    expect(gravar).toEqual([]);
    expect(resumo.invalidos).toEqual(["AN001"]);
  });
});
