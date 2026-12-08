import { describe, expect, it } from "vitest";
import { CRITERIOS, PARAMETROS_PADRAO, type Relatorio, type ResultadoCriterio } from "./auditor";
import { montarContexto, OCORRENCIAS_NO_FOCO, OCORRENCIAS_POR_CRITERIO, pedidoSchema, TAMANHO_MAXIMO_CONTEXTO } from "./auditor-assistente";

const c0 = CRITERIOS[0]!;
const c1 = CRITERIOS[1]!;
const ocorrencias = (n: number, prefixo: string) => Array.from({ length: n }, (_, i) => ({ alvo: `${prefixo}${String(i + 1).padStart(3, "0")}`, detalhe: "peso 10% acima" }));

function relatorio(resultados: ResultadoCriterio[]): Relatorio {
  return { status: "Reprovado", resultados, falhas: 1, alertas: 0, ativos: resultados.length, grupos: [], assinatura: "x" };
}

describe("contexto do assistente do auditor", () => {
  it("leva o status, os parâmetros e as ocorrências com falha antes dos critérios OK", () => {
    const texto = montarContexto(
      relatorio([
        { criterio: c0, situacao: "ok", ocorrencias: [] },
        { criterio: c1, situacao: "falha", ocorrencias: ocorrencias(2, "TB") },
      ]),
      PARAMETROS_PADRAO,
    );
    expect(texto).toContain("STATUS GERAL: Reprovado");
    expect(texto).toContain("Variação máxima de uma fonte de dados: 5%");
    expect(texto).toContain("TB001: peso 10% acima");
    expect(texto.indexOf(`[FALHA] ${c1.nome}`)).toBeLessThan(texto.indexOf(`[OK] ${c0.nome}`));
  });

  it("limita as ocorrências por critério e avisa quantas ficaram de fora", () => {
    const texto = montarContexto(relatorio([{ criterio: c0, situacao: "falha", ocorrencias: ocorrencias(OCORRENCIAS_POR_CRITERIO + 7, "AN") }]), PARAMETROS_PADRAO);
    expect(texto).toContain(`AN${String(OCORRENCIAS_POR_CRITERIO).padStart(3, "0")}:`);
    expect(texto).not.toContain(`AN${String(OCORRENCIAS_POR_CRITERIO + 1).padStart(3, "0")}:`);
    expect(texto).toContain("e mais 7 ocorrências");
  });

  it("o critério em foco vem primeiro e leva mais ocorrências", () => {
    const texto = montarContexto(
      relatorio([
        { criterio: c0, situacao: "falha", ocorrencias: ocorrencias(3, "AN") },
        { criterio: c1, situacao: "alerta", ocorrencias: ocorrencias(OCORRENCIAS_POR_CRITERIO + 5, "TB") },
      ]),
      PARAMETROS_PADRAO,
      c1.id,
    );
    expect(texto).toContain(`TB${String(OCORRENCIAS_POR_CRITERIO + 5).padStart(3, "0")}:`);
    expect(texto.indexOf(c1.nome)).toBeLessThan(texto.indexOf(c0.nome));
    expect(OCORRENCIAS_NO_FOCO).toBeGreaterThan(OCORRENCIAS_POR_CRITERIO);
  });

  it("nunca passa do tamanho máximo", () => {
    const grande = CRITERIOS.map((criterio) => ({ criterio, situacao: "falha" as const, ocorrencias: Array.from({ length: 400 }, (_, i) => ({ alvo: `P${i}`, detalhe: "x".repeat(300) })) }));
    expect(montarContexto(relatorio(grande), PARAMETROS_PADRAO).length).toBeLessThanOrEqual(TAMANHO_MAXIMO_CONTEXTO);
  });

  it("recusa pedido sem pergunta ou com conversa longa demais", () => {
    expect(pedidoSchema.safeParse({ mensagens: [], contexto: "x" }).success).toBe(false);
    expect(pedidoSchema.safeParse({ mensagens: [{ papel: "usuario", texto: "   " }], contexto: "x" }).success).toBe(false);
    expect(pedidoSchema.safeParse({ mensagens: Array.from({ length: 25 }, () => ({ papel: "usuario", texto: "oi" })), contexto: "x" }).success).toBe(false);
    expect(pedidoSchema.safeParse({ mensagens: [{ papel: "usuario", texto: "Por que reprovou?" }], contexto: "x" }).success).toBe(true);
  });
});
