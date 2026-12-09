import { codigoMargem } from "./margens";

export const TETO_DESCONTO = 0.10;
export const DESCONTO_INICIAL = 0;
export const TETO_MAXIMO = 0.30;
export type TetosDesconto = Record<string, number>;
export const tetoValido = (teto: number) => Number.isFinite(teto) && teto >= 0 && teto <= TETO_MAXIMO;
export function tetoDoProduto(produto: string, tetos: TetosDesconto) {
  const teto = tetos[codigoMargem(produto)];
  return typeof teto === "number" && tetoValido(teto) ? teto : TETO_DESCONTO;
}
export function lerTetos(rows: { domain: string; payload: unknown }[]): TetosDesconto {
  const tetos: TetosDesconto = {};
  for (const row of rows) {
    if (!row.domain.startsWith("discount:") || !row.payload || typeof row.payload !== "object") continue;
    const teto = (row.payload as { cap?: unknown }).cap;
    if (typeof teto === "number" && tetoValido(teto)) tetos[row.domain.slice(9)] = teto;
  }
  return tetos;
}
export function limitarDesconto(desconto: number, teto: number) {
  return Math.min(tetoValido(teto) ? teto : TETO_DESCONTO, Math.max(0, Number.isFinite(desconto) ? desconto : 0));
}
export function precoComDesconto(preco: number | null, desconto: number, teto: number) {
  return preco === null ? null : Math.round((preco * (1 - limitarDesconto(desconto, teto)) + Number.EPSILON) * 100) / 100;
}
/** Teto que mais aparece entre os produtos de uma família; no empate, o menor. Sem produtos, o teto padrão. */
export function tetoMaisFrequente(tetos: number[]) {
  const contagem = new Map<number, number>();
  for (const t of tetos) if (tetoValido(t)) contagem.set(t, (contagem.get(t) ?? 0) + 1);
  let melhor = TETO_DESCONTO;
  let vezes = 0;
  for (const [teto, n] of contagem) if (n > vezes || (n === vezes && teto < melhor)) { melhor = teto; vezes = n; }
  return melhor;
}

/**
 * Produtos da família cujo teto em vigor difere do desconto da família: são os que
 * recebem o teto da família quando ele é replicado. Quem já está igual não é regravado.
 */
export function tetosParaReplicar(e: { produtos: { codigo: string; familia: string }[]; familia: string; tetoFamilia: number; tetoAtual: (codigo: string) => number }) {
  if (!tetoValido(e.tetoFamilia)) return [];
  return e.produtos
    .filter((p) => p.familia === e.familia && Math.abs(e.tetoAtual(p.codigo) - e.tetoFamilia) > 1e-9)
    .map((p) => ({ codigo: p.codigo, de: e.tetoAtual(p.codigo), para: e.tetoFamilia }));
}
