import * as XLSX from "xlsx-js-style";
import type { Planilha } from "./propagar-fontes";

/** Todas as abas do arquivo como matrizes de células (valores, não fórmulas). */
export async function lerPlanilhas(arquivo: Blob): Promise<Planilha[]> {
  const wb = XLSX.read(await arquivo.arrayBuffer(), { type: "array" });
  return wb.SheetNames.map((nome) => {
    const ws = wb.Sheets[nome];
    return { nome, linhas: ws ? (XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null }) as unknown[][]) : [] };
  });
}
