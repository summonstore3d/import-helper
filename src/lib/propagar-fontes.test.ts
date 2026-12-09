import { describe, expect, it } from "vitest";
import { impostos, insumos, logistica, produtos, salarios } from "@/data";
import { bomBruto } from "./pricing";
import { TAMPAS_PELO_TRACO } from "./traco-tampa";
import { centroCustos } from "@/data";
import { lerEstruturas, lerImpostos, lerLogistica, lerSalarios, montarEstruturas, roteiroDosNovos, type Planilha } from "./propagar-fontes";

const aba = (linhas: unknown[][]): Planilha[] => [{ nome: "Aba", linhas }];
const CAB = ["Código do Produto", "Descrição do Produto", "Descrição do Item (completa)", "Unidade do Item", "Quantidade do Item"];

function montar(linhas: unknown[][]) {
  const arquivo = lerEstruturas(aba([["Estrutura dos Produtos"], CAB, ...linhas]));
  if (!arquivo) throw new Error("arquivo não reconhecido");
  return montarEstruturas({ arquivo, catalogo: produtos, insumos, atual: bomBruto, tampasPeloTraco: TAMPAS_PELO_TRACO });
}

describe("propagação de Produtos e Estruturas", () => {
  const AN001 = "AN001 - ANEL DN 600 X 750 X 70 PBJE EA2";

  it("o arquivo define as quantidades, mas o anel de borracha e o espaçador do produto permanecem", () => {
    const { bom, resumo } = montar([
      ["AN001", "ANEL DN 600 X 750 X 70 PBJE EA2", "9900454 - AREIA RG.12463/15-10/302.26603", "KG", 229],
      ["AN001", "ANEL DN 600 X 750 X 70 PBJE EA2", "9902291 - CIMENTO CP5.46.02.26606", "KG", 44],
    ]);
    const linhas = bom[AN001] ?? [];
    expect(linhas.find((l) => l.item.startsWith("9900454"))?.quantidade).toBe(229);
    expect(linhas.find((l) => /ANEL DE BORRACHA 600/.test(l.item))?.quantidade).toBe(1);
    expect(linhas.find((l) => /ESPACADOR/.test(l.item))?.quantidade).toBe(4);
    expect(linhas).toHaveLength(4);
    expect(resumo.atualizadas).toBe(1);
  });

  it("não duplica o espaçador quando o arquivo já traz um", () => {
    const { bom } = montar([["AN001", "ANEL DN 600 X 750 X 70 PBJE EA2", "9905452 - ESPACADOR DPV 25", "UN", 5]]);
    expect((bom[AN001] ?? []).filter((l) => /ESPACADOR/.test(l.item))).toHaveLength(1);
  });

  it("liga o material ao insumo cadastrado pelo código, mesmo com descrição diferente", () => {
    const { bom, resumo } = montar([["AN001", "X", "9900454 - AREIA NOME NOVO", "KG", 1]]);
    expect(bom[AN001]?.[0]?.item).toBe(insumos.find((i) => i.codigo === "9900454")?.full);
    expect(resumo.semCadastro).toEqual([]);
  });

  it("trata produto dentro de produto como componente e guarda a estrutura de itens fora do catálogo", () => {
    const { bom, resumo } = montar([
      ["AN002", "ANEL IMPERMEABILIZADO", "AN001 - ANEL DN 600 X 750 X 70 PBJE EA2", "UN", 1],
      ["AN059", "ANEL", "ARMX9 - ARMAÇÃO DE TESTE", "UN", 1],
      ["ARMX9", "ARMAÇÃO DE TESTE", "9900430 - ROLO FERRO CA60 5,00MM.26611", "KG", 4.5],
    ]);
    const an002 = produtos.find((p) => p.codigo === "AN002")?.full ?? "";
    expect(bom[an002]?.[0]).toMatchObject({ item: AN001, tipo: "Produto Acabado" });
    expect(bom["ARMX9 - ARMAÇÃO DE TESTE"]?.[0]?.quantidade).toBe(4.5);
    expect(resumo).toMatchObject({ atualizadas: 2, componentes: 1 });
  });

  it("cadastra o produto que não existe no catálogo, com a estrutura do arquivo, e deixa a armação só como componente", () => {
    const { bom, resumo, novos } = montar([
      ["TB999", "TUBO DN 300 X 2000 X 50 PBJE PA2", "9900454 - AREIA", "KG", 100],
      ["TB999", "TUBO DN 300 X 2000 X 50 PBJE PA2", "ARMX9 - ARMAÇÃO DE TESTE", "UN", 1],
      ["ARMX9", "ARMAÇÃO DE TESTE", "9900430 - ROLO FERRO CA60 5,00MM.26611", "KG", 4.5],
      ["ARMX8", "ARMAÇÃO SEM USO", "9900430 - ROLO FERRO CA60 5,00MM.26611", "KG", 1],
      ["AN001", "ANEL DN 600 X 750 X 70 PBJE EA2", "9900454 - AREIA", "KG", 229],
    ]);
    expect(novos).toEqual([{ codigo: "TB999", descricao: "TUBO DN 300 X 2000 X 50 PBJE PA2", full: "TB999 - TUBO DN 300 X 2000 X 50 PBJE PA2" }]);
    expect(bom["TB999 - TUBO DN 300 X 2000 X 50 PBJE PA2"]).toHaveLength(2);
    expect(bom["ARMX9 - ARMAÇÃO DE TESTE"]).toHaveLength(1);
    expect(resumo).toMatchObject({ novos: 1, atualizadas: 1, componentes: 1, foraDoCatalogo: 1 });
  });

  it("não cadastra de novo um produto que já está no catálogo", () => {
    expect(montar([["an001", "OUTRO NOME", "9900454 - AREIA", "KG", 1]]).novos).toEqual([]);
  });

  it("cria a linha de roteiro do produto novo sem horas, no setor mais comum da família", () => {
    const novo = { codigo: "TB999", descricao: "TUBO X", full: "TB999 - TUBO X" };
    const [linha] = roteiroDosNovos([novo], centroCustos.roteiro);
    expect(linha).toMatchObject({ produto: "TB999 - TUBO X", horaProduto: null, custoProducao: null });
    expect(centroCustos.roteiro.some((r) => r.produto.startsWith("TB") && r.setor === linha?.setor)).toBe(true);
    expect(roteiroDosNovos([novo], [...centroCustos.roteiro, linha!])).toEqual([]);
  });

  it("mantém as tampas cuja estrutura segue o traço", () => {
    const { bom, resumo } = montar([["TAMP031", "TAMPA", "9900454 - AREIA", "KG", 1]]);
    expect(Object.keys(bom)).toHaveLength(0);
    expect(resumo.mantidasPeloTraco).toBe(1);
  });

  it("recusa planilha sem as colunas da estrutura", () => {
    expect(lerEstruturas(aba([["Produto", "Qtd"], ["AN001", 1]]))).toBeNull();
  });
});

describe("propagação de Logística, Salários e Impostos", () => {
  it("lê a aba Logística e recalcula os totais", () => {
    const lido = lerLogistica(aba([
      [null, "LOGÍSTICA"],
      [null, null, "Fixos", null, "Variáveis"],
      [null, null, "Mão de obra ", 52804.7, "Valor Diesel (L)", 6.5],
      [null, null, "Seguro ", 4003.84, "Consumo Diesel/Km", 2.69],
      [null, null, "Pedágios", 13520.27, "Manutenção", 50467.85],
      [null, null, "IPVA", 23794.32],
      [null, null, "Serviços", 33552.17],
      [null, null, "TOTAL", 127675.3, "TOTAL", 4.6076],
      [null, null, "Km Rodados no mês", 23031.59],
    ]));
    expect(lido?.fixos).toHaveLength(5);
    expect(lido?.totalFixos).toBeCloseTo(logistica.totalFixos, 2);
    expect(lido?.custoTotalPorKm).toBeCloseTo(logistica.custoTotalPorKm, 6);
  });

  it("lê a aba Salários e calcula o salário médio", () => {
    const lido = lerSalarios(aba([
      [null, null, "Categoria", "Salário Total", "Colaboradores", "Salário Médio"],
      [null, null, "MOD", 350000, 70, 1],
      [null, null, "MOI", 81009.69, 13, 1],
      [null, null, "Obs.: texto"],
    ]), salarios.observacoes);
    expect(lido?.categorias.map((c) => c.salarioMedio)).toEqual([5000, 81009.69 / 13]);
    expect(lerSalarios(aba([["Categoria", "Salário Total", "Colaboradores"], ["MOI", 1, 1]]), [])).toBeNull();
  });

  it("lê as alíquotas por tipo de venda e mantém a Tonial quando o arquivo não a traz", () => {
    const lido = lerImpostos(aba([
      [null, null, "VENDA NORMAL"],
      [null, null, "PRODUTOS", "ICMS", "PIS", "COFINS", "IRPJ", "CSLL", "TOTAL DE TRIBUTOS"],
      [null, null, "Tampa", 0.17, 0.0065, 0.03, 0.0108, 0.012, 0.9],
      [null, null, "VENDA COM BASE REDUZIDA"],
      [null, null, "PRODUTOS", "ICMS", "PIS", "COFINS", "IRPJ", "CSLL"],
      [null, null, "TUBO", 0.12, 0.0065, 0.03, 0.0108, 0.012],
    ]), impostos.tonial);
    expect(lido?.cenarios.map((c) => c.nome)).toEqual(["VENDA NORMAL", "VENDA COM BASE REDUZIDA"]);
    expect(lido?.cenarios[0]?.itens[0]).toMatchObject({ produto: "TAMPA", total: 0.2293 });
    expect(lido?.cenarios[1]?.itens[0]?.total).toBe(0.1793);
    expect(lido?.tonial).toEqual(impostos.tonial);
    expect(lerImpostos(aba([["qualquer coisa"]]), impostos.tonial)).toBeNull();
  });

  it("lê as duas tabelas lado a lado, com cabeçalho Família, e nunca altera o Simples", () => {
    const T = [0.0065, 0.03, 0.0108, 0.012];
    const lido = lerImpostos(aba([
      [null, "VENDA NORMAL", null, null, null, null, null, null, null, "VENDA COM BASE REDUZIDA"],
      [null, "DADO DA PLANILHA", null, null, null, null, null, null, null, "DADO DA PLANILHA"],
      [null, "Família", "ICMS", "PIS", "COFINS", "IRPJ", "CSLL", "Total", null, "Família", "ICMS", "PIS", "COFINS", "IRPJ", "CSLL", "Total"],
      [null, "CONE", 0.17, ...T, 0.2293, null, "ANEL", 0.12, ...T, 0.1793],
      [null, "OUTROS ", 0, 0, 0, 0, 0, 0, null, null],
      [null, "TAMPA ", 0.17, ...T, 0.2293],
      [],
      ["Faturamento bruto dos últimos 12 meses", 1],
    ]), impostos.tonial);
    expect(lido?.cenarios.map((c) => [c.nome, c.itens.map((i) => i.produto)])).toEqual([
      ["VENDA NORMAL", ["CONE", "OUTROS", "TAMPA"]],
      ["VENDA COM BASE REDUZIDA", ["ANEL"]],
    ]);
    expect(lido?.cenarios[0]?.itens[1]?.total).toBe(0);
    expect(lido?.cenarios[1]?.itens[0]?.total).toBe(0.1793);
    expect(lido?.tonial).toEqual(impostos.tonial);
  });
});
