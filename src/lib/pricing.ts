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
import { gastoTotalProduto } from "./custo-m3";
import { volumeConcreto } from "./volume-concreto";
import { isNum } from "./format";
import { r2, r2pct } from "./arredondar";
import type { BaseIndustrial } from "./custos-industriais";
import {
  custearItem,
  DESPESAS_PERCENTUAL,
  descricaoProblema,
  fretePorPeca,
  pinturaNoPreco,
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
  return r2(itens.reduce((s, i) => s + (isNum(i.custoTotal) ? r2(i.custoTotal) : 0), 0));
}

/**
 * Custo de matéria-prima do produto: para cada componente,
 * quantidade × CMC Omie + perda do componente (índice de Premissas Precificação).
 * É a única conta usada no preço, em Produtos e em Estruturas/BOM.
 */
export function custoMPComPerda(itens: ItemMP[], perdaMp: number): { materiais: number; perda: number; total: number } {
  const indice = Number.isFinite(perdaMp) && perdaMp > 0 ? r2pct(perdaMp) : 0;
  let materiais = 0;
  let perda = 0;
  for (const i of itens) {
    const custo = isNum(i.custoTotal) ? r2(i.custoTotal) : 0;
    materiais += custo;
    perda += r2(custo * indice);
  }
  materiais = r2(materiais);
  perda = r2(perda);
  return { materiais, perda, total: r2(materiais + perda) };
}

/** Premissa comercial em R$: parcela do preço que cobre margem, inadimplência e comissão. */
export function premissaComercial(preco: number | null, margem: number, inadimplencia: number, comissao: number): number | null {
  return preco === null || !Number.isFinite(preco) ? null : r2(r2(preco) * r2pct(r2pct(margem) + r2pct(inadimplencia) + r2pct(comissao)));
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
  /** Custo da não qualidade (Premissas Precificação): somado ao gasto total (premissa × gasto total). */
  naoQualidade?: number;
  /** Custo do m³ calculado (gasto utilizado rateio ÷ capacidade fabril); sem ele não há gasto total nem preço. */
  custoM3?: number | null;
  /** Premissas fabris do volume aproximado de concreto da peça. */
  fatorAguaCimento?: number;
  densidadeConcreto?: number;
  /** Fora do preço desde que o gasto total substituiu o % de despesas; aceito só por compatibilidade. */
  despesas?: number | null;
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
  /** Parcela do gasto total que vem do custo da não qualidade. */
  custoNaoQualidade: number;
  /** Volume aproximado de concreto da peça (m³); null sem premissas ou sem cimento na estrutura. */
  volumeM3: number | null;
  /** Custo do m³ usado na conta. */
  custoM3: number | null;
  /** Gasto total da peça: custo do m³ × volume + custo da não qualidade. */
  gastoTotal: number | null;
  /** Pintura somada ao custo: premissa em R$ por peça, só nos produtos pintados. */
  custoPintura: number;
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
 * Preço = (custo MP + gasto total + pintura) ÷ (1 − p), com 0 ≤ p < 100%
 *   custo MP    = quantidade × CMC Omie + perda de cada componente
 *   gasto total = custo do m³ × volume da peça + custo da não qualidade
 *   pintura     = premissa em R$ por peça, só nos produtos pintados do roteiro
 *   p           = margem% + impostos% + comissão% + inadimplência%
 * Cada parcela é arredondada para duas casas antes da etapa seguinte (regra do dono).
 * O gasto total substitui o custo de produção do roteiro e o % de despesas (decisão do dono).
 */
export function calcularPreco(e: EntradaCalculo): ResultadoCalculo {
  const { perda: perdaMP, total: custoMP } = custoMPComPerda(e.itensMP, e.perdaMp ?? 0);
  const producao = producaoCorrigida(e.produto, e.base);
  const regra = regraTributaria(e.produto, e.cenario);
  const frete = e.frota ? r2(fretePorPeca(e.km, e.pecasPorEntrega, parametros.fatorFrete)) : 0;
  const margem = r2pct(e.margem);
  const comissao = r2pct(e.comissao);
  const inadimplencia = r2pct(e.inadimplencia);
  const impostos = isNum(regra.total) ? r2pct(regra.total) : null;
  const custoM3 = isNum(e.custoM3) ? e.custoM3 : null;
  const volumeM3 = volumeConcreto(e.itensMP, e.fatorAguaCimento ?? 0, e.densidadeConcreto ?? 0)?.volumeM3 ?? null;
  const rateio = gastoTotalProduto(custoM3, volumeM3);
  const gastoTotal = gastoTotalProduto(custoM3, volumeM3, e.naoQualidade ?? 0);
  const custoNaoQualidade = gastoTotal !== null && rateio !== null ? r2(gastoTotal - rateio) : 0;
  const custoPintura = r2(pinturaNoPreco(e.produto, e.base));
  const custoAbsoluto = r2(custoMP + (gastoTotal ?? 0) + custoPintura);
  const somaPercentuais = r2pct(margem + (impostos ?? 0) + comissao + inadimplencia);

  const bloqueios: string[] = [];
  const alertas: string[] = [];

  if (!e.itensMP.length) bloqueios.push("Produto sem estrutura (BOM) cadastrada.");
  for (const item of e.itensMP) {
    for (const p of item.problemas) {
      const texto = `${item.item}: ${descricaoProblema(p)}`;
      if (p === "sem-cadastro" || p === "custo-zero") bloqueios.push(texto);
      else alertas.push(texto);
    }
  }
  if (gastoTotal === null && e.itensMP.length)
    bloqueios.push(
      custoM3 === null
        ? "Gasto total indisponível: falta o custo do m³ (gasto utilizado rateio da planilha de Despesas ÷ capacidade fabril)."
        : "Gasto total indisponível: não foi possível calcular o volume em m³ da peça (estrutura sem cimento ou premissas de água/cimento e densidade em branco).",
    );
  if (!isNum(regra.total)) bloqueios.push("Cenário tributário sem alíquota definida.");
  if (!(somaPercentuais >= 0 && somaPercentuais < 1))
    bloqueios.push(
      "Soma dos percentuais fora do intervalo válido (0% a 100%). O markup divisor não pode ser aplicado.",
    );

  const precoBruto =
    bloqueios.length === 0 ? r2(custoAbsoluto / (1 - somaPercentuais)) : null;
  const preco = precoBruto === null ? null : r2(precoBruto + frete);

  const reconciliacao =
    precoBruto === null
      ? null
      : (() => {
          const diferenca = r2(precoBruto - (custoAbsoluto + r2(precoBruto * somaPercentuais)));
          // Com cada etapa em duas casas, sobra no máximo um centavo de arredondamento.
          return { diferenca, ok: Math.abs(diferenca) <= 0.011 };
        })();

  const resultado: ResultadoCalculo = {
    produto: e.produto,
    cenario: e.cenario,
    custoMP,
    perdaMP,
    custoNaoQualidade,
    volumeM3,
    custoM3,
    gastoTotal,
    custoPintura,
    custoProducao: producao.valor,
    custoProducaoPlanilha: producao.original,
    producaoDemonstrativa: producao.armacaoEstimada,
    despesas: 0,
    logistica: frete,
    custoAbsoluto,
    impostos: impostos,
    impostosDemonstrativos: regra.demonstrativo,
    comissao,
    inadimplencia,
    margem,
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
  vigente?: { itensMP: ItemMP[]; base?: BaseIndustrial; despesas?: number | null; margem?: number; comissao?: number; inadimplencia?: number; perdaMp?: number; naoQualidade?: number; custoM3?: number | null; fatorAguaCimento?: number; densidadeConcreto?: number },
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
    custoM3: vigente?.custoM3 ?? null,
    fatorAguaCimento: vigente?.fatorAguaCimento ?? 0,
    densidadeConcreto: vigente?.densidadeConcreto ?? 0,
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
