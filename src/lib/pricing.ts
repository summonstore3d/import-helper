import {
  bom,
  categoriaDoProduto,
  centroCustos,
  parametros,
  produtos,
  type BomLinha,
} from "@/data";
import { basesVivas } from "@/data/bases-vivas";
import { explodirBom } from "./explosao-bom";
import { isNum } from "./format";
import type { BaseIndustrial } from "./custos-industriais";
import {
  custearItem,
  DESPESAS_PERCENTUAL,
  descricaoProblema,
  fretePorPeca,
  producaoCorrigida,
  simplesEfetivo,
  type ItemCusteado,
} from "./correcoes";

export type ItemMP = ItemCusteado;

/** BOM real do produto, já com os custos recalculados (Quantidade × Custo unitário). */
export function bomDoProduto(produto: string): ItemMP[] {
  return bom.filter((l) => l.produto === produto).map((l) => custearItem(l));
}

export function bomBruto(produto: string): BomLinha[] {
  return bom.filter((l) => l.produto === produto);
}

const PRODUTOS_ESTATICOS = new Set(produtos.map((p) => p.full));

/** Materiais da BOM estática depois de abrir todos os produtos-componentes. */
export function bomExplodidaDoProduto(produto: string): ItemMP[] {
  return explodirBom(produto, bomBruto, PRODUTOS_ESTATICOS).itens.map((l) => custearItem(l));
}

export function totalMP(itens: ItemMP[]): number {
  return itens.reduce((s, i) => s + (isNum(i.custoTotal) ? i.custoTotal : 0), 0);
}

/**
 * Custo de matéria-prima do produto: para cada componente,
 * quantidade × CMC Omie + perda do componente (índice de Premissas Precificação).
 * É a única conta usada no preço, em Produtos e em Estruturas/BOM.
 */
export function custoMPComPerda(itens: ItemMP[], perdaMp: number): { materiais: number; perda: number; total: number } {
  const indice = Number.isFinite(perdaMp) && perdaMp > 0 ? perdaMp : 0;
  let materiais = 0;
  let perda = 0;
  for (const i of itens) {
    const custo = isNum(i.custoTotal) ? i.custoTotal : 0;
    materiais += custo;
    perda += custo * indice;
  }
  return { materiais, perda, total: materiais + perda };
}

export function custoMPOriginal(produto: string): number | null {
  const itens = bomExplodidaDoProduto(produto);
  return itens.length ? totalMP(itens) : null;
}

export function roteiroDoProduto(produto: string) {
  return centroCustos.roteiro.find((r) => r.produto === produto) ?? null;
}

/** Custo de produção corrigido (armação contada uma única vez). */
export function custoProducao(produto: string, base?: BaseIndustrial): number | null {
  return producaoCorrigida(produto, base).valor;
}

export type Cenario = "Venda Normal" | "Venda com Base Reduzida" | "Venda com Material Via Tonial";

export type RegraTributaria = {
  cenario: string;
  categoria: string | null;
  total: number | null;
  detalhe: { icms: number | null; pis: number | null; cofins: number | null; irpj: number | null; csll: number | null } | null;
  demonstrativo: boolean;
  observacao?: string;
};

/** Encontra a regra tributária real do cenário para a categoria do produto. */
export function regraTributaria(produto: string, cenario: Cenario): RegraTributaria {
  const categoria = categoriaDoProduto(produto);
  if (cenario === "Venda com Material Via Tonial") {
    const s = simplesEfetivo();
    return {
      cenario,
      categoria,
      total: s.aliquotaEfetiva,
      detalhe: null,
      demonstrativo: false,
      observacao: `Simples Nacional: alíquota efetiva = (RBT12 × ${
        s.aliquotaNominal !== null ? (s.aliquotaNominal * 100).toFixed(2) : "—"
      }% − dedução) ÷ RBT12, calculada sobre o faturamento dos últimos 12 meses.`,
    };
  }
  const nome = cenario === "Venda Normal" ? "VENDA NORMAL" : "VENDA COM BASE REDUZIDA";
  const grupo = basesVivas().impostos.cenarios.find((c) => c.nome === nome);
  const item = grupo?.itens.find((i) => categoria.startsWith(i.produto) || i.produto === categoria);
  if (item) {
    return {
      cenario,
      categoria,
      total: item.total,
      detalhe: {
        icms: item.icms,
        pis: item.pis,
        cofins: item.cofins,
        irpj: item.irpj,
        csll: item.csll,
      },
      demonstrativo: false,
    };
  }
  const primeiro = grupo?.itens[0] ?? null;
  return {
    cenario,
    categoria,
    total: primeiro?.total ?? null,
    detalhe: primeiro
      ? {
          icms: primeiro.icms,
          pis: primeiro.pis,
          cofins: primeiro.cofins,
          irpj: primeiro.irpj,
          csll: primeiro.csll,
        }
      : null,
    demonstrativo: true,
    observacao: `A categoria "${categoria}" não consta na tabela de ${nome} da planilha. Alíquota exibida é demonstrativa — regra a validar.`,
  };
}

export type EntradaCalculo = {
  produto: string;
  cenario: Cenario;
  itensMP: ItemMP[];
  margem: number;
  comissao: number;
  inadimplencia: number;
  /** Perda de matéria-prima e insumos (Premissas Precificação): custo de materiais × (1 + perda). */
  perdaMp?: number;
  /** Custo da não qualidade (Premissas Precificação): (materiais + produção) × (1 + percentual). */
  naoQualidade?: number;
  despesas: number;
  frota: boolean;
  km: number;
  pecasPorEntrega: number;
  /** Centro de custos e rateios vigentes (editados). Sem ele, usa a base da planilha. */
  base?: BaseIndustrial;
};

export type ResultadoCalculo = {
  produto: string;
  cenario: Cenario;
  /** Custo de materiais já com a perda. */
  custoMP: number;
  /** Parcela do custo de materiais que vem da perda. */
  perdaMP: number;
  /** Parcela do custo absoluto que vem do custo da não qualidade. */
  custoNaoQualidade: number;
  custoProducao: number | null;
  custoProducaoPlanilha: number | null;
  producaoDemonstrativa: boolean;
  despesas: number;
  logistica: number;
  custoAbsoluto: number;
  impostos: number | null;
  impostosDemonstrativos: boolean;
  observacaoImpostos?: string;
  comissao: number;
  inadimplencia: number;
  margem: number;
  somaPercentuais: number;
  precoBruto: number | null;
  preco: number | null;
  bloqueios: string[];
  alertas: string[];
  reconciliacao: { diferenca: number; ok: boolean } | null;
  itensMP: ItemMP[];
  regra: RegraTributaria;
  producao: ReturnType<typeof producaoCorrigida>;
};

export function parametrosPadrao() {
  return {
    despesas: DESPESAS_PERCENTUAL,
    margem: parametros.margemPadrao,
    comissao: parametros.comissao,
    inadimplencia: parametros.inadimplencia,
    km: parametros.kmPadrao,
    pecasPorEntrega: parametros.pecasPorEntregaPadrao,
  };
}

/**
 * Markup divisor (auditoria, item 6):
 *   Preço bruto = Custos absolutos / (1 − p), com 0 ≤ p < 100%
 *   p = despesas% + impostos% + comissão% + inadimplência% + margem%
 * O frete de entrega é somado depois, por não ser proporcional ao preço.
 */
export function calcularPreco(e: EntradaCalculo): ResultadoCalculo {
  const { perda: perdaMP, total: custoMP } = custoMPComPerda(e.itensMP, e.perdaMp ?? 0);
  const producao = producaoCorrigida(e.produto, e.base);
  const regra = regraTributaria(e.produto, e.cenario);
  const frete = e.frota ? fretePorPeca(e.km, e.pecasPorEntrega, parametros.fatorFrete) : 0;
  const custoFabricacao = custoMP + (isNum(producao.valor) ? producao.valor : 0);
  const custoNaoQualidade = custoFabricacao * (e.naoQualidade ?? 0);
  const custoAbsoluto = custoFabricacao + custoNaoQualidade;
  const somaPercentuais =
    e.despesas + e.margem + (isNum(regra.total) ? regra.total : 0) + e.comissao + e.inadimplencia;

  const bloqueios: string[] = [];
  const alertas: string[] = [...producao.alertas];

  if (!e.itensMP.length) bloqueios.push("Produto sem estrutura (BOM) cadastrada.");
  for (const item of e.itensMP) {
    for (const p of item.problemas) {
      const texto = `${item.item}: ${descricaoProblema(p)}`;
      if (p === "sem-cadastro" || p === "custo-zero") bloqueios.push(texto);
      else alertas.push(texto);
    }
  }
  if (!isNum(producao.valor)) bloqueios.push("Custo de produção indisponível para este produto.");
  if (!isNum(regra.total)) bloqueios.push("Cenário tributário sem alíquota definida.");
  if (!(somaPercentuais >= 0 && somaPercentuais < 1))
    bloqueios.push(
      "Soma dos percentuais fora do intervalo válido (0% a 100%). O markup divisor não pode ser aplicado.",
    );

  const precoBruto =
    bloqueios.length === 0 ? custoAbsoluto / (1 - somaPercentuais) : null;
  const preco = precoBruto === null ? null : Math.round((precoBruto + frete) * 100) / 100;

  const reconciliacao =
    precoBruto === null
      ? null
      : (() => {
          const diferenca = precoBruto - (custoAbsoluto + precoBruto * somaPercentuais);
          return { diferenca, ok: Math.abs(diferenca) < 0.01 };
        })();

  const resultado: ResultadoCalculo = {
    produto: e.produto,
    cenario: e.cenario,
    custoMP,
    perdaMP,
    custoNaoQualidade,
    custoProducao: producao.valor,
    custoProducaoPlanilha: producao.original,
    producaoDemonstrativa: producao.armacaoEstimada,
    despesas: e.despesas,
    logistica: frete,
    custoAbsoluto,
    impostos: regra.total,
    impostosDemonstrativos: regra.demonstrativo,
    comissao: e.comissao,
    inadimplencia: e.inadimplencia,
    margem: e.margem,
    somaPercentuais,
    precoBruto,
    preco,
    bloqueios,
    alertas,
    reconciliacao,
    itensMP: e.itensMP,
    regra,
    producao,
  };
  if (regra.observacao) resultado.observacaoImpostos = regra.observacao;
  return resultado;
}

export function precoRapido(
  produto: string,
  cenario: Cenario = "Venda Normal",
  vigente?: { itensMP: ItemMP[]; base?: BaseIndustrial; despesas?: number | null; margem?: number; comissao?: number; inadimplencia?: number; perdaMp?: number; naoQualidade?: number },
): number | null {
  const p = parametrosPadrao();
  return calcularPreco({
    produto,
    cenario,
    ...(vigente?.base ? { base: vigente.base } : {}),
    itensMP: vigente?.itensMP ?? bomExplodidaDoProduto(produto),
    margem: vigente?.margem ?? p.margem,
    comissao: vigente?.comissao ?? p.comissao,
    inadimplencia: vigente?.inadimplencia ?? p.inadimplencia,
    perdaMp: vigente?.perdaMp ?? 0,
    naoQualidade: vigente?.naoQualidade ?? 0,
    despesas: vigente?.despesas ?? p.despesas,
    frota: false,
    km: p.km,
    pecasPorEntrega: p.pecasPorEntrega,
  }).preco;
}

export function cenarioSugerido(produto: string): Cenario {
  const cadastrado = basesVivas().tiposVenda[(produto.split(" - ")[0] ?? "").trim()];
  if (cadastrado) return cadastrado;
  const categoria = categoriaDoProduto(produto);
  const reduzida = basesVivas().impostos.cenarios.find((c) => c.nome === "VENDA COM BASE REDUZIDA");
  if (reduzida?.itens.some((i) => i.produto === categoria)) return "Venda com Base Reduzida";
  return "Venda Normal";
}
