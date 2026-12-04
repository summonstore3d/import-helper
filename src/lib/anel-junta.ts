/**
 * Regra de estrutura: todo produto "PBJE EA2" (ponta e bolsa com junta elástica)
 * leva 1 anel de borracha do mesmo DN. As versões impermeabilizadas herdam o anel
 * do produto base, que já é componente delas.
 */
export function exigeAnelJunta(produto: string): boolean {
  return /PBJE EA2\b/.test(produto) && !/IMPERMEABILIZAD/.test(produto);
}

/** Peças de redução têm dois diâmetros; o anel delas é definido caso a caso. */
export function pecaDeReducao(produto: string): boolean {
  return /CONC[EÊ]NTRICO|EXC[EÊ]NTRICO/.test(produto);
}

export function dnDoProduto(produto: string): number | null {
  const m = /DN\s+(\d+)/.exec(produto);
  return m?.[1] ? Number(m[1]) : null;
}

/** DN de cada anel de borracha presente numa estrutura. */
export function aneisDaEstrutura(itens: { item: string }[]): number[] {
  return itens.flatMap((i) => {
    const m = /ANEL DE BORRACHA\s+(\d+)/.exec(i.item);
    return m?.[1] ? [Number(m[1])] : [];
  });
}
