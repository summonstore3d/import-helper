import { categoriaDoProduto, parametros } from "@/data";
import type { Cenario } from "./pricing";
import { tetoValido } from "./descontos";
import { money } from "./format";

/**
 * Premissas de precificação (aba Premissas Precificação), gravadas no domínio
 * `assumptions`: fabris (perda de matéria-prima e insumos) e comerciais
 * (margem, comissão e tipo de venda por família, inadimplência única).
 */
export type PremissaFamilia = { margem?: number; comissao?: number; tipoVenda?: Cenario; /** Teto de desconto da família, replicável para os produtos dela. */ desconto?: number };

/** Tipos de venda que uma família pode ter; "Simples Nacional" é o cenário de material via Tonial. */
export const TIPOS_VENDA: { id: Cenario; nome: string }[] = [
  { id: "Venda Normal", nome: "Venda normal" },
  { id: "Venda com Base Reduzida", nome: "Venda com base de cálculo reduzida" },
  { id: "Venda com Material Via Tonial", nome: "Simples Nacional" },
];
export const tipoVendaValido = (v: unknown): v is Cenario => TIPOS_VENDA.some((t) => t.id === v);
export const nomeTipoVenda = (v: Cenario | undefined) => TIPOS_VENDA.find((t) => t.id === v)?.nome ?? "Conforme o cadastro do produto";
/** Tipo de venda definido para a família; sem ele, vale o tipo registrado em cada produto. */
export const tipoVendaDaFamilia = (p: Premissas, familia: string) => p.familias[familia]?.tipoVenda;
export type Premissas = {
  /** Perda de matéria-prima e insumos: acresce o custo de materiais (custo × (1 + perda)). */
  perdaMp: number;
  /** Custo da não qualidade: acresce o custo de fabricação (materiais com perda + produção). */
  naoQualidade: number;
  /** Capacidade fabril em m³ por mês; informativa, não entra no cálculo do preço. */
  capacidadeM3: number;
  /** Fator água/cimento do concreto (kg de água por kg de cimento); informativo, não entra no preço. */
  fatorAguaCimento: number;
  /** Densidade do concreto adensado em kg/m³; informativa, não entra no preço. */
  densidadeConcreto: number;
  /** Custo de produção da pintura, em R$ por peça pintada; alimenta a pintura do roteiro. Zero (não informado) mantém 0,16 h × $/h da Pintura. */
  custoPintura: number;
  /** Inadimplência única, para todos os produtos. */
  inadimplencia: number;
  /** Faturamento Tonial dos últimos 12 meses, em R$; apenas informativo, não entra no preço. */
  faturamentoTonial12Meses: number;
  familias: Record<string, PremissaFamilia>;
};

export const DOMINIO_PREMISSAS = "assumptions";

export const percentualValido = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1;

/** Grandeza fabril de referência (capacidade, fator água/cimento, densidade): zero (não informada) ou qualquer valor positivo. */
export const capacidadeValida = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

export function premissasPadrao(): Premissas {
  return { perdaMp: 0, naoQualidade: 0, capacidadeM3: 0, fatorAguaCimento: 0, densidadeConcreto: 0, custoPintura: 0, inadimplencia: parametros.inadimplencia, faturamentoTonial12Meses: 0, familias: {} };
}

/** Lê o que está gravado; qualquer campo ausente ou inválido cai no padrão. */
export function lerPremissas(payload: unknown): Premissas {
  const padrao = premissasPadrao();
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return padrao;
  const p = payload as Record<string, unknown>;
  const familias: Record<string, PremissaFamilia> = {};
  const brutas = p["familias"];
  if (brutas && typeof brutas === "object" && !Array.isArray(brutas)) {
    for (const [nome, valor] of Object.entries(brutas as Record<string, unknown>)) {
      if (!valor || typeof valor !== "object") continue;
      const v = valor as Record<string, unknown>;
      const f: PremissaFamilia = {};
      if (percentualValido(v["margem"])) f.margem = v["margem"];
      if (percentualValido(v["comissao"])) f.comissao = v["comissao"];
      if (tipoVendaValido(v["tipoVenda"])) f.tipoVenda = v["tipoVenda"];
      if (typeof v["desconto"] === "number" && tetoValido(v["desconto"])) f.desconto = v["desconto"];
      if (f.margem !== undefined || f.comissao !== undefined || f.tipoVenda !== undefined || f.desconto !== undefined) familias[nome] = f;
    }
  }
  return {
    perdaMp: percentualValido(p["perdaMp"]) ? p["perdaMp"] : padrao.perdaMp,
    naoQualidade: percentualValido(p["naoQualidade"]) ? p["naoQualidade"] : padrao.naoQualidade,
    capacidadeM3: capacidadeValida(p["capacidadeM3"]) ? p["capacidadeM3"] : padrao.capacidadeM3,
    fatorAguaCimento: capacidadeValida(p["fatorAguaCimento"]) ? p["fatorAguaCimento"] : padrao.fatorAguaCimento,
    densidadeConcreto: capacidadeValida(p["densidadeConcreto"]) ? p["densidadeConcreto"] : padrao.densidadeConcreto,
    custoPintura: capacidadeValida(p["custoPintura"]) ? p["custoPintura"] : padrao.custoPintura,
    inadimplencia: percentualValido(p["inadimplencia"]) ? p["inadimplencia"] : padrao.inadimplencia,
    faturamentoTonial12Meses: capacidadeValida(p["faturamentoTonial12Meses"]) ? p["faturamentoTonial12Meses"] : padrao.faturamentoTonial12Meses,
    familias,
  };
}

export const margemDaFamilia = (p: Premissas, familia: string) => p.familias[familia]?.margem ?? parametros.margemPadrao;
/** Desconto (teto) gravado para a família; sem ele, a tela mostra o teto mais frequente dos produtos. */
export const descontoDaFamilia = (p: Premissas, familia: string) => p.familias[familia]?.desconto;
export const comissaoDaFamilia = (p: Premissas, familia: string) => p.familias[familia]?.comissao ?? parametros.comissao;

/** Premissas que entram no preço de um produto, pela família dele. */
export function premissasDoProduto(p: Premissas, produto: string) {
  return {
    perdaMp: p.perdaMp,
    naoQualidade: p.naoQualidade,
    fatorAguaCimento: p.fatorAguaCimento,
    densidadeConcreto: p.densidadeConcreto,
    inadimplencia: p.inadimplencia,
    comissao: comissaoDaFamilia(p, categoriaDoProduto(produto)),
  };
}

/**
 * Famílias cuja margem ou desconto mudou entre duas gravações: só elas têm o valor
 * replicado para os produtos ao salvar as premissas; as demais mantêm os valores individuais.
 */
export function familiasAlteradas(antes: Premissas, depois: Premissas) {
  const margem: { familia: string; valor: number }[] = [];
  const desconto: { familia: string; valor: number }[] = [];
  for (const familia of Object.keys(depois.familias).sort()) {
    const m = margemDaFamilia(depois, familia);
    if (Math.abs(m - margemDaFamilia(antes, familia)) > 1e-9) margem.push({ familia, valor: m });
    const d = descontoDaFamilia(depois, familia);
    const anterior = descontoDaFamilia(antes, familia);
    if (d !== undefined && (anterior === undefined || Math.abs(d - anterior) > 1e-9)) desconto.push({ familia, valor: d });
  }
  return { margem, desconto };
}

const texto = (v: number) => `${Number((v * 100).toFixed(2))}%`;

/** Uma linha de log por premissa alterada. */
export function alteracoesPremissas(antes: Premissas, depois: Premissas) {
  const linhas: { registro: string; campo: string; valorAnterior: string; valorNovo: string }[] = [];
  const comparar = (registro: string, campo: string, a: number, b: number) => {
    if (Math.abs(a - b) > 1e-9) linhas.push({ registro, campo, valorAnterior: texto(a), valorNovo: texto(b) });
  };
  comparar("Premissas fabris", "Perda de matéria-prima e insumos", antes.perdaMp, depois.perdaMp);
  comparar("Premissas fabris", "Custo da não qualidade", antes.naoQualidade, depois.naoQualidade);
  if (Math.abs(antes.capacidadeM3 - depois.capacidadeM3) > 1e-9) linhas.push({ registro: "Premissas fabris", campo: "Capacidade fabril (m³ por mês)", valorAnterior: `${antes.capacidadeM3} m³`, valorNovo: `${depois.capacidadeM3} m³` });
  if (Math.abs(antes.fatorAguaCimento - depois.fatorAguaCimento) > 1e-9) linhas.push({ registro: "Premissas fabris", campo: "Fator de água/cimento", valorAnterior: String(antes.fatorAguaCimento), valorNovo: String(depois.fatorAguaCimento) });
  if (Math.abs(antes.densidadeConcreto - depois.densidadeConcreto) > 1e-9) linhas.push({ registro: "Premissas fabris", campo: "Densidade do concreto adensado (kg/m³)", valorAnterior: `${antes.densidadeConcreto} kg/m³`, valorNovo: `${depois.densidadeConcreto} kg/m³` });
  if (Math.abs(antes.custoPintura - depois.custoPintura) > 1e-9) linhas.push({ registro: "Premissas fabris", campo: "Custo de produção da pintura (R$ por peça)", valorAnterior: antes.custoPintura > 0 ? `R$ ${antes.custoPintura.toFixed(2)}` : "Calculado pelo setor Pintura", valorNovo: depois.custoPintura > 0 ? `R$ ${depois.custoPintura.toFixed(2)}` : "Calculado pelo setor Pintura" });
  comparar("Premissas comerciais", "Inadimplência", antes.inadimplencia, depois.inadimplencia);
  if (Math.abs(antes.faturamentoTonial12Meses - depois.faturamentoTonial12Meses) > 1e-9) linhas.push({ registro: "Premissas comerciais", campo: "Faturamento Tonial — últimos 12 meses", valorAnterior: money(antes.faturamentoTonial12Meses), valorNovo: money(depois.faturamentoTonial12Meses) });
  const nomes = [...new Set([...Object.keys(antes.familias), ...Object.keys(depois.familias)])].sort();
  for (const nome of nomes) {
    comparar(`Família ${nome}`, "Margem da família", margemDaFamilia(antes, nome), margemDaFamilia(depois, nome));
    comparar(`Família ${nome}`, "Comissão da família", comissaoDaFamilia(antes, nome), comissaoDaFamilia(depois, nome));
    const [da, db] = [descontoDaFamilia(antes, nome), descontoDaFamilia(depois, nome)];
    if (da !== db) linhas.push({ registro: `Família ${nome}`, campo: "Desconto da família", valorAnterior: da === undefined ? "Conforme os produtos" : texto(da), valorNovo: db === undefined ? "Conforme os produtos" : texto(db) });
    const [a, b] = [tipoVendaDaFamilia(antes, nome), tipoVendaDaFamilia(depois, nome)];
    if (a !== b) linhas.push({ registro: `Família ${nome}`, campo: "Tipo de venda da família", valorAnterior: nomeTipoVenda(a), valorNovo: nomeTipoVenda(b) });
  }
  return linhas;
}
