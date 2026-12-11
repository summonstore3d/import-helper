import { describe, expect, it } from "vitest";
import { alteracoesPremissas, lerPremissas, premissasDoProduto, premissasPadrao, margemDaFamilia, tipoVendaDaFamilia } from "./premissas";
import { margemDoProduto } from "./margens";
import { calcularPreco, parametrosPadrao } from "./pricing";
import { bomExplodidaDoProduto } from "./pricing";

const TUBO = "TB004 - TUBO DN 300 X 2000 X 50 PBJE EA2";

describe("premissas de precificação", () => {
  it("começa sem perda, com inadimplência única de 1% e margem 25% / comissão 1% em toda família", () => {
    const p = premissasPadrao();
    expect(p.perdaMp).toBe(0);
    expect(p.inadimplencia).toBe(0.01);
    expect(margemDaFamilia(p, "TUBO")).toBe(0.25);
    expect(premissasDoProduto(p, TUBO)).toEqual({ perdaMp: 0, naoQualidade: 0, fatorAguaCimento: 0, densidadeConcreto: 0, inadimplencia: 0.01, comissao: 0.01 });
  });

  it("ignora valores inválidos gravados", () => {
    const p = lerPremissas({ perdaMp: 2, inadimplencia: "x", familias: { TUBO: { margem: 0.3, comissao: -1 }, ANEL: { margem: 5 } } });
    expect(p).toEqual({ perdaMp: 0, naoQualidade: 0, capacidadeM3: 0, fatorAguaCimento: 0, densidadeConcreto: 0, custoPintura: 0, inadimplencia: 0.01, faturamentoTonial12Meses: 0, familias: { TUBO: { margem: 0.3 } } });
  });

  it("comissão vem da família do produto e a inadimplência é a mesma para todos", () => {
    const p = lerPremissas({ inadimplencia: 0.02, familias: { TUBO: { comissao: 0.03 } } });
    expect(premissasDoProduto(p, TUBO).comissao).toBe(0.03);
    expect(premissasDoProduto(p, "AN002 - ANEL DE CONCRETO 600").comissao).toBe(0.01);
    expect(premissasDoProduto(p, "AN002 - ANEL DE CONCRETO 600").inadimplencia).toBe(0.02);
  });

  it("margem individual do produto vence a margem da família", () => {
    expect(margemDoProduto(TUBO, {}, 0.3)).toBe(0.3);
    expect(margemDoProduto(TUBO, { TB004: 0.2 }, 0.3)).toBe(0.2);
  });

  it("perda de matéria-prima acresce só o custo de materiais", () => {
    const padrao = parametrosPadrao();
    const base = { produto: TUBO, cenario: "Venda com Base Reduzida" as const, itensMP: bomExplodidaDoProduto(TUBO), margem: 0.25, comissao: 0.01, inadimplencia: 0.01, custoM3: 780, fatorAguaCimento: 0.38, densidadeConcreto: 2400, frota: false, km: padrao.km, pecasPorEntrega: padrao.pecasPorEntrega };
    const sem = calcularPreco(base);
    const com = calcularPreco({ ...base, perdaMp: 0.05 });
    expect(sem.perdaMP).toBe(0);
    // Perda arredondada por componente: difere do percentual sobre o total só por centavos.
    expect(com.custoMP).toBeCloseTo(sem.custoMP * 1.05, 1);
    expect(com.perdaMP).toBeCloseTo(sem.custoMP * 0.05, 1);
    expect(com.custoMP).toBe(Math.round((sem.custoMP + com.perdaMP) * 100) / 100);
    expect(com.gastoTotal).toBe(sem.gastoTotal);
    expect(com.preco ?? 0).toBeGreaterThan(sem.preco ?? 0);
  });

  it("custo da não qualidade acresce só o gasto total (premissa × gasto total)", () => {
    const padrao = parametrosPadrao();
    const base = { produto: TUBO, cenario: "Venda com Base Reduzida" as const, itensMP: bomExplodidaDoProduto(TUBO), margem: 0.25, comissao: 0.01, inadimplencia: 0.01, custoM3: 780, fatorAguaCimento: 0.38, densidadeConcreto: 2400, frota: false, km: padrao.km, pecasPorEntrega: padrao.pecasPorEntrega };
    const sem = calcularPreco(base);
    const com = calcularPreco({ ...base, naoQualidade: 0.04 });
    expect(sem.custoNaoQualidade).toBe(0);
    expect(com.custoMP).toBe(sem.custoMP);
    expect(sem.gastoTotal ?? 0).toBeGreaterThan(0);
    expect(com.custoNaoQualidade).toBeCloseTo((sem.gastoTotal ?? 0) * 0.04, 6);
    expect(com.gastoTotal).toBeCloseTo((sem.gastoTotal ?? 0) * 1.04, 6);
    expect(com.custoAbsoluto).toBeCloseTo(sem.custoMP + (sem.gastoTotal ?? 0) * 1.04, 6);
  });

  it("gera uma linha de log por premissa alterada", () => {
    const antes = premissasPadrao();
    const depois = lerPremissas({ perdaMp: 0.03, inadimplencia: 0.01, familias: { TUBO: { margem: 0.3, comissao: 0.01 } } });
    expect(alteracoesPremissas(antes, depois)).toEqual([
      { registro: "Premissas fabris", campo: "Perda de matéria-prima e insumos", valorAnterior: "0%", valorNovo: "3%" },
      { registro: "Família TUBO", campo: "Margem da família", valorAnterior: "25%", valorNovo: "30%" },
    ]);
  });

  it("tipo de venda da família é lido, validado e registrado no log", () => {
    const antes = lerPremissas({ familias: { TUBO: { tipoVenda: "Venda Normal" }, ANEL: { tipoVenda: "Qualquer" } } });
    expect(tipoVendaDaFamilia(antes, "TUBO")).toBe("Venda Normal");
    expect(tipoVendaDaFamilia(antes, "ANEL")).toBeUndefined();
    const depois = lerPremissas({ familias: { TUBO: { tipoVenda: "Venda com Material Via Tonial" } } });
    expect(alteracoesPremissas(antes, depois)).toEqual([{ registro: "Família TUBO", campo: "Tipo de venda da família", valorAnterior: "Venda normal", valorNovo: "Simples Nacional" }]);
  });

  it("o tipo de venda muda o imposto do produto", () => {
    const base = { produto: TUBO, itensMP: bomExplodidaDoProduto(TUBO), margem: 0.25, ...premissasDoProduto(premissasPadrao(), TUBO), custoM3: 780, fatorAguaCimento: 0.38, densidadeConcreto: 2400, frota: false, km: 0, pecasPorEntrega: 1 };
    const reduzida = calcularPreco({ ...base, cenario: "Venda com Base Reduzida" });
    const normal = calcularPreco({ ...base, cenario: "Venda Normal" });
    expect(reduzida.impostos).toBeCloseTo(0.1793, 4);
    expect(normal.impostos).toBeCloseTo(0.2293, 4);
    expect(normal.preco).toBeGreaterThan(reduzida.preco ?? 0);
  });
});

import { alteracoesPremissas as alteracoesDesc, descontoDaFamilia, lerPremissas as lerDesc } from "./premissas";

describe("desconto da família", () => {
  it("lê o desconto gravado e ignora o que passa de 30%", () => {
    const p = lerDesc({ familias: { TUBO: { desconto: 0.05 }, ANEL: { desconto: 0.4 } } });
    expect(descontoDaFamilia(p, "TUBO")).toBe(0.05);
    expect(descontoDaFamilia(p, "ANEL")).toBeUndefined();
  });

  it("registra a alteração do desconto da família", () => {
    const antes = lerDesc({ familias: { TUBO: { desconto: 0.05 } } });
    const depois = lerDesc({ familias: { TUBO: { desconto: 0.08 } } });
    expect(alteracoesDesc(antes, depois)).toEqual([{ registro: "Família TUBO", campo: "Desconto da família", valorAnterior: "5%", valorNovo: "8%" }]);
  });
});

describe("capacidade fabril", () => {
  it("começa em zero, lê o volume gravado e ignora valor negativo", () => {
    expect(lerDesc({}).capacidadeM3).toBe(0);
    expect(lerDesc({ capacidadeM3: 1800 }).capacidadeM3).toBe(1800);
    expect(lerDesc({ capacidadeM3: -5 }).capacidadeM3).toBe(0);
  });

  it("registra a alteração da capacidade fabril", () => {
    expect(alteracoesDesc(lerDesc({}), lerDesc({ capacidadeM3: 1800 }))).toEqual([{ registro: "Premissas fabris", campo: "Capacidade fabril (m³ por mês)", valorAnterior: "0 m³", valorNovo: "1800 m³" }]);
  });
});

describe("fator de água/cimento e densidade do concreto adensado", () => {
  it("começam em zero, leem o valor gravado e ignoram valor negativo", () => {
    expect(lerDesc({}).fatorAguaCimento).toBe(0);
    expect(lerDesc({}).densidadeConcreto).toBe(0);
    expect(lerDesc({ fatorAguaCimento: 0.45, densidadeConcreto: 2400 })).toMatchObject({ fatorAguaCimento: 0.45, densidadeConcreto: 2400 });
    expect(lerDesc({ fatorAguaCimento: -1, densidadeConcreto: -2400 })).toMatchObject({ fatorAguaCimento: 0, densidadeConcreto: 0 });
  });

  it("registra a alteração de cada uma", () => {
    expect(alteracoesDesc(lerDesc({}), lerDesc({ fatorAguaCimento: 0.45, densidadeConcreto: 2400 }))).toEqual([
      { registro: "Premissas fabris", campo: "Fator de água/cimento", valorAnterior: "0", valorNovo: "0.45" },
      { registro: "Premissas fabris", campo: "Densidade do concreto adensado (kg/m³)", valorAnterior: "0 kg/m³", valorNovo: "2400 kg/m³" },
    ]);
  });
});

describe("faturamento Tonial dos últimos 12 meses", () => {
  it("começa em zero, lê o valor em reais e ignora valores inválidos", () => {
    expect(lerDesc({}).faturamentoTonial12Meses).toBe(0);
    expect(lerDesc({ faturamentoTonial12Meses: 1250000.75 }).faturamentoTonial12Meses).toBe(1250000.75);
    expect(lerDesc({ faturamentoTonial12Meses: -1 }).faturamentoTonial12Meses).toBe(0);
    expect(lerDesc({ faturamentoTonial12Meses: "1250000" }).faturamentoTonial12Meses).toBe(0);
  });

  it("registra a alteração sem incluir o faturamento nas premissas do preço", () => {
    const antes = lerDesc({});
    const depois = lerDesc({ faturamentoTonial12Meses: 1250000.75 });
    expect(alteracoesDesc(antes, depois)).toEqual([{ registro: "Premissas comerciais", campo: "Faturamento Tonial — últimos 12 meses", valorAnterior: "R$ 0,00", valorNovo: "R$ 1.250.000,75" }]);
    expect(premissasDoProduto(depois, TUBO)).not.toHaveProperty("faturamentoTonial12Meses");
  });
});

describe("propagação ao salvar premissas", () => {
  it("replica margem e desconto só das famílias alteradas no salvamento", async () => {
    const { familiasAlteradas, lerPremissas: ler } = await import("./premissas");
    const antes = ler({ familias: { TUBO: { margem: 0.25, desconto: 0.05 }, ANEL: { margem: 0.25 }, TAMPA: { margem: 0.3, desconto: 0.1 } } });
    const depois = ler({ perdaMp: 0.02, familias: { TUBO: { margem: 0.28, desconto: 0.05 }, ANEL: { margem: 0.25, desconto: 0.08 }, TAMPA: { margem: 0.3, desconto: 0.1 } } });
    expect(familiasAlteradas(antes, depois)).toEqual({ margem: [{ familia: "TUBO", valor: 0.28 }], desconto: [{ familia: "ANEL", valor: 0.08 }] });
    expect(familiasAlteradas(antes, antes)).toEqual({ margem: [], desconto: [] });
  });
});
