import { describe, expect, it } from "vitest";
import { bomExplodidaDoProduto, calcularPreco, custoMPComPerda, premissaComercial, totalMP, type ItemMP } from "./pricing";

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
    const comPerda = custoMPComPerda(itens, 0.01);
    expect(r.custoMP).toBe(comPerda.total);
    expect(r.perdaMP).toBe(comPerda.perda);
    // A perda é arredondada por componente: difere do percentual sobre o total só por centavos.
    expect(Math.abs(comPerda.perda - totalMP(itens) * 0.01)).toBeLessThan(0.05);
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

describe("fórmula do preço: (custo MP + gasto total) ÷ (1 − margem − impostos − comissão − inadimplência)", () => {
  const item = (nome: string, quantidade: number, custoTotal: number) =>
    ({ item: nome, quantidade, unidade: "KG", custoUnitario: custoTotal / quantidade, custoTotal, problemas: [] }) as unknown as ItemMP;
  // 100 kg de cimento + 500 kg de areia + 40 kg de água (fator 0,4) = 640 kg ÷ 2.400 kg/m³
  const itens = [item("CIMENTO CP V", 100, 60), item("AREIA MEDIA", 500, 40)];
  const entrada = { produto: "TB004 - TUBO DE TESTE", cenario: "Venda Normal" as const, itensMP: itens, margem: 0.25, comissao: 0.02, inadimplencia: 0.01, perdaMp: 0.01, naoQualidade: 0.03, custoM3: 780, fatorAguaCimento: 0.4, densidadeConcreto: 2400, frota: false, km: 0, pecasPorEntrega: 1 };

  it("soma custo MP com perda e gasto total, e divide pelos percentuais sem despesas nem custo de produção", () => {
    const r = calcularPreco(entrada);
    // Cada etapa em duas casas: volume 640 ÷ 2.400 = 0,27 m³; rateio 780 × 0,27 = 210,60; não qualidade 3% = 6,32.
    const custoMP = 101;
    const gasto = 216.92;
    expect(r.volumeM3).toBe(0.27);
    expect(r.custoMP).toBe(custoMP);
    expect(r.gastoTotal).toBe(gasto);
    expect(r.custoAbsoluto).toBe(317.92);
    expect(r.somaPercentuais).toBeCloseTo(0.25 + 0.02 + 0.01 + (r.impostos ?? 0), 10);
    expect(r.bloqueios).toEqual([]);
    expect(r.precoBruto).toBeCloseTo((custoMP + gasto) / (1 - r.somaPercentuais), 2);
    expect(Number.isInteger(Math.round(r.precoBruto! * 100 * 1e6) / 1e6)).toBe(true);
  });
  it("o % de despesas e o roteiro de produção não mudam mais o preço", () => {
    expect(calcularPreco({ ...entrada, despesas: 0.4 }).preco).toBe(calcularPreco({ ...entrada, despesas: 0 }).preco);
    expect(calcularPreco({ ...entrada, produto: "ZZ999 - PRODUTO SEM ROTEIRO" }).preco).not.toBeNull();
  });
  it("soma a pintura da premissa ao custo só nos produtos pintados", async () => {
    const { centroCustos, guiaCdc } = await import("@/data");
    const base = { setores: centroCustos.setores, roteiro: centroCustos.roteiro, guia: guiaCdc };
    const pintado = centroCustos.roteiro.find((r) => typeof r.pintura === "number" && r.pintura > 0)!.produto;
    const semPintura = centroCustos.roteiro.find((r) => !r.pintura)!.produto;
    const sem = calcularPreco({ ...entrada, produto: pintado, base });
    const com = calcularPreco({ ...entrada, produto: pintado, base: { ...base, custoPintura: 10 } });
    expect(sem.custoPintura).toBe(0);
    expect(com.custoPintura).toBe(10);
    expect(com.custoAbsoluto - sem.custoAbsoluto).toBeCloseTo(10, 8);
    expect(com.precoBruto! - sem.precoBruto!).toBeCloseTo(10 / (1 - com.somaPercentuais), 1);
    expect(calcularPreco({ ...entrada, produto: semPintura, base: { ...base, custoPintura: 10 } }).custoPintura).toBe(0);
  });
  it("premissa comercial em R$ = preço × (margem + inadimplência + comissão)", () => {
    expect(premissaComercial(400, 0.27, 0.01, 0.01)).toBeCloseTo(116, 8);
    expect(premissaComercial(null, 0.27, 0.01, 0.01)).toBeNull();
  });
  it("sem custo do m³ ou sem volume não há preço", () => {
    expect(calcularPreco({ ...entrada, custoM3: null }).preco).toBeNull();
    expect(calcularPreco({ ...entrada, itensMP: [item("ACO CA50", 10, 50)] }).preco).toBeNull();
  });
});
