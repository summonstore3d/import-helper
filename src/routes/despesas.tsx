import { createFileRoute } from "@tanstack/react-router";
import { useEdicao } from "@/lib/acesso";
import { useMemo, useState } from "react";
import { Truck } from "lucide-react";
import { isNum, money, pct } from "@/lib/format";
import { CONTAS_DO_FRETE, despesasPonderadas, ehContaDoFrete, totaisPorMes } from "@/lib/correcoes";
import { KPI, PageHeader, Panel, RealTag, Td, Th } from "@/components/ui-kit";
import { usePrototype } from "@/state/prototype";
import { Button } from "@/components/ui/button";
import { EditLockBanner } from "@/components/EditLockBanner";
import { despesaUtilizadaRateio, percentualGastoMedioTotal } from "@/lib/custo-m3";
import { mesesAnaliseDespesas } from "@/lib/despesas-planilha";
export const Route = createFileRoute("/despesas")({
  head: () => ({
    meta: [
      { title: "Despesas mensais — D'AGOSTINI" },
      {
        name: "description",
        content:
          "Demonstrativo de resultado mês a mês: custo de mercadoria, despesas administrativas, comerciais e o percentual médio aplicado no preço.",
      },
      { property: "og:title", content: "Despesas mensais — D'AGOSTINI" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        property: "og:description",
        content: "De onde sai o percentual de despesas operacionais usado na precificação.",
      },
    ],
  }),
  component: Despesas,
});

function Despesas() {
  const {
    demonstrativo,
    planilhaDespesas,
    metodoDespesas,
    definirMetodoDespesas,
    despesasPercentual,
    atualizarDespesa,
    sincronizando,
  } = usePrototype();
  const autenticado = useEdicao("/despesas");
  const [abaOrigem, setAbaOrigem] = useState(0);
  const origem = planilhaDespesas?.abas[abaOrigem] ?? planilhaDespesas?.abas[0];
  const percentualGastoRateio = percentualGastoMedioTotal(planilhaDespesas);
  const gastoRateio = despesaUtilizadaRateio(planilhaDespesas);
  const mesesAnalise = mesesAnaliseDespesas(planilhaDespesas);
  const origemRateio = planilhaDespesas?.abas.flatMap((aba) => aba.linhas.flatMap((linha, i) => {
    const rotulo = linha.find((celula) => /^(?:GASTO UTILIZADO|DESPESA UTILIZADA) RATEIO$/.test(celula.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim()));
    return rotulo ? [{ aba: aba.nome, linha: i + 1, rotulo }] : [];
  }))[0];
  const vigentes = useMemo(() => despesasPonderadas(demonstrativo), [demonstrativo]);
  const totais = useMemo(() => totaisPorMes(demonstrativo), [demonstrativo]);
  const faturamentoPorMes = useMemo(
    () => demonstrativo.rodape.find((r) => r.nome.toLowerCase().includes("faturamento"))?.valores ?? [],
    [demonstrativo],
  );
  const fretePorMes = useMemo(
    () =>
      demonstrativo.meses.map((_, j) =>
        demonstrativo.linhas.reduce(
          (soma, l) => (ehContaDoFrete(l.nome) && isNum(l.valores[j]?.valor) ? soma + l.valores[j].valor : soma),
          0,
        ),
      ),
    [demonstrativo],
  );


  return (
    <>
      <PageHeader
        titulo="Despesas Operacionais" fonte="DRE propagado em Bases/Fontes (aba terminada em Geral), mais os valores editados no demonstrativo."
        aba="Despesas"
        descricao="O demonstrativo mensal alimenta o percentual de despesas usado na precificação. No sistema, este número deixa de ser digitado e passa a ser calculado a partir do resultado contábil."
      />
      <EditLockBanner />

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <KPI rotulo="Meses utilizados na análise" fonte="Colunas mensais com dados na aba da planilha propagada que contém Gasto utilizado rateio. Não usa o demonstrativo antigo nem conta colunas de média e percentual." valor={mesesAnalise.length > 0 ? String(mesesAnalise.length) : "—"} detalhe={mesesAnalise.length > 0 ? mesesAnalise.join(" · ") : "Meses não encontrados na planilha propagada"} />
        <KPI rotulo="Linhas de conta" fonte="Contas do DRE presentes no demonstrativo." valor={String(demonstrativo.linhas.length)} />
        <div>
          <KPI
            rotulo="Gasto utilizado rateio" fonte="Valor em reais da linha Gasto utilizado rateio na planilha propagada em Bases/Fontes. Aceita o nome anterior Despesa utilizada rateio. Não recalcula nem substitui o valor da planilha."
            valor={gastoRateio !== null ? money(gastoRateio) : "—"}
            detalhe={gastoRateio !== null ? "Valor da planilha propagada" : "Gasto de rateio não encontrado na planilha propagada"}
            destaque
          />
          <details className="mt-2 text-xs text-muted-foreground">
            <summary className="cursor-pointer font-semibold text-foreground">Memória de cálculo</summary>
            <div className="mt-2 space-y-1 break-words">
              <p>Arquivo: {planilhaDespesas?.arquivo ?? "Nenhuma planilha propagada"}</p>
              {origemRateio ? <p>Aba: {origemRateio.aba} · Linha: {origemRateio.linha} · {origemRateio.rotulo}</p> : null}
              <p>Gasto utilizado rateio = valor em reais dessa linha{gastoRateio !== null ? ` = ${money(gastoRateio)}` : " (não encontrado)"}.</p>
              {percentualGastoRateio !== null ? <p>Percentual informado na planilha: {pct(percentualGastoRateio, 2)}.</p> : null}
              <p>O rateio é calculado na planilha de origem. A cópia propagada contém os resultados, não as fórmulas; este cartão lê o valor em reais, sem aplicar novamente o percentual.</p>
            </div>
          </details>
        </div>
      </div>

      <Panel
        className="hidden"
        titulo="Parâmetro: forma de cálculo do percentual de despesas" fonte="Escolha gravada no sistema e usada em todas as telas."
        subtitulo="Escolha o método usado na precificação. Serve para comparar o resultado dos dois critérios."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              {
                id: "ponderado" as const,
                titulo: "Média filtrada ±2σ (recomendada)",
                formula: "Média dos percentuais mensais entre média − 2σ e média + 2σ",
                valor: vigentes.mediaFiltrada,
                nota: `${vigentes.mesesConsiderados} meses considerados · ${vigentes.mesesExcluidos} excluídos · intervalo ${pct(vigentes.limiteInferior, 4)} a ${pct(vigentes.limiteSuperior, 4)} · desvio-padrão populacional ${pct(vigentes.desvioPadrao, 4)}`,
              },
              {
                id: "media" as const,
                titulo: "Média simples (planilha original)",
                formula: "média das razões despesa ÷ receita de cada mês",
                valor: vigentes.mediaSimples,
                nota: "Todos os meses pesam igual, mesmo os de faturamento baixo.",
              },
            ]
          ).map((op) => (
            <label
              key={op.id}
              className={`flex cursor-pointer flex-col gap-1 rounded-sm border px-3 py-2.5 text-sm ${
                metodoDespesas === op.id
                  ? "border-green bg-green-soft"
                  : "border-border bg-secondary/40"
              }`}
            >
              <span className="flex items-center gap-2 font-semibold">
                <input
                  type="radio"
                  name="metodo-despesas"
                  checked={metodoDespesas === op.id}
                  onChange={() => definirMetodoDespesas(op.id)}
                />
                {op.titulo}
              </span>
              <span className="text-lg font-bold tabular-nums">{pct(op.valor, 4)}</span>
              <span className="text-xs text-muted-foreground">{op.formula}</span>
              <span className="text-xs text-muted-foreground">{op.nota}</span>
            </label>
          ))}
        </div>
        <p className="mt-3 rounded-md border border-warn bg-demo px-3 py-2 text-sm text-demo-foreground">
          Diferença entre os dois métodos: <strong>{pct(vigentes.diferenca, 4)}</strong>. O método
          escolhido aqui passa a alimentar a tela de Precificação.
        </p>
        {vigentes.mesesExcluidos > 0 ? <p className="mt-2 text-sm text-muted-foreground">Fora do cálculo: {demonstrativo.meses.flatMap((mes, i) => vigentes.taxasPorMes[i] != null && !vigentes.mesesIncluidos[i] ? [`${mes} (${pct(vigentes.taxasPorMes[i], 4)})`] : []).join("; ")}. Os dados permanecem no demonstrativo.</p> : null}
      </Panel>

      <Panel
        className="hidden"
        titulo="Demonstrativo mensal" fonte="Valores por conta vêm do DRE importado ou digitado; totais e percentuais são somados pelo sistema. As contas destacadas ficam fora da taxa."
        subtitulo="Valores por conta. Totais e percentuais são recalculados automaticamente a partir das contas. A linha verde é a % mensal usada no cálculo do preço."
        acoes={<RealTag />}
        bodyClassName="p-0"
      >
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-secondary/30 px-4 py-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Truck className="size-3.5 text-warn" /> Não entram no % de despesas (já estão no frete):
          </span>
          {[...CONTAS_DO_FRETE].map((conta) => (
            <span key={conta} className="rounded-full border border-warn bg-demo px-2 py-0.5 font-medium text-demo-foreground">
              {conta}
            </span>
          ))}
        </div>
        <div className="max-h-[60vh] overflow-auto">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <Th className="left-0 z-20" fonte="Nome da conta no DRE. MOI logística é uma linha criada pelo sistema: R$ 36.000 por mês separados da MOI.">Conta</Th>
                {demonstrativo.meses.map((m) => (
                  <Th key={m} align="right">
                    {m.slice(0, 3)}
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {demonstrativo.linhas.map((l, i) => {
                if (l.tipo === "grupo") {
                  const somas = totais.porGrupo.get(l.nome) ?? [];
                  return (
                    <tr key={`${l.nome}-${i}`} className="bg-table-group font-semibold">
                      <Td className="max-w-[16rem] truncate">{l.nome}</Td>
                      {demonstrativo.meses.map((_, j) => (
                        <Td key={j} align="right" className="whitespace-nowrap tabular-nums">
                          {somas[j] ? money(somas[j]) : "–"}
                        </Td>
                      ))}
                    </tr>
                  );
                }
                const noFrete = ehContaDoFrete(l.nome);
                return (
                  <tr key={`${l.nome}-${i}`} className={noFrete ? "bg-demo/60" : "odd:bg-secondary/30"}>
                    <Td className="max-w-[16rem] truncate">
                      <span className="inline-flex items-center gap-1.5">
                        {l.nome}
                        {noFrete ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-warn bg-demo px-1.5 py-px text-[10px] font-semibold text-demo-foreground">
                            <Truck className="size-3" /> já no frete
                          </span>
                        ) : null}
                      </span>
                    </Td>
                    {l.valores.map((v, j) => (
                      <Td key={j} align="right" className="whitespace-nowrap">
                        {autenticado && l.nome !== "MOI logística" ? (
                          <input
                            aria-label={`${l.nome} — ${demonstrativo.meses[j] ?? "mês"}`}
                            type="number"
                            step="0.01"
                            value={v.valor ?? ""}
                            disabled={sincronizando}
                            onChange={(e) => atualizarDespesa(i, j, e.target.value === "" ? null : Number(e.target.value))}
                            className="h-7 w-28 rounded-sm border border-transparent bg-transparent px-1 text-right tabular-nums hover:border-input focus:border-ring focus:bg-background focus:outline-none"
                          />
                        ) : isNum(v.valor) ? money(v.valor) : "–"}
                      </Td>
                    ))}
                  </tr>
                );
              })}
              <tr className="bg-table-total font-bold">
                <Td>Total despesas VAR por mês (calculado)</Td>
                {totais.variaveis.map((v, j) => (
                  <Td key={j} align="right" className="whitespace-nowrap tabular-nums">{v ? money(v) : "–"}</Td>
                ))}
              </tr>
              <tr className="bg-table-total font-bold">
                <Td>Total despesas PES por mês (calculado)</Td>
                {totais.pessoal.map((v, j) => (
                  <Td key={j} align="right" className="whitespace-nowrap tabular-nums">{v ? money(v) : "–"}</Td>
                ))}
              </tr>
              <tr className="bg-table-total font-bold">
                <Td>Total despesas OP por mês (calculado)</Td>
                {totais.operacionais.map((v, j) => (
                  <Td key={j} align="right" className="whitespace-nowrap tabular-nums">{v ? money(v) : "–"}</Td>
                ))}
              </tr>
              <tr className="bg-table-total font-bold">
                <Td>Total de despesas por mês (calculado)</Td>
                {totais.total.map((v, j) => (
                  <Td key={j} align="right" className="whitespace-nowrap tabular-nums">{v ? money(v) : "–"}</Td>
                ))}
              </tr>
              <tr className="bg-table-total font-bold">
                <Td>Faturamento por mês (informado)</Td>
                {faturamentoPorMes.map((v, j) => (
                  <Td key={j} align="right" className="whitespace-nowrap tabular-nums">{isNum(v) ? money(v) : "–"}</Td>
                ))}
              </tr>
              <tr className="bg-table-total font-bold">
                <Td>Despesas (%) bruta — inclui frota</Td>
                {totais.total.map((v, j) => {
                  const fat = faturamentoPorMes[j];
                  return (
                    <Td key={j} align="right" className="whitespace-nowrap tabular-nums">
                      {v && isNum(fat) && fat > 0 ? pct(v / fat, 2) : "–"}
                    </Td>
                  );
                })}
              </tr>
              <tr className="bg-demo font-semibold text-demo-foreground">
                <Td>
                  <span className="inline-flex items-center gap-1.5">
                    <Truck className="size-3.5" /> (−) Já incluídas no frete
                  </span>
                </Td>
                {fretePorMes.map((v, j) => (
                  <Td key={j} align="right" className="whitespace-nowrap tabular-nums">{v ? money(-v) : "–"}</Td>
                ))}
              </tr>
              <tr className="bg-green-soft font-bold">
                <Td>Despesas (%) aplicada — sem frota</Td>
                {vigentes.taxasPorMes.map((v, j) => (
                  <Td key={j} align="right" className="whitespace-nowrap">
                    {isNum(v) ? pct(v, 2) : "–"}
                  </Td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel className="mt-4" titulo="Planilha de origem" fonte="Cópia integral do último arquivo propagado no card Despesas de Bases/Fontes; valores formatados da planilha, sem alterar o demonstrativo ou a taxa." subtitulo={planilhaDespesas?.arquivo ?? "Nenhuma planilha propagada."}>
        {planilhaDespesas ? <>
          <div className="mb-3 flex flex-wrap gap-2">
            {planilhaDespesas.abas.map((aba, i) => <Button key={aba.nome} size="sm" variant={origem === aba ? "default" : "outline"} onClick={() => setAbaOrigem(i)}>{aba.nome}</Button>)}
          </div>
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full text-xs" aria-label={`Planilha de origem — ${origem?.nome ?? ""}`}>
              <tbody>{origem?.linhas.map((linha, i) => <tr key={i} className="h-7 odd:bg-secondary/30">{linha.map((celula, j) => <td key={j} className="min-w-24 whitespace-pre-wrap border border-border px-3 py-1.5 tabular-nums">{celula}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </> : <p className="text-sm text-muted-foreground">Nenhuma planilha propagada.</p>}
      </Panel>
    </>
  );
}
