/**
 * Regra do dono: todas as contas consideram no máximo duas casas decimais,
 * arredondando cada parcela antes de seguir para a etapa seguinte.
 */

/** Arredonda para duas casas (meio para cima em valor absoluto), sem o erro binário de 1,005. */
export function r2(v: number): number {
  if (!Number.isFinite(v)) return v;
  const sinal = v < 0 ? -1 : 1;
  return (sinal * Math.round(Math.abs(v) * 100 + 1e-7)) / 100;
}

/** Percentual guardado como fração (0,2289 = 22,89%): duas casas no percentual. */
export function r2pct(v: number): number {
  if (!Number.isFinite(v)) return v;
  const sinal = v < 0 ? -1 : 1;
  return (sinal * Math.round(Math.abs(v) * 1e4 + 1e-7)) / 1e4;
}

/** Soma parcelas já arredondadas sem reintroduzir casas extras. */
export const somar2 = (parcelas: number[]) => r2(parcelas.reduce((s, p) => s + p, 0));
