import { describe, expect, it } from "vitest";
import { r2, r2pct, somar2 } from "./arredondar";
import { custoMPComPerda, premissaComercial } from "./pricing";
import { custearItem } from "./correcoes";
import { volumeConcreto } from "./volume-concreto";
import { custoM3Calculado, gastoTotalProduto } from "./custo-m3";
import { moneyPreciso, pct, qtd } from "./format";

describe("no máximo duas casas decimais em cada etapa", () => {
  it("arredonda valores e percentuais para duas casas", () => {
    expect(r2(1.005)).toBe(1.01);
    expect(r2(1.848)).toBe(1.85);
    expect(r2(-2.345)).toBe(-2.35);
    expect(r2pct(0.228948)).toBe(0.2289);
    expect(somar2([0.1, 0.2])).toBe(0.3);
  });

  it("custeia cada componente com quantidade, custo unitário e total em duas casas", () => {
    const item = custearItem({ item: "X - sem cadastro", tipo: "Matéria Prima", quantidade: 1.848, unidade: "KG", custoUnitario: 6.144, custoTotal: null });
    expect(item.custoTotal).toBe(r2(1.85 * 6.14));
  });

  it("arredonda a perda de cada componente antes de somar", () => {
    const itens = [1.004, 1.004].map((custoTotal) => ({ item: "a", tipo: "MP", quantidade: 1, unidade: "KG", custoUnitario: 1, custoTotal, custoTotalPlanilha: null, problemas: [] }));
    expect(custoMPComPerda(itens, 0.5)).toEqual({ materiais: 2, perda: 1, total: 3 });
  });

  it("arredonda água, massa e volume do concreto", () => {
    const v = volumeConcreto([{ item: "CIMENTO", quantidade: 39.15, unidade: "KG" }, { item: "AREIA", quantidade: 284.85, unidade: "KG" }], 0.38, 2400);
    expect(v).toEqual({ cimentoKg: 39.15, agregadosKg: 284.85, aguaKg: 14.88, massaKg: 338.88, volumeM3: 0.14 });
  });

  it("arredonda o custo do m³, o rateio e a não qualidade", () => {
    expect(custoM3Calculado(898260.62, 1150)).toBe(781.1);
    expect(gastoTotalProduto(781.1, 0.14, 0.03)).toBe(r2(109.35 + 3.28));
    expect(premissaComercial(423.69, 0.25, 0.02, 0.01)).toBe(118.63);
  });

  it("nunca exibe mais de duas casas", () => {
    expect(qtd(1.848)).toBe("1,85");
    expect(pct(0.228948, 4)).toBe("22,89%");
    expect(moneyPreciso(0.07082)).toMatch(/0,07$/);
  });
});
