import { parametros } from "@/data";

export type MargensProdutos = Record<string, number>;
export const codigoMargem = (produto: string) => produto.split(" - ")[0]?.trim() ?? produto;
export const margemValida = (margem: number) => Number.isFinite(margem) && margem >= 0 && margem < 1;
/** Margem individual do produto; sem ela, a margem da família (ou o padrão do sistema). */
export function margemDoProduto(produto: string, margens: MargensProdutos, padrao: number = parametros.margemPadrao) {
  const margem = margens[codigoMargem(produto)];
  return typeof margem === "number" && margemValida(margem) ? margem : padrao;
}
export function lerMargens(rows: { domain: string; payload: unknown }[]): MargensProdutos {
  const margens: MargensProdutos = {};
  for (const row of rows) {
    if (!row.domain.startsWith("margin:") || !row.payload || typeof row.payload !== "object") continue;
    const margem = (row.payload as { margin?: unknown }).margin;
    if (typeof margem === "number" && margemValida(margem)) margens[row.domain.slice(7)] = margem;
  }
  return margens;
}

/**
 * Produtos da família cuja margem em vigor difere da margem da família: são os que
 * recebem a margem da família quando ela é replicada. Quem já está igual não é regravado.
 */
export function margensParaReplicar(e: { produtos: { codigo: string; familia: string }[]; familia: string; margemFamilia: number; margemAtual: (codigo: string) => number }) {
  if (!margemValida(e.margemFamilia)) return [];
  return e.produtos
    .filter((p) => p.familia === e.familia && Math.abs(e.margemAtual(p.codigo) - e.margemFamilia) > 1e-9)
    .map((p) => ({ codigo: p.codigo, de: e.margemAtual(p.codigo), para: e.margemFamilia }));
}
