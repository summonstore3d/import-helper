import { categoriaDoProduto, parametros } from "@/data";

/**
 * Premissas de precificação (aba Premissas Precificação), gravadas no domínio
 * `assumptions`: fabris (perda de matéria-prima e insumos) e comerciais
 * (margem e comissão por família, inadimplência única).
 */
export type PremissaFamilia = { margem?: number; comissao?: number };
export type Premissas = {
  /** Perda de matéria-prima e insumos: acresce o custo de materiais (custo × (1 + perda)). */
  perdaMp: number;
  /** Custo da não qualidade: acresce o custo de fabricação (materiais com perda + produção). */
  naoQualidade: number;
  /** Inadimplência única, para todos os produtos. */
  inadimplencia: number;
  familias: Record<string, PremissaFamilia>;
};

export const DOMINIO_PREMISSAS = "assumptions";

export const percentualValido = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1;

export function premissasPadrao(): Premissas {
  return { perdaMp: 0, naoQualidade: 0, inadimplencia: parametros.inadimplencia, familias: {} };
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
      if (f.margem !== undefined || f.comissao !== undefined) familias[nome] = f;
    }
  }
  return {
    perdaMp: percentualValido(p["perdaMp"]) ? p["perdaMp"] : padrao.perdaMp,
    naoQualidade: percentualValido(p["naoQualidade"]) ? p["naoQualidade"] : padrao.naoQualidade,
    inadimplencia: percentualValido(p["inadimplencia"]) ? p["inadimplencia"] : padrao.inadimplencia,
    familias,
  };
}

export const margemDaFamilia = (p: Premissas, familia: string) => p.familias[familia]?.margem ?? parametros.margemPadrao;
export const comissaoDaFamilia = (p: Premissas, familia: string) => p.familias[familia]?.comissao ?? parametros.comissao;

/** Premissas que entram no preço de um produto, pela família dele. */
export function premissasDoProduto(p: Premissas, produto: string) {
  return {
    perdaMp: p.perdaMp,
    naoQualidade: p.naoQualidade,
    inadimplencia: p.inadimplencia,
    comissao: comissaoDaFamilia(p, categoriaDoProduto(produto)),
  };
}

const texto = (v: number) => `${Number((v * 100).toFixed(4))}%`;

/** Uma linha de log por premissa alterada. */
export function alteracoesPremissas(antes: Premissas, depois: Premissas) {
  const linhas: { registro: string; campo: string; valorAnterior: string; valorNovo: string }[] = [];
  const comparar = (registro: string, campo: string, a: number, b: number) => {
    if (Math.abs(a - b) > 1e-9) linhas.push({ registro, campo, valorAnterior: texto(a), valorNovo: texto(b) });
  };
  comparar("Premissas fabris", "Perda de matéria-prima e insumos", antes.perdaMp, depois.perdaMp);
  comparar("Premissas fabris", "Custo da não qualidade", antes.naoQualidade, depois.naoQualidade);
  comparar("Premissas comerciais", "Inadimplência", antes.inadimplencia, depois.inadimplencia);
  const nomes = [...new Set([...Object.keys(antes.familias), ...Object.keys(depois.familias)])].sort();
  for (const nome of nomes) {
    comparar(`Família ${nome}`, "Margem da família", margemDaFamilia(antes, nome), margemDaFamilia(depois, nome));
    comparar(`Família ${nome}`, "Comissão da família", comissaoDaFamilia(antes, nome), comissaoDaFamilia(depois, nome));
  }
  return linhas;
}
