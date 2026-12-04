import { describe, expect, it } from "vitest";
import { bom } from "@/data";
import { KG_CONCRETO_POR_M3, TAMPAS_PELO_TRACO, quantidadesTraco, volumeTampa } from "./traco-tampa";

const qtd = (v: number) => Object.fromEntries(quantidadesTraco(v).map((t) => [t.grupo, t.quantidade]));

describe("traço das tampas", () => {
  it("usa 1030 de areia, 320 de brita 0, 650 de brita 1 e 330 de cimento por m³", () => {
    expect(qtd(1)).toEqual({ AREIA: 1030, "BRITA ZERO": 320, "BRITA 01": 650, CIMENTO: 330 });
    expect(KG_CONCRETO_POR_M3).toBe(2330);
  });

  it("calcula o volume pelas dimensões do nome", () => {
    expect(volumeTampa("TAMP051 - TAMPA 1200 x 500 x 50 MM")).toBeCloseTo(0.03, 6);
    expect(volumeTampa("TAMP047 - TAMPA 1600 X 3200 X 250MM - LISA")).toBeCloseTo(1.28, 6);
    expect(qtd(0.03)).toEqual({ AREIA: 30.9, "BRITA ZERO": 9.6, "BRITA 01": 19.5, CIMENTO: 9.9 });
  });

  it("desconta furos com medida informada", () => {
    expect(volumeTampa("TAMP048 - TAMPA 1500 X 1800 X 150MM C/ FURO 600 x 1200 MM")).toBeCloseTo(0.297, 6);
    expect(volumeTampa("TAMP060 - TAMPA 1000 X 1000 X 200 MM C/ FURO DN 600")).toBeCloseTo(0.2 - Math.PI * 0.09 * 0.2, 6);
    expect(volumeTampa("TAMP038 - TAMPA CIRCULAR 1000 X 150 MM C/ TAMPA FFº DN 600")).toBeCloseTo(Math.PI * (0.25 - 0.09) * 0.15, 6);
  });

  it("as tampas cadastradas pelo traço têm a estrutura igual ao cálculo", () => {
    const produtos = new Set(bom.map((l) => l.produto).filter((p) => TAMPAS_PELO_TRACO.has(p.split(" - ")[0] ?? "")));
    expect(produtos.size).toBe(TAMPAS_PELO_TRACO.size);
    for (const produto of produtos) {
      const volume = volumeTampa(produto);
      expect(volume, produto).not.toBeNull();
      for (const t of quantidadesTraco(volume ?? 0)) {
        const linhas = bom.filter((l) => l.produto === produto && l.item === t.item);
        expect(linhas.map((l) => l.quantidade), `${produto} · ${t.grupo}`).toEqual([t.quantidade]);
      }
    }
  });
});
