import * as XLSX from "xlsx-js-style";

export type PlanilhaDespesas = { arquivo: string; abas: { nome: string; linhas: string[][] }[] };

/** Meses com dados na aba que contém o gasto utilizado no rateio. */
export function mesesAnaliseDespesas(planilha: PlanilhaDespesas | null | undefined): string[] {
  const normalizar = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
  const aba = planilha?.abas.find((a) => a.linhas.some((l) => l.some((c) => /^(?:GASTO UTILIZADO|DESPESA UTILIZADA) RATEIO$/.test(normalizar(c).replace(/\s+/g, " ")))));
  if (!aba) return [];
  const ehMes = (texto: string) => /^(JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO|JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)(?:\s*[/.-]?\s*\d{2,4})?$/.test(normalizar(texto));
  const indice = aba.linhas.findIndex((linha) => linha.some(ehMes));
  const cabecalho = aba.linhas[indice];
  if (!cabecalho) return [];
  return cabecalho.filter((celula, coluna) => ehMes(celula) && aba.linhas.slice(indice + 1).some((linha) => /\d/.test(linha[coluna] ?? "")));
}

/** Copia todas as abas com valores formatados, sem recalcular o demonstrativo. */
export async function copiarPlanilhaDespesas(arquivo: Blob, nome: string): Promise<PlanilhaDespesas> {
  const wb = XLSX.read(await arquivo.arrayBuffer(), { type: "array" });
  const abas = wb.SheetNames.map((nome) => {
    const ws = wb.Sheets[nome];
    const linhas = ws ? XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, raw: false, defval: "", blankrows: true }) : [];
    return { nome, linhas };
  });
  if (!abas.some((aba) => aba.linhas.some((linha) => linha.some((celula) => celula !== "")))) throw new Error("A planilha está vazia.");
  return { arquivo: nome, abas };
}
