export type ResultadoBuscaSimilar<T> = {
  itens: T[];
  /** Verdadeiro quando não houve correspondência direta e a lista traz os mais próximos. */
  aproximada: boolean;
};

function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

function distancia(a: string, b: string): number {
  let anterior = Array.from({ length: b.length + 1 }, (_, indice) => indice);
  for (let i = 1; i <= a.length; i += 1) {
    const atual = [i];
    for (let j = 1; j <= b.length; j += 1) {
      atual[j] = Math.min(
        (atual[j - 1] ?? 0) + 1,
        (anterior[j] ?? 0) + 1,
        (anterior[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    anterior = atual;
  }
  return anterior[b.length] ?? a.length;
}

function similaridadeTexto(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const maior = Math.max(a.length, b.length);
  return Math.max(0, 1 - distancia(a, b) / maior);
}

function similaridadePalavra(busca: string, candidata: string): number {
  if (busca === candidata) return 1;
  if (busca.length >= 2 && (candidata.startsWith(busca) || candidata.includes(busca))) return 0.92;
  const similaridade = similaridadeTexto(busca, candidata);
  const tolerancia = Math.max(1, Math.floor(Math.max(busca.length, candidata.length) * 0.34));
  return distancia(busca, candidata) <= tolerancia ? similaridade * 0.85 : 0;
}

function bigramas(texto: string): Map<string, number> {
  const resultado = new Map<string, number>();
  const compacto = texto.replace(/\s/g, "");
  for (let i = 0; i < compacto.length - 1; i += 1) {
    const par = compacto.slice(i, i + 2);
    resultado.set(par, (resultado.get(par) ?? 0) + 1);
  }
  return resultado;
}

function similaridadeBigramas(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return similaridadeTexto(a, b);
  const paresA = bigramas(a);
  const paresB = bigramas(b);
  let comuns = 0;
  for (const [par, quantidade] of paresA) comuns += Math.min(quantidade, paresB.get(par) ?? 0);
  const total = [...paresA.values()].reduce((soma, n) => soma + n, 0)
    + [...paresB.values()].reduce((soma, n) => soma + n, 0);
  return total ? (2 * comuns) / total : 0;
}

function pontuacao(busca: string, candidato: string): number {
  if (busca === candidato) return 2;
  if (candidato.includes(busca)) return 1.2 + similaridadeTexto(busca, candidato) * 0.2;
  const palavrasBusca = busca.split(" ");
  const palavrasCandidato = candidato.split(" ");
  const cobertura = palavrasBusca.reduce(
    (soma, palavra) => soma + Math.max(...palavrasCandidato.map((candidata) => similaridadePalavra(palavra, candidata)), 0),
    0,
  ) / palavrasBusca.length;
  return cobertura * 0.78 + similaridadeBigramas(busca, candidato) * 0.22;
}

function temCorrespondenciaDireta(busca: string, candidato: string): boolean {
  if (candidato.includes(busca)) return true;
  const palavrasCandidato = candidato.split(" ");
  return busca.split(" ").every((palavra) =>
    palavrasCandidato.some((candidata) => candidata === palavra || (palavra.length >= 2 && candidata.startsWith(palavra))),
  );
}

/**
 * Busca sem acentos e sem distinção entre maiúsculas e minúsculas. Palavras fora
 * de ordem ainda são correspondências diretas; erros de digitação usam ranking
 * de similaridade. Com cadastro e busca preenchidos, sempre devolve sugestões.
 */
export function buscarSimilares<T>(
  cadastro: readonly T[],
  busca: string,
  texto: (item: T) => string,
  limiteSugestoes = 12,
): ResultadoBuscaSimilar<T> {
  const consulta = normalizar(busca);
  if (!consulta) return { itens: [...cadastro], aproximada: false };

  const ranqueados = cadastro.map((item, indice) => {
    const candidato = normalizar(texto(item));
    return {
      item,
      indice,
      direta: temCorrespondenciaDireta(consulta, candidato),
      pontos: pontuacao(consulta, candidato),
    };
  });
  const diretos = ranqueados.filter((resultado) => resultado.direta);
  const selecionados = diretos.length > 0
    ? diretos
    : [...ranqueados].sort((a, b) => b.pontos - a.pontos || a.indice - b.indice).slice(0, Math.max(1, limiteSugestoes));

  if (diretos.length > 0) selecionados.sort((a, b) => b.pontos - a.pontos || a.indice - b.indice);
  return { itens: selecionados.map((resultado) => resultado.item), aproximada: diretos.length === 0 && selecionados.length > 0 };
}
