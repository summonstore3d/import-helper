import { describe, expect, it } from "vitest";
import { CATEGORIAS_FONTE, TAMANHO_MAXIMO_FONTE, caminhoFonte, nomeSeguro, validarFonte } from "./fontes";

describe("Bases/Fontes", () => {
  it("tem as seis bases pedidas", () => {
    expect(CATEGORIAS_FONTE.map((c) => c.id)).toEqual([
      "produtos", "estruturas", "despesas", "logistica", "salarios", "impostos",
    ]);
  });

  it("gera um caminho próprio por envio, sem acentos nem espaços", () => {
    expect(nomeSeguro("DRE Março 2026 (versão final).xlsx")).toBe("DRE_Marco_2026_versao_final_.xlsx");
    const a = caminhoFonte("despesas", "DRE Março.xlsx", "id-1");
    const b = caminhoFonte("despesas", "DRE Março.xlsx", "id-2");
    expect(a).toBe("despesas/id-1-DRE_Marco.xlsx");
    expect(a).not.toBe(b);
  });

  it("recusa arquivo vazio ou acima de 50 MB", () => {
    expect(validarFonte({ name: "a.xlsx", size: 0 })).toMatch(/vazio/);
    expect(validarFonte({ name: "a.xlsx", size: TAMANHO_MAXIMO_FONTE + 1 })).toMatch(/50 MB/);
    expect(validarFonte({ name: "a.xlsx", size: TAMANHO_MAXIMO_FONTE })).toBeNull();
  });
});
