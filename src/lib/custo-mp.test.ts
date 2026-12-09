import { describe, expect, it } from "vitest";
import { bomExplodidaDoProduto, calcularPreco, custoMPComPerda, totalMP, type ItemMP } from "./pricing";

const item = (custoTotal: number) => ({ custoTotal }) as ItemMP;

describe("custo de matéria-prima com perda por componente", () => {
  it("soma quantidade × CMC Omie + perda de cada componente", () => {
    const r = custoMPComPerda([item(100), item(50)], 0.01);
    expect(r.materiais).toBeCloseTo(150, 10);
    expect(r.perda).toBeCloseTo(1.5, 10);
    expect(r.total).toBeCloseTo(151.5, 10);
  });
  it("sem perda nas premissas, o custo é só quantidade × CMC Omie", () => {
    expect(custoMPComPerda([item(100), item(50)], 0).total).toBeCloseTo(150, 10);
  });
  it("a fórmula do preço usa o mesmo custo de matéria-prima com perda", () => {
    const produto = "AN002 - ANEL DN 600 X 750 X 70 PBJE EA2 - IMPERMEABILIZADO";
    const itens = bomExplodidaDoProduto(produto);
    const base = { produto, cenario: "Venda Normal", itensMP: itens, margem: 0.25, comissao: 0.01, inadimplencia: 0, frota: false, km: 0, pecasPorEntrega: 1 };
    const r = calcularPreco({ ...base, perdaMp: 0.01 } as Parameters<typeof calcularPreco>[0]);
    expect(r.custoMP).toBeCloseTo(totalMP(itens) * 1.01, 8);
    expect(r.perdaMP).toBeCloseTo(totalMP(itens) * 0.01, 8);
  });
});

describe("custo de produção da pintura (premissa fabril)", () => {
  it("usa o valor por peça da premissa e, sem ela, 0,16 h × custo por hora da Pintura", async () => {
    const { custoPinturaPorPeca } = await import("./correcoes");
    expect(custoPinturaPorPeca(12.5, 80)).toBe(12.5);
    expect(custoPinturaPorPeca(0, 80)).toBeCloseTo(12.8, 10);
    expect(custoPinturaPorPeca(undefined, 80)).toBeCloseTo(12.8, 10);
  });
  it("a premissa alimenta a pintura do roteiro só dos produtos pintados", async () => {
    const { producaoCorrigida } = await import("./correcoes");
    const { centroCustos, guiaCdc } = await import("@/data");
    const base = { setores: centroCustos.setores, roteiro: centroCustos.roteiro, guia: guiaCdc };
    const pintado = centroCustos.roteiro.find((r) => typeof r.pintura === "number" && r.pintura > 0 && producaoCorrigida(r.produto, base).valor !== null)!;
    const semPintura = centroCustos.roteiro.find((r) => !r.pintura && producaoCorrigida(r.produto, base).valor !== null)!;
    const antes = producaoCorrigida(pintado.produto, base);
    const depois = producaoCorrigida(pintado.produto, { ...base, custoPintura: 20 });
    expect(depois.componentes?.pintura).toBe(20);
    expect(depois.valor! - antes.valor!).toBeCloseTo(20 - antes.componentes!.pintura, 8);
    expect(producaoCorrigida(semPintura.produto, { ...base, custoPintura: 20 }).componentes?.pintura).toBe(0);
  });
});
