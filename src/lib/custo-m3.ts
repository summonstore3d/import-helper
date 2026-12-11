import type { PlanilhaDespesas } from "./despesas-planilha";
import { r2, r2pct } from "./arredondar";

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
      const coluna = linha.findIndex((celula) => /^(?:GASTO UTILIZADO|DESPESA UTILIZADA) RATEIO$/.test(celula.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim()));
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
  return r2(r2(despesa) / r2(capacidadeM3));
}

/**
 * Rateio por peça (custo do m³ × volume) mais o custo da não qualidade sobre esse rateio;
 * cada parcela é arredondada para duas casas antes da etapa seguinte.
 */
export function gastoTotalProduto(custoM3: number | null, volumeM3: number | null, naoQualidade = 0): number | null {
  if (custoM3 === null || volumeM3 === null || !Number.isFinite(custoM3) || !Number.isFinite(volumeM3) || custoM3 < 0 || volumeM3 < 0) return null;
  const rateio = r2(r2(custoM3) * r2(volumeM3));
  return r2(rateio + r2(rateio * (Number.isFinite(naoQualidade) && naoQualidade > 0 ? r2pct(naoQualidade) : 0)));
}

/** Percentual explícito do gasto médio total, sem recalcular a taxa do DRE. */
export function percentualGastoMedioTotal(planilha: PlanilhaDespesas | null | undefined): number | null {
  let percentualRateio: number | null = null;
  for (const aba of planilha?.abas ?? []) {
    for (const linha of aba.linhas) {
      let linhaRateio = false;
      const coluna = linha.findIndex((celula) => {
        const rotulo = celula.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
        if (/^(?:GASTO UTILIZADO|DESPESA UTILIZADA) RATEIO$/.test(rotulo)) { linhaRateio = true; return true; }
        return /^(GASTO MEDIO TOTAL|GASTO TOTAL MEDIO)(?: 4 SIGMA)?$/.test(rotulo);
      });
      if (coluna < 0) continue;
      for (const celula of linha.slice(coluna + 1)) {
        const texto = celula.replace(/\s/g, "");
        if (!/^\d+(?:[.,]\d+)?%$/.test(texto)) continue;
        const valor = Number(texto.replace("%", "").replace(",", ".")) / 100;
        if (!Number.isFinite(valor)) continue;
        if (!linhaRateio) return valor;
        percentualRateio ??= valor;
      }
    }
  }
  return percentualRateio;
}