/**
 * Explosão da BOM: um produto usado como componente é substituído pelos
 * materiais da sua própria estrutura, multiplicando as quantidades.
 *
 * As linhas diretas continuam sendo a fonte editável. Esta derivação alimenta
 * custo, Precificação e Auditor sem somar horas ou custo industrial do filho.
 */
export type LinhaBom = {
  item: string;
  tipo: string;
  quantidade: number | null;
  unidade: string | null;
  custoUnitario: number | null;
  custoTotal: number | null;
  demonstrativo?: boolean;
  /** Produtos dos quais o material veio; vazio quando foi lançado diretamente. */
  origens?: string[];
  /** Referência circular ou produto-componente sem estrutura: custo bloqueado. */
  referenciaInvalida?: boolean;
};

export type ProblemaExplosao = {
  tipo: "ciclo" | "sem-estrutura";
  produto: string;
  item: string;
  caminho: string[];
};

export type ResultadoExplosao = {
  itens: LinhaBom[];
  problemas: ProblemaExplosao[];
};

const numero = (valor: number | null): valor is number => typeof valor === "number" && Number.isFinite(valor);

function proporcional(linha: LinhaBom, fator: number | null, origem: string[], referenciaInvalida = false): LinhaBom {
  const quantidade = numero(linha.quantidade) && numero(fator) ? linha.quantidade * fator : null;
  const custoTotal = numero(linha.custoTotal) && numero(fator) ? linha.custoTotal * fator : null;
  return {
    item: linha.item,
    tipo: linha.tipo,
    quantidade,
    unidade: linha.unidade,
    custoUnitario: referenciaInvalida ? null : linha.custoUnitario,
    custoTotal: referenciaInvalida ? null : custoTotal,
    ...(linha.demonstrativo ? { demonstrativo: true } : {}),
    ...(origem.length ? { origens: origem } : {}),
    ...(referenciaInvalida ? { referenciaInvalida: true } : {}),
  };
}

/** Agrupa o mesmo material e unidade quando ele vem de mais de uma origem. */
function consolidar(itens: LinhaBom[]): LinhaBom[] {
  const mapa = new Map<string, LinhaBom>();
  const invalidos: LinhaBom[] = [];
  for (const linha of itens) {
    if (linha.referenciaInvalida) {
      invalidos.push(linha);
      continue;
    }
    const chave = `${linha.item}\u0000${linha.unidade ?? ""}`;
    const anterior = mapa.get(chave);
    if (!anterior) {
      mapa.set(chave, linha);
      continue;
    }
    const origens = [...new Set([...(anterior.origens ?? []), ...(linha.origens ?? [])])];
    mapa.set(chave, {
      ...anterior,
      quantidade:
        numero(anterior.quantidade) && numero(linha.quantidade)
          ? anterior.quantidade + linha.quantidade
          : null,
      custoUnitario: anterior.custoUnitario ?? linha.custoUnitario,
      custoTotal:
        numero(anterior.custoTotal) && numero(linha.custoTotal)
          ? anterior.custoTotal + linha.custoTotal
          : null,
      ...(anterior.demonstrativo || linha.demonstrativo ? { demonstrativo: true } : {}),
      ...(origens.length ? { origens } : {}),
    });
  }
  return [...mapa.values(), ...invalidos];
}

export function explodirBom(
  produto: string,
  obterLinhas: (produto: string) => LinhaBom[],
  produtosCadastrados: Set<string>,
): ResultadoExplosao {
  const itens: LinhaBom[] = [];
  const problemas: ProblemaExplosao[] = [];

  function abrir(atual: string, fator: number | null, pilha: string[]) {
    for (const linha of obterLinhas(atual)) {
      const origem = atual === produto ? [] : [atual];
      if (!produtosCadastrados.has(linha.item)) {
        itens.push(proporcional(linha, fator, origem));
        continue;
      }

      const caminho = [...pilha, linha.item];
      if (pilha.includes(linha.item)) {
        problemas.push({ tipo: "ciclo", produto, item: linha.item, caminho });
        itens.push(proporcional(linha, fator, origem, true));
        continue;
      }
      const filho = obterLinhas(linha.item);
      if (!filho.length) {
        problemas.push({ tipo: "sem-estrutura", produto, item: linha.item, caminho });
        itens.push(proporcional(linha, fator, origem, true));
        continue;
      }
      const quantidade = numero(linha.quantidade) && numero(fator) ? linha.quantidade * fator : null;
      abrir(linha.item, quantidade, caminho);
    }
  }

  abrir(produto, 1, [produto]);
  return { itens: consolidar(itens), problemas };
}
