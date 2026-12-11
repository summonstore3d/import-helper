import { describe, expect, it } from "vitest";
import { lerMargensDescontos, lerPrecosPericles, montarMargensDescontos, montarPrecosPericles, montarTiposVenda, resumoMargensDescontosTexto } from "./margens-descontos";

const planilha = [{
  nome: "Preços",
  linhas: [
    [null, "ID", "Nome", "ValorFinal", "Margem (%)", "Desconto (%)", "TipoDeVenda", "Custo base (R$)", "Outros %", "DESCONTO VENDEDOR"],
    [null, "AN001", "ANEL", 482.01, 0.3, 0, "VENDA COM BASE REDUZIDA", 143.9, 0.4, 12],
    [null, "CI001", "CAIXA", 100, 0.2, 0, "VENDA", 50, 0.4, 5],
    [null, "GAL001", "GALERIA", 100, null, 0, null, 50, 0.4, null],
    [null, "TB038", "TUBO", 100, 0, 0, "VENDA", 50, 0.4, 0],
    [null, "XX999", "FORA", 100, 0.25, 0, "VENDA", 50, 0.4, 10],
  ] as unknown[][],
}];

describe("planilha de margens e descontos", () => {
  it("lê ValorFinal como P. Pericles, a margem da coluna E e o desconto máximo da coluna J", () => {
    const linhas = lerMargensDescontos(planilha);
    expect(linhas?.[0]).toEqual({ codigo: "AN001", margem: 0.3, teto: 0.12, tipo: "Venda com Base Reduzida", pericles: 482.01 });
    expect(linhas?.[1]?.tipo).toBe("Venda Normal");
    expect(linhas?.[2]).toEqual({ codigo: "GAL001", margem: null, teto: null, tipo: null, pericles: 100 });
  });

  it("aceita a margem digitada em percentual e o cabeçalho Desconto Máximo", () => {
    const linhas = lerMargensDescontos([{ nome: "x", linhas: [["Código", "Margem%", "Desconto Máximo"], ["AN001", 30, "12%"]] }]);
    expect(linhas).toEqual([{ codigo: "AN001", margem: 0.3, teto: 0.12, tipo: null }]);
  });

  it("não reconhece planilha sem as colunas", () => {
    expect(lerMargensDescontos([{ nome: "x", linhas: [["Produto", "Preço"], ["AN001", 10]] }])).toBeNull();
  });

  it("P. Pericles usa ValorFinal dos produtos cadastrados e deixa vazios de fora", () => {
    const linhas = lerMargensDescontos(planilha) ?? [];
    expect(montarPrecosPericles(linhas, ["AN001", "CI001", "GAL001", "TB038"])).toEqual({ AN001: 482.01, CI001: 100, GAL001: 100, TB038: 100 });
    expect(montarPrecosPericles([{ codigo: "AN001", margem: 0.3, teto: 0.1, tipo: null }], ["AN001"])).toBeNull();
    expect(montarPrecosPericles([{ codigo: "AN001", margem: 0.3, teto: 0.1, tipo: null, pericles: null }], ["AN001"])).toEqual({});
    expect(lerPrecosPericles({ AN001: 482.01, CI001: -1, TB001: "100" })).toEqual({ AN001: 482.01 });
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
    expect(resumoMargensDescontosTexto({ ...resumo, precosPericles: 2 })).toContain("P. Pericles atualizado em 2 produtos");
  });

  it("margem zerada ou em branco vira a margem da família e desconto zerado ou em branco vira 5%", () => {
    const { gravar, resumo } = montarMargensDescontos({
      linhas: [{ codigo: "TB038", margem: 0, teto: 0, tipo: null }, { codigo: "AN001", margem: null, teto: null, tipo: null }],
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
      linhas: [{ codigo: "AN001", margem: 1, teto: 0.4, tipo: null }],
      codigos: ["AN001"],
      margens: {},
      tetos: {},
      margemDaFamilia: () => 0.25,
    });
    expect(gravar).toEqual([]);
    expect(resumo.invalidos).toEqual(["AN001"]);
  });

  it("tipo de venda vem da planilha; sem tipo, o produto recebe o que mais aparece na família", () => {
    const l = (codigo: string, tipo: "Venda Normal" | "Venda com Base Reduzida" | null) => ({ codigo, margem: null, teto: null, tipo });
    const { tipos, alteracoes, pelaFamilia } = montarTiposVenda({
      linhas: [l("TB001", "Venda com Base Reduzida"), l("TB002", "Venda com Base Reduzida"), l("TB003", "Venda Normal"), l("TB004", null), l("CI001", "Venda Normal"), l("CI002", "Venda com Base Reduzida"), l("CI003", null)],
      produtos: [
        ...["TB001", "TB002", "TB003", "TB004", "TB005"].map((codigo) => ({ codigo, familia: "TUBO" })),
        ...["CI001", "CI002", "CI003"].map((codigo) => ({ codigo, familia: "CAIXA" })),
        { codigo: "GAL001", familia: "GALERIA" },
      ],
      atual: () => "Venda Normal",
    });
    // TB004 (célula vazia) e TB005 (fora da planilha) seguem a maioria dos tubos.
    expect(tipos).toMatchObject({ TB001: "Venda com Base Reduzida", TB003: "Venda Normal", TB004: "Venda com Base Reduzida", TB005: "Venda com Base Reduzida" });
    // Família empatada ou sem nenhum tipo na planilha mantém o tipo atual.
    expect(tipos).toMatchObject({ CI003: "Venda Normal", GAL001: "Venda Normal" });
    expect(pelaFamilia).toBe(2);
    expect(alteracoes.map((a) => [a.codigo, a.pelaFamilia])).toEqual([["TB001", false], ["TB002", false], ["TB004", true], ["TB005", true], ["CI002", false]]);
  });
});
