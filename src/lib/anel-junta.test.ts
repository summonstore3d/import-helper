import { describe, expect, it } from "vitest";
import { bom, produtos } from "@/data";
import { aneisDaEstrutura, dnDoProduto, exigeAnelJunta } from "./anel-junta";

/** DN sem anel na estrutura por decisão do usuário (não há anel cadastrado). */
const DN_SEM_ANEL_CADASTRADO = [700, 900];

describe("anel de junta elástica nos produtos PBJE EA2", () => {
  it("tubo DN 300 PBJE EA2 leva 1 anel de borracha de 300", () => {
    const linhas = bom.filter((l) => l.produto === "TB004 - TUBO DN 300 X 2000 X 50 PBJE EA2");
    const anel = linhas.filter((l) => l.item.includes("ANEL DE BORRACHA"));
    expect(anel).toHaveLength(1);
    expect(anel[0]?.item).toBe("9900655 - ANEL DE BORRACHA 300 X 16 MM . 26601");
    expect(anel[0]?.quantidade).toBe(1);
  });

  it("todo tubo e anel PBJE EA2 tem exatamente o anel de borracha do seu DN", () => {
    const alvo = produtos.filter((p) => exigeAnelJunta(p.full));
    expect(alvo.length).toBeGreaterThan(20);
    for (const p of alvo) {
      const dn = dnDoProduto(p.full);
      if (dn === null || DN_SEM_ANEL_CADASTRADO.includes(dn)) continue;
      const aneis = aneisDaEstrutura(bom.filter((l) => l.produto === p.full));
      expect(aneis, p.full).toEqual([dn]);
    }
  });

  it("peça de redução leva o anel do DN maior", () => {
    const aneis = aneisDaEstrutura(bom.filter((l) => l.produto === "TBEX001 - TUBO EXCÊNTRICO DN 1000 X 600 PBJE EA2"));
    expect(aneis).toEqual([1000]);
  });

  it("versão impermeabilizada herda o anel do produto base, sem repetir", () => {
    expect(exigeAnelJunta("AN002 - ANEL DN 600 X 750 X 70 PBJE EA2 - IMPERMEABILIZADO")).toBe(false);
    expect(exigeAnelJunta("TB044 - TUBO DN 300 X 2000 X 45 PBJE PA2")).toBe(false);
  });
});
