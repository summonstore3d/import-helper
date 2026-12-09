import { tetoValido, type TetosDesconto } from "./descontos";
import { margemValida, type MargensProdutos } from "./margens";
import type { Planilha } from "./propagar-fontes";

/** Linha da planilha de margens e descontos; `null` = célula sem valor (mantém o que está gravado). */
export type LinhaMargemDesconto = { codigo: string; margem: number | null; teto: number | null };
export type GravacaoMargemDesconto = { codigo: string; margem?: number; teto?: number };
export type ResumoMargensDescontos = {
  margens: number;
  tetos: number;
  iguais: number;
  semValor: number;
  /** Margem zerada no arquivo: recebeu a margem da família. */
  margemDaFamilia: number;
  /** Desconto máximo zerado no arquivo: recebeu o teto de 5%. */
  tetoZerado: number;
  invalidos: string[];
  foraDoCatalogo: string[];
};

const norm = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();

function numero(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const texto = v.replace("%", "").trim();
  if (!texto) return null;
  const n = Number(texto.includes(",") ? texto.replace(/\./g, "").replace(",", ".") : texto);
  return Number.isFinite(n) ? n : null;
}

/** Percentual digitado como 12 vira 0,12; a coluna inteira segue a mesma escala. */
function escalar(valores: (number | null)[]) {
  const emPercentual = valores.some((v) => v !== null && v > 1);
  return valores.map((v) => (v === null ? null : emPercentual ? Math.round(v * 1e6) / 1e8 : v));
}

/**
 * Lê a planilha de margens e descontos: código do produto, "Margem (%)" (coluna E)
 * e o desconto máximo do vendedor (coluna J). As colunas são achadas pelo cabeçalho
 * e, na falta dele, pela posição E e J.
 */
export function lerMargensDescontos(planilhas: Planilha[]): LinhaMargemDesconto[] | null {
  for (const { linhas } of planilhas) {
    const topo = linhas.findIndex((l, i) => i < 15 && l.some((c) => norm(c) === "ID" || norm(c).startsWith("CODIGO")) && l.some((c) => norm(c).includes("MARGEM")));
    if (topo < 0) continue;
    const cab = (linhas[topo] ?? []).map(norm);
    const colId = cab.findIndex((c) => c === "ID" || c.startsWith("CODIGO"));
    const colMargem = cab.findIndex((c) => c.includes("MARGEM"));
    const achada = cab.findIndex((c) => c.includes("TETO") || (c.includes("DESCONTO") && /MAX|VENDEDOR/.test(c)));
    const colTeto = achada >= 0 ? achada : 9;
    const corpo = linhas.slice(topo + 1).filter((l) => norm(l[colId]));
    if (!corpo.length) continue;
    const margens = escalar(corpo.map((l) => numero(l[colMargem])));
    const tetos = escalar(corpo.map((l) => numero(l[colTeto])));
    return corpo.map((l, i) => ({ codigo: String(l[colId]).trim(), margem: margens[i] ?? null, teto: tetos[i] ?? null }));
  }
  return null;
}

/** Teto gravado quando o desconto máximo vem zerado na planilha. */
export const TETO_QUANDO_ZERADO = 0.05;

/**
 * Compara o arquivo com o que está gravado e devolve só o que muda.
 * Célula em branco mantém o valor atual; margem 0% vira a margem da família
 * (Premissas Precificação) e desconto 0% vira 5%; valor fora dos limites é ignorado.
 */
export function montarMargensDescontos(e: { linhas: LinhaMargemDesconto[]; codigos: string[]; margens: MargensProdutos; tetos: TetosDesconto; margemDaFamilia: (codigo: string) => number }) {
  const cadastrados = new Map(e.codigos.map((c) => [c.toUpperCase(), c]));
  const gravar: GravacaoMargemDesconto[] = [];
  const resumo: ResumoMargensDescontos = { margens: 0, tetos: 0, iguais: 0, semValor: 0, margemDaFamilia: 0, tetoZerado: 0, invalidos: [], foraDoCatalogo: [] };
  for (const l of e.linhas) {
    const codigo = cadastrados.get(l.codigo.toUpperCase());
    if (!codigo) {
      resumo.foraDoCatalogo.push(l.codigo);
      continue;
    }
    const margem = l.margem === 0 ? e.margemDaFamilia(codigo) : l.margem;
    const teto = l.teto === 0 ? TETO_QUANDO_ZERADO : l.teto;
    if (l.margem === 0) resumo.margemDaFamilia += 1;
    if (l.teto === 0) resumo.tetoZerado += 1;
    if (margem === null && teto === null) resumo.semValor += 1;
    if ((margem !== null && !margemValida(margem)) || (teto !== null && !tetoValido(teto))) resumo.invalidos.push(codigo);
    const item: GravacaoMargemDesconto = { codigo };
    if (margem !== null && margemValida(margem) && e.margens[codigo] !== margem) item.margem = margem;
    if (teto !== null && tetoValido(teto) && e.tetos[codigo] !== teto) item.teto = teto;
    if (item.margem !== undefined) resumo.margens += 1;
    if (item.teto !== undefined) resumo.tetos += 1;
    if (item.margem !== undefined || item.teto !== undefined) gravar.push(item);
    else if (margem !== null || teto !== null) resumo.iguais += 1;
  }
  return { gravar, resumo };
}

const lista = (codigos: string[]) => `${codigos.slice(0, 8).join(", ")}${codigos.length > 8 ? "…" : ""}`;

export function resumoMargensDescontosTexto(r: ResumoMargensDescontos) {
  const partes = [
    r.margens || r.tetos
      ? `Margem atualizada em ${r.margens} ${r.margens === 1 ? "produto" : "produtos"} e teto de desconto em ${r.tetos}`
      : "Margens e tetos já estavam iguais ao arquivo",
    r.iguais ? `${r.iguais} sem alteração` : "",
    r.margemDaFamilia ? `${r.margemDaFamilia} com margem zerada no arquivo ${r.margemDaFamilia === 1 ? "recebeu" : "receberam"} a margem da família` : "",
    r.tetoZerado ? `${r.tetoZerado} com desconto zerado no arquivo ${r.tetoZerado === 1 ? "recebeu" : "receberam"} teto de 5%` : "",
    r.semValor ? `${r.semValor} sem valor no arquivo mantidos` : "",
    r.invalidos.length ? `${r.invalidos.length} com valor fora do limite ignorados (${lista(r.invalidos)})` : "",
    r.foraDoCatalogo.length ? `${r.foraDoCatalogo.length} ${r.foraDoCatalogo.length === 1 ? "código não cadastrado ignorado" : "códigos não cadastrados ignorados"} (${lista(r.foraDoCatalogo)})` : "",
  ];
  return `${partes.filter(Boolean).join("; ")}.`;
}
