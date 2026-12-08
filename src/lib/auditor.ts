/**
 * Auditor de consistência: regras fixas que rodam sobre os dados vigentes a cada
 * alteração. Função pura — recebe os dados já calculados (`Entrada`), a
 * configuração editável e a referência aprovada, e devolve o relatório.
 */
import { dnDoProduto } from "./anel-junta";

/* ----------------------------- Categorias ----------------------------- */

export type Familia =
  | "Cimento"
  | "Areia"
  | "Brita"
  | "Aço"
  | "Espaçador"
  | "Anel de borracha"
  | "Impermeabilizante"
  | "Outros";

const FAMILIAS: [string, Familia][] = [
  ["ANEL DE BORRACHA", "Anel de borracha"],
  ["CIMENTO", "Cimento"],
  ["AREIA", "Areia"],
  ["BRITA", "Brita"],
  ["FERRO", "Aço"],
  ["TELA", "Aço"],
  ["TRELICA", "Aço"],
  ["ESPACADOR", "Espaçador"],
  ["HIDROASFALTO", "Impermeabilizante"],
];

export function familiaDoMaterial(item: string): Familia {
  const d = item.toUpperCase();
  for (const [chave, familia] of FAMILIAS) if (d.includes(chave)) return familia;
  return "Outros";
}

/** Categorias de produto comparáveis entre si, pelo prefixo do código. */
export const GRUPOS: { nome: string; prefixos: string[] }[] = [
  { nome: "Anéis", prefixos: ["AN"] },
  { nome: "Tubos", prefixos: ["TB"] },
  { nome: "Tubos concêntricos e excêntricos", prefixos: ["TBCN", "TBEX"] },
  { nome: "Tampas", prefixos: ["TAMP", "TC"] },
  { nome: "Galerias", prefixos: ["GAL", "PRD"] },
  { nome: "Caixas", prefixos: ["CI", "CICT", "CQ"] },
  { nome: "Lajes", prefixos: ["LJE", "LJEX"] },
  { nome: "Gradis e muros", prefixos: ["GRAM", "GRAP", "GRAPV", "MUR"] },
  { nome: "Drenagem e meio-fio", prefixos: ["BL", "GRE", "MF"] },
];

export function grupoDoProduto(codigo: string): string {
  const prefixo = /^[A-Z]+/.exec(codigo.toUpperCase())?.[0] ?? "";
  return GRUPOS.find((g) => g.prefixos.includes(prefixo))?.nome ?? "Outros";
}

/* ------------------------------ Entrada ------------------------------- */

export type ProdutoAuditado = {
  codigo: string;
  nome: string;
  /** Aparece na lista da Precificação. */
  naLista: boolean;
  itens: { item: string; quantidade: number | null; unidade: string | null; semCusto: boolean; /** Custo total digitado diferente de quantidade × custo unitário. */ sobrescrito?: boolean }[];
  /** Linhas antes da explosão, para detectar duplicidades e quantidades digitadas na origem. */
  itensDiretos?: ProdutoAuditado["itens"];
  /** Quantidade por família de material, já abrindo os semiacabados. */
  materiais: Partial<Record<Familia, number>>;
  /** DN dos anéis de borracha da estrutura (semiacabados abertos). */
  aneis: number[];
  custoMP: number | null;
  roteiro: { setor: string | null; horas: number | null; kg: number | null; pintura: boolean } | null;
  margem: number;
  teto: number;
  tipoVenda: string | null;
  /** Despesas + impostos + comissão + inadimplência (sem a margem). */
  outrosPercentuais: number | null;
  custoAbsoluto: number;
  preco: number | null;
  bloqueios: string[];
  /** Correções que o sistema aplica sozinho sobre o que veio da planilha. */
  correcoes: { armacaoDupla: boolean; armacaoEstimada: boolean };
};

export type Entrada = {
  produtos: ProdutoAuditado[];
  insumos: { codigo: string; nome: string; custo: number | null }[];
  setores: { nome: string; horaReal: number | null; horasDisponiveis: number | null; eficiencia: number | null }[];
  despesas: { taxa: number | null; meses: { nome: string; taxa: number | null; faturamento: number | null }[] };
  /** Famílias de produto que não aparecem nos cenários da aba Impostos. */
  categoriasSemImposto: string[];
};

/* ---------------------------- Configuração ---------------------------- */

export type Parametros = {
  variacaoMaxima: number;
  toleranciaPeso: number;
  desvioTraco: number;
  fatorDiscrepancia: number;
  presencaFamilia: number;
  desvioMensal: number;
  margemMinima: number;
  margemMaxima: number;
  somaMaxima: number;
  despesasMinima: number;
  despesasMaxima: number;
};

export const PARAMETROS_PADRAO: Parametros = {
  variacaoMaxima: 0.05,
  toleranciaPeso: 0.05,
  desvioTraco: 0.15,
  fatorDiscrepancia: 3,
  presencaFamilia: 0.8,
  desvioMensal: 0.25,
  margemMinima: 0.15,
  margemMaxima: 0.4,
  somaMaxima: 0.85,
  despesasMinima: 0.1,
  despesasMaxima: 0.35,
};

export const PARAMETROS_INFO: { chave: keyof Parametros; nome: string; ajuda: string; tipo: "pct" | "fator" }[] = [
  { chave: "variacaoMaxima", nome: "Variação máxima de uma fonte de dados", ajuda: "Quanto um custo de insumo, custo por hora, taxa de despesas, matéria-prima ou preço pode mudar em relação à referência aprovada.", tipo: "pct" },
  { chave: "toleranciaPeso", nome: "Diferença de peso aceita", ajuda: "Diferença entre o peso do roteiro e o concreto da estrutura do produto.", tipo: "pct" },
  { chave: "desvioTraco", nome: "Desvio do teor de cimento na categoria", ajuda: "Quanto o teor de cimento de um produto pode se afastar do padrão da categoria.", tipo: "pct" },
  { chave: "fatorDiscrepancia", nome: "Fator de discrepância na categoria", ajuda: "Um produto é apontado quando aço, horas ou preço por kg ficam esse número de vezes acima ou abaixo do padrão da categoria.", tipo: "fator" },
  { chave: "presencaFamilia", nome: "Presença mínima de um material na categoria", ajuda: "Se pelo menos essa parte da categoria usa um material, quem não usa é apontado.", tipo: "pct" },
  { chave: "desvioMensal", nome: "Desvio do mês em relação à média de despesas", ajuda: "Quanto o percentual de despesas de um mês pode se afastar da média dos meses.", tipo: "pct" },
  { chave: "margemMinima", nome: "Margem mínima", ajuda: "Margens abaixo disso são apontadas.", tipo: "pct" },
  { chave: "margemMaxima", nome: "Margem máxima", ajuda: "Margens acima disso são apontadas.", tipo: "pct" },
  { chave: "somaMaxima", nome: "Soma máxima dos percentuais", ajuda: "Despesas + impostos + comissão + inadimplência + margem. Perto de 100% o preço dispara.", tipo: "pct" },
  { chave: "despesasMinima", nome: "Taxa de despesas mínima plausível", ajuda: "Abaixo disso a taxa de despesas é apontada.", tipo: "pct" },
  { chave: "despesasMaxima", nome: "Taxa de despesas máxima plausível", ajuda: "Acima disso a taxa de despesas é apontada.", tipo: "pct" },
];

export type Config = {
  criterios: Record<string, { ativo: boolean }>;
  parametros: Partial<Parametros>;
};
export const CONFIG_PADRAO: Config = { criterios: {}, parametros: {} };

export function parametrosDe(config: Config): Parametros {
  const p = { ...PARAMETROS_PADRAO };
  for (const info of PARAMETROS_INFO) {
    const v = config.parametros[info.chave];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) p[info.chave] = v;
  }
  return p;
}

export function lerConfig(payload: unknown): Config {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return CONFIG_PADRAO;
  const bruto = payload as { criterios?: unknown; parametros?: unknown };
  const criterios: Config["criterios"] = {};
  if (bruto.criterios && typeof bruto.criterios === "object") {
    for (const [id, v] of Object.entries(bruto.criterios as Record<string, unknown>)) {
      if (v && typeof v === "object" && typeof (v as { ativo?: unknown }).ativo === "boolean")
        criterios[id] = { ativo: (v as { ativo: boolean }).ativo };
    }
  }
  const parametros: Partial<Parametros> = {};
  if (bruto.parametros && typeof bruto.parametros === "object") {
    for (const info of PARAMETROS_INFO) {
      const v = (bruto.parametros as Record<string, unknown>)[info.chave];
      if (typeof v === "number" && Number.isFinite(v) && v > 0) parametros[info.chave] = v;
    }
  }
  return { criterios, parametros };
}

/* ----------------------------- Referência ----------------------------- */

/** Fotografia aprovada dos números, contra a qual as variações são medidas. */
export type Referencia = {
  em: string;
  por: string;
  insumos: Record<string, number>;
  setores: Record<string, number>;
  taxaDespesas: number | null;
  mp: Record<string, number>;
  precos: Record<string, number>;
};

export function gerarReferencia(e: Entrada, por: string, em = new Date().toISOString()): Referencia {
  const numeros = <T,>(lista: T[], chave: (x: T) => string, valor: (x: T) => number | null) =>
    Object.fromEntries(lista.flatMap((x) => { const v = valor(x); return v === null ? [] : [[chave(x), v] as const]; }));
  return {
    em,
    por,
    insumos: numeros(e.insumos, (i) => i.codigo, (i) => i.custo),
    setores: numeros(e.setores, (s) => s.nome, (s) => s.horaReal),
    taxaDespesas: e.despesas.taxa,
    mp: numeros(e.produtos, (p) => p.codigo, (p) => p.custoMP),
    precos: numeros(e.produtos, (p) => p.codigo, (p) => p.preco),
  };
}

export function lerReferencia(payload: unknown): Referencia | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const r = payload as Partial<Referencia>;
  if (typeof r.em !== "string" || !r.insumos || !r.setores || !r.mp || !r.precos) return null;
  return { em: r.em, por: typeof r.por === "string" ? r.por : "—", insumos: r.insumos, setores: r.setores, taxaDespesas: typeof r.taxaDespesas === "number" ? r.taxaDespesas : null, mp: r.mp, precos: r.precos };
}

/* ------------------------------ Critérios ----------------------------- */

export type Severidade = "CRÍTICO" | "ALTO" | "MÉDIO" | "BAIXO";
export type Area = "Integridade dos dados" | "Estruturas por categoria" | "Insumos" | "Centro de custos" | "Despesas" | "Preço e condições";
export const AREAS: Area[] = ["Integridade dos dados", "Estruturas por categoria", "Insumos", "Centro de custos", "Despesas", "Preço e condições"];

export type Ocorrencia = { alvo: string; detalhe: string };
type Contexto = { e: Entrada; p: Parametros; ref: Referencia | null; grupos: Map<string, ProdutoAuditado[]> };
export type Criterio = {
  id: string;
  area: Area;
  nome: string;
  descricao: string;
  severidade: Severidade;
  /** Usa a referência aprovada; sem ela o critério fica "sem referência". */
  usaReferencia?: boolean;
  checar: (c: Contexto) => Ocorrencia[];
};

const pc = (v: number, casas = 1) => `${(v * 100).toFixed(casas).replace(".", ",")}%`;
const nu = (v: number, casas = 2) => v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
const rs = (v: number) => `R$ ${nu(v)}`;

export function mediana(valores: number[]): number | null {
  if (!valores.length) return null;
  const o = [...valores].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
}

/** Variação relativa; `null` quando não há base de comparação. */
export function variacao(atual: number | null | undefined, anterior: number | null | undefined): number | null {
  if (typeof atual !== "number" || typeof anterior !== "number" || anterior === 0) return null;
  return atual / anterior - 1;
}
const variou = (v: number | null, limite: number) => v !== null && Math.abs(v) > limite + 1e-9;

export const concreto = (p: ProdutoAuditado) => (p.materiais.Cimento ?? 0) + (p.materiais.Areia ?? 0) + (p.materiais.Brita ?? 0);
const teorCimento = (p: ProdutoAuditado) => (concreto(p) > 0 && p.materiais.Cimento ? p.materiais.Cimento / concreto(p) : null);
const taxaAco = (p: ProdutoAuditado) => (concreto(p) > 0 && p.materiais["Aço"] ? p.materiais["Aço"] / concreto(p) : null);
const horasPorKg = (p: ProdutoAuditado) => (p.roteiro?.horas && p.roteiro.kg ? p.roteiro.horas / p.roteiro.kg : null);
const precoPorKg = (p: ProdutoAuditado) => (p.preco && p.roteiro?.kg ? p.preco / p.roteiro.kg : null);
const MINIMO_GRUPO = 4;
const DN_SEM_ANEL = [700, 900];

/** Produtos cuja medida foge do padrão (mediana) da categoria por um fator. */
function discrepantes(c: Contexto, medida: (p: ProdutoAuditado) => number | null, rotulo: (v: number) => string): Ocorrencia[] {
  const saida: Ocorrencia[] = [];
  for (const [grupo, lista] of c.grupos) {
    const validos = lista.flatMap((p) => { const v = medida(p); return v === null ? [] : [{ p, v }]; });
    const med = mediana(validos.map((x) => x.v));
    if (validos.length < MINIMO_GRUPO || !med) continue;
    for (const { p, v } of validos) {
      if (v > med * c.p.fatorDiscrepancia || v < med / c.p.fatorDiscrepancia)
        saida.push({ alvo: p.nome, detalhe: `${rotulo(v)} contra ${rotulo(med)} no padrão de ${grupo} (${nu(v / med, 1)}×)` });
    }
  }
  return saida;
}

function variacoes<T>(lista: T[], nome: (x: T) => string, atual: (x: T) => number | null, anterior: (x: T) => number | undefined, limite: number, fmt: (v: number) => string): Ocorrencia[] {
  return lista.flatMap((x) => {
    const a = atual(x);
    const b = anterior(x);
    const v = variacao(a, b);
    return variou(v, limite) ? [{ alvo: nome(x), detalhe: `de ${fmt(b!)} para ${fmt(a!)} (${v! > 0 ? "+" : ""}${pc(v!)})` }] : [];
  });
}

export const CRITERIOS: Criterio[] = [
  /* --- Integridade dos dados (o que a planilha não consegue vigiar) --- */
  {
    id: "integridade-armacao-dupla", area: "Integridade dos dados", severidade: "BAIXO",
    nome: "Custo de armação multiplicado duas vezes pelas horas",
    descricao: "Herança da planilha. O sistema já calcula armação = horas × custo por hora, uma única vez; a lista mostra onde essa correção atua.",
    checar: ({ e }) => e.produtos.filter((p) => p.correcoes.armacaoDupla).map((p) => ({ alvo: p.nome, detalhe: "Armação recalculada pelo sistema (horas × custo por hora)" })),
  },
  {
    id: "integridade-armacao-sem-custo", area: "Integridade dos dados", severidade: "MÉDIO",
    nome: "Horas de armação lançadas sem custo de armação",
    descricao: "O sistema aplica o custo por hora do setor de armação a essas horas. A engenharia precisa validar as horas lançadas.",
    checar: ({ e }) => e.produtos.filter((p) => p.correcoes.armacaoEstimada).map((p) => ({ alvo: p.nome, detalhe: "Custo de armação estimado pela taxa do setor" })),
  },
  {
    id: "integridade-custo-digitado", area: "Integridade dos dados", severidade: "BAIXO",
    nome: "Custo total de componente digitado por cima da fórmula",
    descricao: "O custo digitado não acompanha o preço do insumo. O sistema usa quantidade × custo unitário; a lista mostra onde os dois diferem.",
    checar: ({ e }) => e.produtos.flatMap((p) => (p.itensDiretos ?? p.itens).filter((i) => i.sobrescrito).map((i) => ({ alvo: p.nome, detalhe: `${i.item}: custo digitado diferente de quantidade × custo unitário` }))),
  },
  {
    id: "integridade-categoria-sem-imposto", area: "Integridade dos dados", severidade: "ALTO",
    nome: "Família de produto sem regra de imposto cadastrada",
    descricao: "Toda família de produto precisa constar nos cenários da aba Impostos; sem isso o cenário de venda usa uma alíquota aproximada.",
    checar: ({ e }) => e.categoriasSemImposto.map((c) => ({ alvo: c, detalhe: "Não consta nos cenários de venda da aba Impostos" })),
  },

  /* --- Estruturas por categoria --- */
  {
    id: "estrutura-ausente", area: "Estruturas por categoria", severidade: "CRÍTICO",
    nome: "Produto sem estrutura",
    descricao: "Todo produto precisa ter a lista de materiais cadastrada.",
    checar: ({ e }) => e.produtos.filter((p) => !p.itens.length).map((p) => ({ alvo: p.nome, detalhe: "Nenhum material na estrutura" })),
  },
  {
    id: "estrutura-item-sem-custo", area: "Estruturas por categoria", severidade: "ALTO",
    nome: "Material da estrutura sem custo",
    descricao: "Cada material usado numa estrutura precisa estar cadastrado em Insumos com custo maior que zero.",
    checar: ({ e }) => e.produtos.flatMap((p) => p.itens.filter((i) => i.semCusto).map((i) => ({ alvo: p.nome, detalhe: `${i.item} sem custo` }))),
  },
  {
    id: "estrutura-quantidade", area: "Estruturas por categoria", severidade: "ALTO",
    nome: "Quantidade inválida ou material repetido",
    descricao: "Nenhum material pode ter quantidade vazia, zero ou negativa, nem aparecer duas vezes na mesma estrutura.",
    checar: ({ e }) => e.produtos.flatMap((p) => {
      const vistos = new Set<string>();
      return (p.itensDiretos ?? p.itens).flatMap((i) => {
        const o: Ocorrencia[] = [];
        if (typeof i.quantidade !== "number" || !(i.quantidade > 0)) o.push({ alvo: p.nome, detalhe: `${i.item} com quantidade ${i.quantidade ?? "vazia"}` });
        if (vistos.has(i.item)) o.push({ alvo: p.nome, detalhe: `${i.item} repetido na estrutura` });
        vistos.add(i.item);
        return o;
      });
    }),
  },
  {
    id: "estrutura-unidade", area: "Estruturas por categoria", severidade: "MÉDIO",
    nome: "Mesmo material com unidades diferentes",
    descricao: "Um material deve usar sempre a mesma unidade (KG ou UN) em todas as estruturas.",
    checar: ({ e }) => {
      const mapa = new Map<string, Set<string>>();
      for (const p of e.produtos) for (const i of p.itens) if (i.unidade) mapa.set(i.item, (mapa.get(i.item) ?? new Set()).add(i.unidade));
      return [...mapa].filter(([, u]) => u.size > 1).map(([item, u]) => ({ alvo: item, detalhe: `Unidades usadas: ${[...u].join(", ")}` }));
    },
  },
  {
    id: "estrutura-familia-ausente", area: "Estruturas por categoria", severidade: "MÉDIO",
    nome: "Material que a categoria usa e o produto não",
    descricao: "Se quase toda a categoria leva cimento, areia, brita ou aço, o produto que não leva é apontado.",
    checar: ({ grupos, p: par }) => {
      const saida: Ocorrencia[] = [];
      for (const [grupo, lista] of grupos) {
        const comEstrutura = lista.filter((p) => p.itens.length);
        if (comEstrutura.length < MINIMO_GRUPO) continue;
        for (const familia of ["Cimento", "Areia", "Brita", "Aço"] as Familia[]) {
          const usam = comEstrutura.filter((p) => (p.materiais[familia] ?? 0) > 0).length / comEstrutura.length;
          if (usam < par.presencaFamilia) continue;
          for (const p of comEstrutura) if (!((p.materiais[familia] ?? 0) > 0)) saida.push({ alvo: p.nome, detalhe: `Sem ${familia.toLowerCase()}; ${pc(usam, 0)} de ${grupo} usam` });
        }
      }
      return saida;
    },
  },
  {
    id: "estrutura-traco", area: "Estruturas por categoria", severidade: "MÉDIO",
    nome: "Teor de cimento fora do padrão da categoria",
    descricao: "Compara cimento ÷ (cimento + areia + brita) de cada produto com o padrão da sua categoria.",
    checar: ({ grupos, p: par }) => {
      const saida: Ocorrencia[] = [];
      for (const [grupo, lista] of grupos) {
        const validos = lista.flatMap((p) => { const v = teorCimento(p); return v === null ? [] : [{ p, v }]; });
        const med = mediana(validos.map((x) => x.v));
        if (validos.length < MINIMO_GRUPO || !med) continue;
        for (const { p, v } of validos) if (variou(v / med - 1, par.desvioTraco)) saida.push({ alvo: p.nome, detalhe: `${pc(v)} de cimento contra ${pc(med)} no padrão de ${grupo}` });
      }
      return saida;
    },
  },
  {
    id: "estrutura-aco", area: "Estruturas por categoria", severidade: "MÉDIO",
    nome: "Aço por kg de concreto fora do padrão da categoria",
    descricao: "Compara o aço por kg de concreto de cada produto com o padrão da sua categoria.",
    checar: (c) => discrepantes(c, taxaAco, (v) => `${nu(v * 1000, 1)} g de aço por kg`),
  },
  {
    id: "estrutura-peso", area: "Estruturas por categoria", severidade: "ALTO",
    nome: "Peso do roteiro diferente do concreto da estrutura",
    descricao: "O peso usado no Centro de Custos (custo da central) deve bater com cimento + areia + brita da estrutura.",
    checar: ({ e, p: par }) => e.produtos.flatMap((p) => {
      const kg = p.roteiro?.kg;
      const c = concreto(p);
      if (typeof kg !== "number" || !(c > 0)) return [];
      return variou(kg / c - 1, par.toleranciaPeso) ? [{ alvo: p.nome, detalhe: `Roteiro ${nu(kg, 1)} kg × estrutura ${nu(c, 1)} kg` }] : [];
    }),
  },
  {
    id: "estrutura-anel-junta", area: "Estruturas por categoria", severidade: "ALTO",
    nome: "PBJE EA2 sem anel de borracha do mesmo DN",
    descricao: "Todo produto PBJE EA2 leva 1 anel de borracha do seu DN (DN 700 e 900 ficam de fora).",
    checar: ({ e }) => e.produtos.flatMap((p) => {
      const dn = dnDoProduto(p.nome);
      if (!p.itens.length || !/PBJE EA2\b/.test(p.nome) || dn === null || DN_SEM_ANEL.includes(dn)) return [];
      return p.aneis.includes(dn) ? [] : [{ alvo: p.nome, detalhe: `Falta o anel de borracha ${dn}` }];
    }),
  },
  {
    id: "estrutura-impermeabilizado", area: "Estruturas por categoria", severidade: "MÉDIO",
    nome: "Impermeabilizado sem impermeabilizante ou sem pintura",
    descricao: "Produto impermeabilizado precisa ter o impermeabilizante na estrutura e a pintura marcada no roteiro — e só ele.",
    checar: ({ e }) => e.produtos.flatMap((p) => {
      if (!p.itens.length) return [];
      const nome = /IMPERMEABILIZAD/.test(p.nome.toUpperCase());
      const material = (p.materiais.Impermeabilizante ?? 0) > 0;
      const o: Ocorrencia[] = [];
      if (nome && !material) o.push({ alvo: p.nome, detalhe: "Sem impermeabilizante na estrutura" });
      if (nome && p.roteiro && !p.roteiro.pintura) o.push({ alvo: p.nome, detalhe: "Pintura não marcada no roteiro" });
      if (!nome && material) o.push({ alvo: p.nome, detalhe: "Tem impermeabilizante, mas o nome não indica" });
      if (!nome && p.roteiro?.pintura) o.push({ alvo: p.nome, detalhe: "Pintura marcada, mas o produto não é impermeabilizado" });
      return o;
    }),
  },

  /* --- Insumos --- */
  {
    id: "insumo-sem-custo", area: "Insumos", severidade: "MÉDIO",
    nome: "Insumo sem custo",
    descricao: "Todo insumo consumido por alguma estrutura precisa ter custo unitário maior que zero. Insumo fora das estruturas não é cobrado aqui.",
    checar: ({ e }) => {
      const cod = (rotulo: string) => rotulo.split(" - ")[0]!.trim().toUpperCase();
      const consumidos = new Set(e.produtos.flatMap((p) => p.itens.map((i) => cod(i.item))));
      return e.insumos
        .filter((i) => consumidos.has(i.codigo.trim().toUpperCase()) && !(typeof i.custo === "number" && i.custo > 0))
        .map((i) => ({ alvo: i.nome, detalhe: "Custo unitário vazio ou zero" }));
    },
  },
  {
    id: "insumo-duplicado", area: "Insumos", severidade: "ALTO",
    nome: "Insumo com código repetido",
    descricao: "Cada código de insumo deve aparecer uma única vez.",
    checar: ({ e }) => {
      const cont = new Map<string, number>();
      for (const i of e.insumos) cont.set(i.codigo, (cont.get(i.codigo) ?? 0) + 1);
      return [...cont].filter(([, n]) => n > 1).map(([codigo, n]) => ({ alvo: codigo, detalhe: `${n} cadastros com o mesmo código` }));
    },
  },
  {
    id: "insumo-sem-uso", area: "Insumos", severidade: "BAIXO",
    nome: "Insumo que nenhuma estrutura usa",
    descricao: "Insumo cadastrado que não aparece em nenhuma estrutura — pode ser cadastro antigo ou estrutura incompleta.",
    checar: ({ e }) => {
      const usados = new Set(e.produtos.flatMap((p) => p.itens.map((i) => i.item)));
      return e.insumos.filter((i) => !usados.has(i.nome)).map((i) => ({ alvo: i.nome, detalhe: "Sem uso em estruturas" }));
    },
  },
  {
    id: "insumo-variacao", area: "Insumos", severidade: "ALTO", usaReferencia: true,
    nome: "Custo de insumo variou além do limite",
    descricao: "Compara o custo de cada insumo com a referência aprovada.",
    checar: ({ e, ref, p }) => variacoes(e.insumos, (i) => i.nome, (i) => i.custo, (i) => ref!.insumos[i.codigo], p.variacaoMaxima, rs),
  },

  /* --- Centro de custos --- */
  {
    id: "roteiro-incompleto", area: "Centro de custos", severidade: "ALTO",
    nome: "Produto sem roteiro, setor ou horas",
    descricao: "Todo produto precisa de um setor e das horas de produção para ter custo de produção.",
    checar: ({ e }) => e.produtos.flatMap((p) => {
      if (!p.roteiro) return [{ alvo: p.nome, detalhe: "Sem roteiro" }];
      if (!p.roteiro.setor) return [{ alvo: p.nome, detalhe: "Sem setor" }];
      if (!(typeof p.roteiro.horas === "number" && p.roteiro.horas > 0)) return [{ alvo: p.nome, detalhe: "Sem horas de produção" }];
      return [];
    }),
  },
  {
    id: "setor-invalido", area: "Centro de custos", severidade: "CRÍTICO",
    nome: "Setor sem custo por hora válido",
    descricao: "Cada setor precisa de horas disponíveis, eficiência entre 0 e 100% e custo por hora calculado.",
    checar: ({ e }) => e.setores.flatMap((s) => {
      if (s.horaReal === null) return [{ alvo: s.nome, detalhe: "Custo por hora indisponível" }];
      if (!(typeof s.horasDisponiveis === "number" && s.horasDisponiveis > 0)) return [{ alvo: s.nome, detalhe: "Horas disponíveis vazias ou zero" }];
      if (!(typeof s.eficiencia === "number" && s.eficiencia > 0 && s.eficiencia <= 1)) return [{ alvo: s.nome, detalhe: "Eficiência fora de 0 a 100%" }];
      return [];
    }),
  },
  {
    id: "roteiro-horas", area: "Centro de custos", severidade: "MÉDIO",
    nome: "Horas por kg fora do padrão da categoria",
    descricao: "Compara as horas de produção por kg de cada produto com o padrão da sua categoria.",
    checar: (c) => discrepantes(c, horasPorKg, (v) => `${nu(v * 1000, 2)} h por tonelada`),
  },
  {
    id: "setor-variacao", area: "Centro de custos", severidade: "ALTO", usaReferencia: true,
    nome: "Custo por hora do setor variou além do limite",
    descricao: "Compara o custo por hora de cada setor com a referência aprovada.",
    checar: ({ e, ref, p }) => variacoes(e.setores, (s) => s.nome, (s) => s.horaReal, (s) => ref!.setores[s.nome], p.variacaoMaxima, rs),
  },

  /* --- Despesas --- */
  {
    id: "despesas-mes-incompleto", area: "Despesas", severidade: "ALTO",
    nome: "Mês sem faturamento",
    descricao: "Mês cadastrado sem faturamento não entra na taxa de despesas.",
    checar: ({ e }) => e.despesas.meses.filter((m) => !(typeof m.faturamento === "number" && m.faturamento > 0)).map((m) => ({ alvo: m.nome, detalhe: "Faturamento vazio ou zero" })),
  },
  {
    id: "despesas-mes-desvio", area: "Despesas", severidade: "MÉDIO",
    nome: "Mês com percentual de despesas fora da média",
    descricao: "Aponta o mês cujo percentual de despesas se afasta da média dos meses — costuma indicar lançamento errado ou faltando.",
    checar: ({ e, p }) => {
      const taxas = e.despesas.meses.flatMap((m) => (m.taxa === null ? [] : [m.taxa]));
      if (taxas.length < 3) return [];
      const media = taxas.reduce((a, b) => a + b, 0) / taxas.length;
      return e.despesas.meses.flatMap((m) => (m.taxa !== null && variou(m.taxa / media - 1, p.desvioMensal) ? [{ alvo: m.nome, detalhe: `${pc(m.taxa)} contra média de ${pc(media)}` }] : []));
    },
  },
  {
    id: "despesas-faixa", area: "Despesas", severidade: "ALTO",
    nome: "Taxa de despesas fora da faixa plausível",
    descricao: "A taxa de despesas usada no preço deve ficar entre o mínimo e o máximo definidos.",
    checar: ({ e, p }) => {
      const t = e.despesas.taxa;
      if (t === null) return [{ alvo: "Taxa de despesas", detalhe: "Não foi possível calcular" }];
      return t < p.despesasMinima || t > p.despesasMaxima ? [{ alvo: "Taxa de despesas", detalhe: `${pc(t, 2)} fora de ${pc(p.despesasMinima, 0)} a ${pc(p.despesasMaxima, 0)}` }] : [];
    },
  },
  {
    id: "despesas-variacao", area: "Despesas", severidade: "ALTO", usaReferencia: true,
    nome: "Taxa de despesas variou além do limite",
    descricao: "Compara a taxa de despesas com a referência aprovada.",
    checar: ({ e, ref, p }) => variacoes([e.despesas], () => "Taxa de despesas", (d) => d.taxa, () => ref!.taxaDespesas ?? undefined, p.variacaoMaxima, (v) => pc(v, 2)),
  },

  /* --- Preço e condições --- */
  {
    id: "preco-bloqueado", area: "Preço e condições", severidade: "CRÍTICO",
    nome: "Produto da Precificação sem preço",
    descricao: "Todo produto que aparece para o vendedor precisa fechar preço.",
    checar: ({ e }) => e.produtos.filter((p) => p.naLista && p.preco === null).map((p) => ({ alvo: p.nome, detalhe: p.bloqueios[0] ?? "Preço bloqueado" })),
  },
  {
    id: "tipo-venda-ausente", area: "Preço e condições", severidade: "MÉDIO",
    nome: "Produto sem tipo de venda registrado",
    descricao: "O tipo de venda define o imposto; sem ele o sistema escolhe pela categoria.",
    checar: ({ e }) => e.produtos.filter((p) => p.naLista && !p.tipoVenda).map((p) => ({ alvo: p.nome, detalhe: "Tipo de venda não registrado" })),
  },
  {
    id: "margem-faixa", area: "Preço e condições", severidade: "MÉDIO",
    nome: "Margem fora da faixa",
    descricao: "A margem de cada produto deve ficar entre a mínima e a máxima definidas.",
    checar: ({ e, p }) => e.produtos.filter((x) => x.naLista && (x.margem < p.margemMinima - 1e-9 || x.margem > p.margemMaxima + 1e-9)).map((x) => ({ alvo: x.nome, detalhe: `Margem de ${pc(x.margem, 0)}` })),
  },
  {
    id: "soma-percentuais", area: "Preço e condições", severidade: "ALTO",
    nome: "Soma dos percentuais alta demais",
    descricao: "Despesas + impostos + comissão + inadimplência + margem perto de 100% faz o preço disparar.",
    checar: ({ e, p }) => e.produtos.flatMap((x) => {
      if (!x.naLista || x.outrosPercentuais === null) return [];
      const soma = x.outrosPercentuais + x.margem;
      return soma > p.somaMaxima ? [{ alvo: x.nome, detalhe: `Soma de ${pc(soma)}` }] : [];
    }),
  },
  {
    id: "desconto-prejuizo", area: "Preço e condições", severidade: "ALTO",
    nome: "Desconto máximo deixa o produto no prejuízo",
    descricao: "Com o teto de desconto aplicado, o preço ainda precisa cobrir custos, despesas, impostos, comissão e inadimplência.",
    checar: ({ e }) => e.produtos.flatMap((x) => {
      if (!x.naLista || x.preco === null || x.outrosPercentuais === null) return [];
      const sobra = x.preco * (1 - x.teto) * (1 - x.outrosPercentuais) - x.custoAbsoluto;
      return sobra < -0.005 ? [{ alvo: x.nome, detalhe: `Com ${pc(x.teto, 0)} de desconto faltam ${rs(-sobra)} por peça` }] : [];
    }),
  },
  {
    id: "preco-por-kg", area: "Preço e condições", severidade: "MÉDIO",
    nome: "Preço por kg fora do padrão da categoria",
    descricao: "Compara o preço por kg de cada produto com o padrão da sua categoria.",
    checar: (c) => discrepantes(c, precoPorKg, (v) => `${rs(v)} por kg`),
  },
  {
    id: "mp-variacao", area: "Preço e condições", severidade: "ALTO", usaReferencia: true,
    nome: "Matéria-prima do produto variou além do limite",
    descricao: "Compara o custo de matéria-prima de cada produto com a referência aprovada.",
    checar: ({ e, ref, p }) => variacoes(e.produtos, (x) => x.nome, (x) => x.custoMP, (x) => ref!.mp[x.codigo], p.variacaoMaxima, rs),
  },
  {
    id: "preco-variacao", area: "Preço e condições", severidade: "ALTO", usaReferencia: true,
    nome: "Preço final variou além do limite",
    descricao: "Compara o preço final de cada produto com a referência aprovada.",
    checar: ({ e, ref, p }) => variacoes(e.produtos, (x) => x.nome, (x) => x.preco, (x) => ref!.precos[x.codigo], p.variacaoMaxima, rs),
  },
];

/* ------------------------------ Relatório ----------------------------- */

export type SituacaoCriterio = "ok" | "alerta" | "falha" | "desligado" | "sem-referencia";
export type ResultadoCriterio = {
  criterio: Criterio;
  situacao: SituacaoCriterio;
  ocorrencias: Ocorrencia[];
};
export type StatusGeral = "Aprovado" | "Com ressalvas" | "Reprovado";
export type ResumoGrupo = {
  nome: string;
  prefixos: string[];
  produtos: number;
  teorCimento: number | null;
  acoPorKg: number | null;
  familias: Familia[];
};
export type Relatorio = {
  status: StatusGeral;
  resultados: ResultadoCriterio[];
  falhas: number;
  alertas: number;
  ativos: number;
  grupos: ResumoGrupo[];
  assinatura: string;
};

export const criterioAtivo = (config: Config, id: string) => config.criterios[id]?.ativo ?? true;

export function auditar(e: Entrada, config: Config = CONFIG_PADRAO, ref: Referencia | null = null): Relatorio {
  const grupos = new Map<string, ProdutoAuditado[]>();
  for (const p of e.produtos) {
    const g = grupoDoProduto(p.codigo);
    grupos.set(g, [...(grupos.get(g) ?? []), p]);
  }
  const c: Contexto = { e, p: parametrosDe(config), ref, grupos };
  const resultados = CRITERIOS.map<ResultadoCriterio>((criterio) => {
    if (!criterioAtivo(config, criterio.id)) return { criterio, situacao: "desligado", ocorrencias: [] };
    if (criterio.usaReferencia && !ref) return { criterio, situacao: "sem-referencia", ocorrencias: [] };
    const ocorrencias = criterio.checar(c);
    const grave = criterio.severidade === "CRÍTICO" || criterio.severidade === "ALTO";
    return { criterio, ocorrencias, situacao: !ocorrencias.length ? "ok" : grave ? "falha" : "alerta" };
  });
  const falhas = resultados.filter((r) => r.situacao === "falha").length;
  const alertas = resultados.filter((r) => r.situacao === "alerta").length;
  const nomes = [...GRUPOS.map((g) => g.nome), "Outros"];
  const resumo = nomes.flatMap<ResumoGrupo>((nome) => {
    const lista = grupos.get(nome) ?? [];
    if (!lista.length) return [];
    const familias = new Set<Familia>();
    for (const p of lista) for (const [f, q] of Object.entries(p.materiais)) if ((q ?? 0) > 0) familias.add(f as Familia);
    return [{
      nome,
      prefixos: GRUPOS.find((g) => g.nome === nome)?.prefixos ?? [],
      produtos: lista.length,
      teorCimento: mediana(lista.flatMap((p) => teorCimento(p) ?? [])),
      acoPorKg: mediana(lista.flatMap((p) => taxaAco(p) ?? [])),
      familias: [...familias].sort(),
    }];
  });
  return {
    status: falhas ? "Reprovado" : alertas ? "Com ressalvas" : "Aprovado",
    resultados,
    falhas,
    alertas,
    ativos: resultados.filter((r) => r.situacao !== "desligado").length,
    grupos: resumo,
    assinatura: resultados.map((r) => `${r.criterio.id}:${r.situacao === "desligado" ? "x" : r.situacao === "sem-referencia" ? "?" : r.ocorrencias.length}`).join("|"),
  };
}

/** Última execução registrada (e as anteriores), para o histórico de status. */
export type Execucao = { em: string; por: string; status: StatusGeral; falhas: number; alertas: number; origem?: "manual" | "automática" };
export const LIMITE_EXECUCOES = 30;
/** Acrescenta uma execução ao histórico (mais recente primeiro), mantendo só as últimas. */
export function acrescentarExecucao(historico: Execucao[], execucao: Execucao): Execucao[] {
  return [execucao, ...historico].slice(0, LIMITE_EXECUCOES);
}
export type UltimaExecucao = { assinatura: string; historico: Execucao[] };
export function lerUltima(payload: unknown): UltimaExecucao | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const u = payload as Partial<UltimaExecucao>;
  return typeof u.assinatura === "string" && Array.isArray(u.historico) ? { assinatura: u.assinatura, historico: u.historico } : null;
}
