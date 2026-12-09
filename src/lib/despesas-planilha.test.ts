import { expect, it } from "vitest";
import * as XLSX from "xlsx-js-style";
import { copiarPlanilhaDespesas } from "./despesas-planilha";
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
