/**
 * Base de Matéria-prima e Insumos: lê a "Posição de Estoque CMC" (uma coluna
 * de Quantidade / CMC Unitário / CMC Total por período) e calcula o custo que
 * vai para a aba. Puro: a gravação fica no PrototypeProvider.
 */
import type { Insumo } from "@/data";
import type { Planilha } from "./propagar-fontes";

export type PeriodoCmc = { quantidade: number | null; unitario: number | null };
export type ItemCmc = { codigo: string; descricao: string; unidade: string | null; periodos: PeriodoCmc[] };
export type PosicaoCmc = { periodos: string[]; itens: ItemCmc[] };

const norm = (v: unknown): string =>
  typeof v === "string"
    ? v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "")
    : "";
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Lê a posição de estoque; null quando a planilha não tem esse layout. */
export function lerPosicaoCmc(planilhas: Planilha[]): PosicaoCmc | null {
  for (const { linhas } of planilhas) {
    const l = linhas.findIndex((linha) => (linha ?? []).some((c) => norm(c) === "SOMADECMCUNITARIO"));
    if (l < 0) continue;
    const cab = linhas[l] ?? [];
    const colItem = Math.max(0, cab.findIndex((c) => norm(c).startsWith("DESCRICAO")));
    const colunas: { q: number; u: number; nome: string }[] = [];
    cab.forEach((c, i) => {
      if (norm(c) !== "SOMADEQUANTIDADE") return;
      const u = cab.findIndex((x, j) => j > i && norm(x) === "SOMADECMCUNITARIO");
      if (u < 0) return;
      const acima = (linhas[l - 1] ?? [])[i];
      colunas.push({ q: i, u, nome: typeof acima === "string" && acima.trim() ? acima.trim() : `Período ${colunas.length + 1}` });
    });
    if (!colunas.length) continue;
    const itens: ItemCmc[] = [];
    for (const linha of linhas.slice(l + 1)) {
      const rotulo = typeof linha?.[colItem] === "string" ? (linha[colItem] as string).trim() : "";
      const corte = rotulo.indexOf(" - ");
      if (corte <= 0 || norm(rotulo) === "TOTALGERAL") continue;
      const resto = rotulo.slice(corte + 3).trim();
      const un = /\(([^()]{1,6})\)\s*$/.exec(resto);
      itens.push({
        codigo: rotulo.slice(0, corte).trim(),
        descricao: un ? resto.slice(0, un.index).trim() : resto,
        unidade: un ? un[1]!.trim().toUpperCase() : null,
        periodos: colunas.map(({ q, u }) => ({ quantidade: num(linha[q]), unitario: num(linha[u]) })),
      });
    }
    if (itens.length) return { periodos: colunas.map((c) => c.nome), itens };
  }
  return null;
}

export type CriterioCmc = "sem-menor" | "ponderada" | "ultimo" | "sem-custo";
export type ResultadoCmc = { valor: number | null; criterio: CriterioCmc };

/**
 * CMC ponderado pela quantidade. Período "com entrada" = quantidade e CMC
 * maiores que zero. Se todos os períodos têm entrada, o de menor CMC sai da
 * conta; senão, média ponderada dos que têm. Sem nenhuma entrada, vale o CMC
 * mais recente informado.
 */
export function cmcPonderado(periodos: PeriodoCmc[]): ResultadoCmc {
  const com = periodos.filter((p) => (p.quantidade ?? 0) > 0 && (p.unitario ?? 0) > 0) as { quantidade: number; unitario: number }[];
  if (!com.length) {
    const ultimo = [...periodos].reverse().find((p) => (p.unitario ?? 0) > 0);
    return ultimo ? { valor: ultimo.unitario, criterio: "ultimo" } : { valor: null, criterio: "sem-custo" };
  }
  let usados = com;
  let criterio: CriterioCmc = "ponderada";
  if (com.length === periodos.length && com.length > 1) {
    const menor = com.reduce((m, p) => (p.unitario < m.unitario ? p : m));
    usados = com.filter((p) => p !== menor);
    criterio = "sem-menor";
  }
  const qtd = usados.reduce((s, p) => s + p.quantidade, 0);
  return { valor: usados.reduce((s, p) => s + p.quantidade * p.unitario, 0) / qtd, criterio };
}

const ehCimento = (descricao: string) => norm(descricao).includes("CIMENTO");

/** Quilos por unidade do item: 1 para KG; o peso do saco ("50KG") quando vendido por unidade. */
export function quilosPorUnidade(item: Pick<ItemCmc, "descricao" | "unidade">): number | null {
  if (!item.unidade || item.unidade === "KG") return 1;
  const saco = /(\d+(?:[.,]\d+)?)\s*KG/i.exec(item.descricao);
  return saco ? Number(saco[1]!.replace(",", ".")) : null;
}

/** CMC único do cimento, em R$/kg: soma todos os cimentos por período (sacos convertidos em kg) e aplica a mesma regra. */
export function cmcCimento(posicao: PosicaoCmc): ResultadoCmc {
  const cimentos = posicao.itens.filter((i) => ehCimento(i.descricao)).map((i) => ({ i, kg: quilosPorUnidade(i) })).filter((x) => x.kg);
  const juntos = posicao.periodos.map((_, p) => {
    let qtd = 0;
    let total = 0;
    cimentos.forEach(({ i, kg }) => {
      const per = i.periodos[p];
      if (!per || (per.quantidade ?? 0) <= 0 || (per.unitario ?? 0) <= 0) return;
      qtd += per.quantidade! * kg!;
      total += per.quantidade! * per.unitario!;
    });
    return { quantidade: qtd, unitario: qtd > 0 ? total / qtd : null };
  });
  return cmcPonderado(juntos);
}

export type PropagacaoCmc = {
  entradas: { codigo: string; descricao: string; custoUnitario: number | null }[];
  cimento: { valor: number; itens: number } | null;
  semMenor: number;
  ponderada: number;
  ultimo: number;
  /** Itens do arquivo sem CMC: o custo cadastrado foi mantido. */
  semCusto: string[];
  /** Itens do arquivo que não aparecem em nenhuma estrutura. */
  foraDasEstruturas: string[];
  /** Códigos do arquivo que são produtos do catálogo (não são insumos). */
  produtos: number;
  /** Itens do arquivo que ainda não estavam cadastrados. */
  novos: number;
};

const arred = (v: number) => Math.round(v * 1e6) / 1e6;

/**
 * Monta o que vai para a aba: o CMC de todos os itens do arquivo, cadastrados
 * ou não (produtos acabados ficam de fora). Item sem CMC só entra se for novo.
 * `uso` = código (maiúsculo) → rótulo usado nas estruturas.
 */
export function montarCmc(entrada: { posicao: PosicaoCmc; insumos: Insumo[]; uso: Map<string, string>; produtos: Set<string> }): PropagacaoCmc {
  const { posicao, uso, produtos } = entrada;
  const cadastro = new Map(entrada.insumos.map((i) => [i.codigo.toUpperCase(), i]));
  const r: PropagacaoCmc = { entradas: [], cimento: null, semMenor: 0, ponderada: 0, ultimo: 0, semCusto: [], foraDasEstruturas: [], produtos: 0, novos: 0 };
  const cim = cmcCimento(posicao);
  const feitos = new Set<string>();

  const lancar = (codigo: string, descricaoArquivo: string, custo: number | null) => {
    const cod = codigo.toUpperCase();
    const atual = cadastro.get(cod);
    const rotulo = uso.get(cod);
    // Mantém a descrição em vigor: o custo das estruturas casa pelo rótulo completo.
    const descricao = atual?.descricao ?? (rotulo && rotulo.includes(" - ") ? rotulo.slice(rotulo.indexOf(" - ") + 3) : descricaoArquivo);
    r.entradas.push({ codigo: atual?.codigo ?? codigo, descricao, custoUnitario: custo === null ? null : arred(custo) });
    if (!atual) r.novos += 1;
    feitos.add(cod);
  };

  for (const item of posicao.itens) {
    const cod = item.codigo.toUpperCase();
    const rotulo = `${item.codigo} - ${item.descricao}`;
    if (produtos.has(cod)) { r.produtos += 1; continue; }
    const usado = uso.has(cod);
    if (!usado) r.foraDasEstruturas.push(rotulo);
    if (ehCimento(item.descricao) && cim.valor !== null) {
      const kg = quilosPorUnidade(item);
      if (kg) { lancar(item.codigo, item.descricao, cim.valor * kg); continue; }
    }
    const c = cmcPonderado(item.periodos);
    if (c.valor === null) {
      r.semCusto.push(rotulo);
      if (!cadastro.has(cod)) lancar(item.codigo, item.descricao, null);
      continue;
    }
    if (c.criterio === "sem-menor") r.semMenor += 1; else if (c.criterio === "ponderada") r.ponderada += 1; else r.ultimo += 1;
    lancar(item.codigo, item.descricao, c.valor);
  }

  if (cim.valor !== null) {
    // Cimentos cadastrados que não vieram no arquivo também recebem o CMC único (R$/kg).
    entrada.insumos.forEach((i) => {
      if (ehCimento(i.descricao) && !feitos.has(i.codigo.toUpperCase())) lancar(i.codigo, i.descricao, cim.valor!);
    });
    r.cimento = { valor: arred(cim.valor), itens: r.entradas.filter((e) => ehCimento(e.descricao)).length };
  }
  return r;
}

const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 4, maximumFractionDigits: 4 });

/** Marca que separa, no resumo gravado, a lista de itens fora das estruturas. */
export const MARCA_FORA = "\nFora das estruturas: ";

export function resumoCmcTexto(r: PropagacaoCmc, periodos: number): string {
  const partes = [`CMC ponderado de ${periodos} períodos levado à coluna CMC Omie de ${r.entradas.length} itens; os produtos que usam esses itens foram reprecificados`];
  const como = [
    r.semMenor ? `${r.semMenor} sem o menor período` : "",
    r.ponderada ? `${r.ponderada} pela média ponderada` : "",
    r.ultimo ? `${r.ultimo} sem estoque no período (CMC mais recente)` : "",
  ].filter(Boolean);
  if (como.length) partes.push(como.join(", "));
  if (r.novos) partes.push(`${r.novos} itens novos cadastrados sem CMC`);
  if (r.cimento) partes.push(`cimento único de ${moeda(r.cimento.valor)}/kg em ${r.cimento.itens} itens`);
  if (r.semCusto.length) partes.push(`${r.semCusto.length} sem CMC no arquivo`);
  if (r.produtos) partes.push(`${r.produtos} produtos acabados ignorados`);
  partes.push(r.foraDasEstruturas.length ? `${r.foraDasEstruturas.length} itens do arquivo não estão em nenhuma estrutura` : "todos os itens do arquivo estão em alguma estrutura");
  return `${partes.join("; ")}.${r.foraDasEstruturas.length ? MARCA_FORA + r.foraDasEstruturas.join(" | ") : ""}`;
}
