import type { PlanilhaDespesas } from "./despesas-planilha";

/** Lê valores formatados do Excel tanto em pt-BR quanto em en-US. */
function valorMonetario(texto: string): number | null {
  if (!texto.trim() || texto.includes("%")) return null;
  const limpo = texto.replace(/R\$|\s/g, "");
  if (!/^-?[\d.,]+$/.test(limpo)) return null;
  const decimal = Math.max(limpo.lastIndexOf(","), limpo.lastIndexOf("."));
  const casas = decimal >= 0 ? limpo.length - decimal - 1 : 0;
  const normalizado = casas === 2
    ? `${limpo.slice(0, decimal).replace(/[.,]/g, "")}.${limpo.slice(decimal + 1)}`
    : limpo.replace(/[.,]/g, "");
  const valor = Number(normalizado);
  return Number.isFinite(valor) && valor >= 0 ? valor : null;
}

/** Usa a linha explícita da planilha propagada; não substitui por totais do DRE. */
export function despesaUtilizadaRateio(planilha: PlanilhaDespesas | null | undefined): number | null {
  for (const aba of planilha?.abas ?? []) {
    for (const linha of aba.linhas) {
      const coluna = linha.findIndex((celula) => celula.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim() === "DESPESA UTILIZADA RATEIO");
      if (coluna < 0) continue;
      for (const celula of linha.slice(coluna + 1)) {
        const valor = valorMonetario(celula);
        if (valor !== null) return valor;
      }
    }
  }
  return null;
}

export function custoM3Calculado(despesa: number | null, capacidadeM3: number): number | null {
  if (despesa === null || !Number.isFinite(despesa) || despesa < 0 || !Number.isFinite(capacidadeM3) || capacidadeM3 <= 0) return null;
  return despesa / capacidadeM3;
}