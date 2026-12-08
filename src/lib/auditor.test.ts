import { describe, expect, it } from "vitest";
import { acrescentarExecucao, auditar, CONFIG_PADRAO, gerarReferencia, grupoDoProduto, LIMITE_EXECUCOES, type Entrada, type Execucao, type ProdutoAuditado } from "./auditor";

function produto(codigo: string, extra: Partial<ProdutoAuditado> = {}): ProdutoAuditado {
  return {
    codigo,
    nome: `${codigo} - TUBO DN 300 X 1000 X 45 PB PA2`,
    naLista: true,
    itens: [{ item: "9900456 - CIMENTO CP IV-32", quantidade: 13, unidade: "KG", semCusto: false }],
    materiais: { Cimento: 13, Areia: 50, Brita: 37, "Aço": 1 },
    aneis: [],
    custoMP: 100,
    roteiro: { setor: "Radial", horas: 0.1, kg: 100, pintura: false },
    margem: 0.25,
    teto: 0.1,
    tipoVenda: "Venda Normal",
    outrosPercentuais: 0.45,
    custoAbsoluto: 120,
    preco: 400,
    bloqueios: [],
    correcoes: { armacaoDupla: false, armacaoEstimada: false },
    ...extra,
  };
}
function entrada(produtos: ProdutoAuditado[]): Entrada {
  return {
    produtos,
    insumos: [{ codigo: "9900456", nome: "9900456 - CIMENTO CP IV-32", custo: 100 }],
    setores: [{ nome: "Radial", horaReal: 100, horasDisponiveis: 176, eficiencia: 0.8 }],
    despesas: { taxa: 0.2, meses: [{ nome: "JAN", taxa: 0.2, faturamento: 1000 }] },
    categoriasSemImposto: [],
  };
}
const achar = (r: ReturnType<typeof auditar>, id: string) => r.resultados.find((x) => x.criterio.id === id)!;
const quatro = () => ["TB001", "TB002", "TB003", "TB004"].map((c) => produto(c));

describe("auditor", () => {
  it("agrupa as categorias pelo prefixo do código", () => {
    expect(grupoDoProduto("TB004")).toBe("Tubos");
    expect(grupoDoProduto("TBEX001")).toBe("Tubos concêntricos e excêntricos");
    expect(grupoDoProduto("TC002")).toBe("Tampas");
    expect(grupoDoProduto("TAMP045")).toBe("Tampas");
  });

  it("aprova dados consistentes", () => {
    const e = entrada(quatro());
    expect(auditar(e, CONFIG_PADRAO, gerarReferencia(e, "teste")).status).toBe("Aprovado");
  });

  it("cobra custo só dos insumos que alguma estrutura consome", () => {
    const e = entrada(quatro());
    const fora = { ...e, insumos: [...e.insumos, { codigo: "777", nome: "777 - PAPEL", custo: null }] };
    expect(achar(auditar(fora, CONFIG_PADRAO, null), "insumo-sem-custo").ocorrencias).toEqual([]);
    const usado = { ...e, insumos: [{ ...e.insumos[0]!, custo: null }] };
    expect(achar(auditar(usado, CONFIG_PADRAO, null), "insumo-sem-custo").ocorrencias.map((o) => o.alvo)).toEqual(["9900456 - CIMENTO CP IV-32"]);
  });

  it("aponta variação acima de 5% numa fonte de dados e aceita até 5%", () => {
    const e = entrada(quatro());
    const ref = gerarReferencia(e, "teste");
    const com = (custo: number) => auditar({ ...e, insumos: [{ ...e.insumos[0]!, custo }] }, CONFIG_PADRAO, ref);
    expect(achar(com(105), "insumo-variacao").situacao).toBe("ok");
    expect(achar(com(106), "insumo-variacao").situacao).toBe("falha");
    expect(achar(com(94), "insumo-variacao").situacao).toBe("falha");
  });

  it("o limite de variação é o parâmetro configurado", () => {
    const e = entrada(quatro());
    const ref = gerarReferencia(e, "teste");
    const mudou = { ...e, insumos: [{ ...e.insumos[0]!, custo: 108 }] };
    expect(achar(auditar(mudou, { criterios: {}, parametros: { variacaoMaxima: 0.1 } }, ref), "insumo-variacao").situacao).toBe("ok");
  });

  it("sem referência aprovada, os critérios de variação ficam sem referência", () => {
    expect(achar(auditar(entrada(quatro())), "preco-variacao").situacao).toBe("sem-referencia");
  });

  it("confere material repetido nas linhas diretas mesmo depois da explosão consolidar os materiais", () => {
    const lista = quatro();
    const material = lista[0]!.itens[0]!;
    lista[0] = produto("TB001", { itensDiretos: [material, material] });
    const r = achar(auditar(entrada(lista)), "estrutura-quantidade");
    expect(r.ocorrencias).toHaveLength(1);
    expect(r.ocorrencias[0]?.detalhe).toContain("repetido na estrutura");
  });

  it("aponta o produto sem um material que a categoria usa", () => {
    const lista = quatro();
    lista.push(produto("TB005", { materiais: { Cimento: 13, Areia: 50, Brita: 37 } }));
    const r = achar(auditar(entrada(lista)), "estrutura-familia-ausente");
    expect(r.ocorrencias.map((o) => o.alvo)).toEqual([lista[4]!.nome]);
  });

  it("aponta peso do roteiro diferente do concreto da estrutura acima de 5%", () => {
    const lista = quatro();
    lista[0] = produto("TB001", { roteiro: { setor: "Radial", horas: 0.1, kg: 104, pintura: false } });
    lista[1] = produto("TB002", { roteiro: { setor: "Radial", horas: 0.1, kg: 110, pintura: false } });
    expect(achar(auditar(entrada(lista)), "estrutura-peso").ocorrencias.map((o) => o.alvo)).toEqual([lista[1]!.nome]);
  });

  it("aponta desconto máximo que deixa o produto no prejuízo", () => {
    const lista = quatro();
    lista[0] = produto("TB001", { teto: 0.3, preco: 300, custoAbsoluto: 120 });
    expect(achar(auditar(entrada(lista)), "desconto-prejuizo").ocorrencias).toHaveLength(1);
  });

  it("critério desligado não é checado e falha grave reprova", () => {
    const lista = quatro();
    lista[0] = produto("TB001", { preco: null, bloqueios: ["Sem custo"] });
    expect(auditar(entrada(lista)).status).toBe("Reprovado");
    const desligado = auditar(entrada(lista), { criterios: { "preco-bloqueado": { ativo: false } }, parametros: {} });
    expect(achar(desligado, "preco-bloqueado").situacao).toBe("desligado");
  });

  it("leva a integridade dos dados para o relatório: correções da planilha são alerta e família sem imposto é falha", () => {
    const lista = quatro();
    lista[0] = produto("TB001", { correcoes: { armacaoDupla: true, armacaoEstimada: false } });
    lista[1] = produto("TB002", { correcoes: { armacaoDupla: false, armacaoEstimada: true } });
    lista[2] = produto("TB003", { itens: [{ item: "9900456 - CIMENTO CP IV-32", quantidade: 13, unidade: "KG", semCusto: false, sobrescrito: true }] });
    const r = auditar({ ...entrada(lista), categoriasSemImposto: ["TAMPA"] });
    expect(achar(r, "integridade-armacao-dupla").situacao).toBe("alerta");
    expect(achar(r, "integridade-armacao-dupla").ocorrencias).toHaveLength(1);
    expect(achar(r, "integridade-armacao-sem-custo").situacao).toBe("alerta");
    expect(achar(r, "integridade-custo-digitado").ocorrencias).toHaveLength(1);
    expect(achar(r, "integridade-categoria-sem-imposto").situacao).toBe("falha");
    expect(achar(r, "integridade-categoria-sem-imposto").ocorrencias[0]?.alvo).toBe("TAMPA");
    expect(r.status).toBe("Reprovado");

    const limpo = auditar(entrada(quatro()));
    for (const id of ["integridade-armacao-dupla", "integridade-armacao-sem-custo", "integridade-custo-digitado", "integridade-categoria-sem-imposto"])
      expect(achar(limpo, id).situacao).toBe("ok");
  });
});

describe("execuções do auditor", () => {
  const exec = (em: string, origem: Execucao["origem"]): Execucao => ({ em, por: "a@b", status: "Reprovado", falhas: 2, alertas: 11, ...(origem ? { origem } : {}) });

  it("a auditoria manual sempre entra no histórico, mesmo com o resultado igual ao anterior", () => {
    const antes = [exec("2026-12-08T10:00:00Z", "automática")];
    const depois = acrescentarExecucao(antes, exec("2026-12-08T11:00:00Z", "manual"));
    expect(depois).toHaveLength(2);
    expect(depois[0]?.origem).toBe("manual");
    expect(depois[1]).toEqual(antes[0]);
  });

  it("guarda só as últimas execuções", () => {
    let h: Execucao[] = [];
    for (let i = 0; i < LIMITE_EXECUCOES + 5; i++) h = acrescentarExecucao(h, exec(`e${i}`, "manual"));
    expect(h).toHaveLength(LIMITE_EXECUCOES);
    expect(h[0]?.em).toBe(`e${LIMITE_EXECUCOES + 4}`);
  });
});
