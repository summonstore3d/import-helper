import { describe, expect, it } from "vitest";
import { volumeConcreto } from "./volume-concreto";

const TB004 = [
  { item: "9900430 - ROLO FERRO CA60 5,00MM.26611", quantidade: 1.848, unidade: "KG" },
  { item: "9902291 - CIMENTO CP5.46.02.26606", quantidade: 39.15, unidade: "KG" },
  { item: "9900454 - AREIA RG.12463/15-10/302.26603", quantidade: 197.1, unidade: "KG" },
  { item: "9900460 - BRITA ZERO - 26604", quantidade: 87.75, unidade: "KG" },
  { item: "9905452 - ESPACADOR DPV 25", quantidade: 3, unidade: "UN" },
  { item: "9900655 - ANEL DE BORRACHA 300 X 16 MM . 26601", quantidade: 1, unidade: "UN" },
];

describe("volume aproximado de concreto", () => {
  it("soma cimento, agregados e água (fator × cimento) e divide pela densidade; aço, anel e espaçador ficam fora", () => {
    const v = volumeConcreto(TB004, 0.45, 2400);
    expect(v?.aguaKg).toBeCloseTo(17.6175, 6);
    expect(v?.massaKg).toBeCloseTo(341.6175, 6);
    expect(v?.volumeM3).toBeCloseTo(341.6175 / 2400, 9);
  });

  it("não calcula sem fator, sem densidade ou sem cimento na estrutura", () => {
    expect(volumeConcreto(TB004, 0, 2400)).toBeNull();
    expect(volumeConcreto(TB004, 0.45, 0)).toBeNull();
    expect(volumeConcreto(TB004.filter((l) => !l.item.includes("CIMENTO")), 0.45, 2400)).toBeNull();
  });
});
