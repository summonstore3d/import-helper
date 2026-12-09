import { describe, expect, it } from "vitest";
import { BASES_FONTE, CATEGORIAS_FONTE, TAMANHO_MAXIMO_FONTE, caminhoFonte, nomeSeguro, validarFonte } from "./fontes";

describe("Bases/Fontes", () => {
  it("tem as bases pedidas", () => {
    expect(CATEGORIAS_FONTE.map((c) => c.id)).toEqual([
      "produtos", "estruturas", "insumos", "despesas", "logistica", "salarios", "impostos", "margens_descontos",
    ]);
  });

  it("gera um caminho próprio por envio, sem acentos nem espaços", () => {
    expect(nomeSeguro("DRE Março 2026 (versão final).xlsx")).toBe("DRE_Marco_2026_versao_final_.xlsx");
    const a = caminhoFonte("despesas", "DRE Março.xlsx", "id-1");
    const b = caminhoFonte("despesas", "DRE Março.xlsx", "id-2");
    expect(a).toBe("despesas/id-1-DRE_Marco.xlsx");
    expect(a).not.toBe(b);
  });

  it("agrupa produtos e estruturas sem perder os IDs do histórico", () => {
    expect(BASES_FONTE).toHaveLength(5);
    expect(BASES_FONTE.find((b) => b.id === "produtos")?.categorias).toEqual(["produtos", "estruturas"]);
    expect(BASES_FONTE.find((b) => b.id === "insumos")?.nome).toBe("Matéria-prima e Insumos");
    expect(BASES_FONTE.flatMap((b) => b.categorias)).toEqual(CATEGORIAS_FONTE.map((c) => c.id).filter((id) => id !== "salarios" && id !== "logistica"));
  });

  it("recusa arquivo vazio ou acima de 50 MB", () => {
    expect(validarFonte({ name: "a.xlsx", size: 0 })).toMatch(/vazio/);
    expect(validarFonte({ name: "a.xlsx", size: TAMANHO_MAXIMO_FONTE + 1 })).toMatch(/50 MB/);
    expect(validarFonte({ name: "a.xlsx", size: TAMANHO_MAXIMO_FONTE })).toBeNull();
  });

  it("guarda a base de margens e descontos em um caminho independente", () => {
    expect(caminhoFonte("margens_descontos", "Margens.xlsx", "id-3")).toBe("margens_descontos/id-3-Margens.xlsx");
  });
});
