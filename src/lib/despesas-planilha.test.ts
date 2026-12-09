import { expect, it } from "vitest";
import * as XLSX from "xlsx-js-style";
import { copiarPlanilhaDespesas, mesesAnaliseDespesas } from "./despesas-planilha";
it("conta os oito meses de abril a novembro da planilha de rateio, não o demonstrativo antigo", () => {
  const meses = ["ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO"];
  const planilha = { arquivo: "Despesas.xlsx", abas: [{ nome: "Despesas", linhas: [["GRUPO", "SUBTIPO", ...meses, "MÉDIA 8M", "% S/ FATURAMENTO"], ["RECEITA", "FATURAMENTO", ...meses.map(() => "1,000.00"), "1,000.00", "100%"], ["GASTO UTILIZADO RATEIO"]] }] };
  expect(mesesAnaliseDespesas(planilha)).toEqual(meses);
  expect(mesesAnaliseDespesas(planilha)).toHaveLength(8);
});
it("não conta meses vazios, médias ou abas sem a linha de rateio", () => {
  expect(mesesAnaliseDespesas({ arquivo: "Despesas.xlsx", abas: [{ nome: "Despesas", linhas: [["ABRIL", "MAIO", "MÉDIA 2M"], ["100.00", "", "100.00"], ["GASTO UTILIZADO RATEIO"]] }] })).toEqual(["ABRIL"]);
  expect(mesesAnaliseDespesas(null)).toEqual([]);
  expect(mesesAnaliseDespesas({ arquivo: "Resumo.xlsx", abas: [{ nome: "Resumo", linhas: [["ABRIL"], ["100.00"]] }] })).toEqual([]);
});
it("copia todas as abas sem exigir Geral, preservando células e linhas vazias", async () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([["Conta", "Taxa"], [], ["Despesa", 0.2]]);
  const taxa = ws["B3"];
  if (taxa) taxa.z = "0.00%";
  XLSX.utils.book_append_sheet(wb, ws, "Despesas");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Outra aba", 123]]), "Resumo");
  const resultado = await copiarPlanilhaDespesas(new Blob([XLSX.write(wb, { type: "array", bookType: "xlsx" })]), "Despesas.xlsx");
  expect(resultado.abas).toEqual([
    { nome: "Despesas", linhas: [["Conta", "Taxa"], ["", ""], ["Despesa", "20.00%"]] },
    { nome: "Resumo", linhas: [["Outra aba", "123"]] },
  ]);
});
it("rejeita uma planilha sem dados", async () => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([]), "Vazia");
  await expect(copiarPlanilhaDespesas(new Blob([XLSX.write(wb, { type: "array", bookType: "xlsx" })]), "Vazia.xlsx")).rejects.toThrow("vazia");
});
