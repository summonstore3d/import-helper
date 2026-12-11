import { createFileRoute } from "@tanstack/react-router";
import { useEdicao } from "@/lib/acesso";
import { useState } from "react";
import { isNum, money, pct, qtd, REF_INCONSISTENTE } from "@/lib/format";
import { KPI, PageHeader, Panel, RealTag, Td, Th } from "@/components/ui-kit";
import { producaoCorrigida, resumoCentroCustos, TAXA_ARMACAO_PADRAO } from "@/lib/correcoes";
import { taxaDoSetor, taxaHora } from "@/lib/custos-industriais";
import { usePrototype } from "@/state/prototype";
import { EditLockBanner } from "@/components/EditLockBanner";

export const Route = createFileRoute("/centro-de-custos")({
  head: () => ({
    meta: [
      { title: "Centro de Custos — Sistema de Precificação" },
      {
        name: "description",
        content:
          "Setores produtivos, rateio de mão de obra, horas disponíveis e custo por hora real de cada centro de custo.",
      },
      { property: "og:title", content: "Centro de Custos — Sistema de Precificação" },
      {
        property: "og:description",
        content: "Custo por hora de cada setor produtivo e roteiro de produção por produto.",
      },
    ],
  }),
  component: CentroDeCustos,
});

function valor(v: number | string | null, tipo: "money" | "pct" | "num") {
  if (!isNum(v)) return <span className="text-xs text-destructive">{REF_INCONSISTENTE}</span>;
  return tipo === "money" ? money(v) : tipo === "pct" ? pct(v, 0) : qtd(v);
}

function CentroDeCustos() {
  const { centroCustos, guiaCdc, baseIndustrial, setoresCalculados, atualizarSetor, atualizarRoteiro, atualizarMaoDeObra } = usePrototype();
  const autenticado = useEdicao("/centro-de-custos");
  const [aba, setAba] = useState<"setores" | "roteiro" | "guia">("setores");
  const [buscaRoteiro, setBuscaRoteiro] = useState("");
  // O índice original é mantido porque a edição grava pela posição da linha no roteiro.
  const roteiroFiltrado = centroCustos.roteiro
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.produto.toLowerCase().includes(buscaRoteiro.trim().toLowerCase()));
  const quebrados = setoresCalculados.filter((s) => !isNum(s.horaReal)).length;
  const resumo = resumoCentroCustos(baseIndustrial);

  return (
    <>
      <PageHeader
        titulo="Centro de Custos" fonte="Planilha de precificação (abas Centro de Custos e Guia - CDC), editável aqui; os custos por hora são recalculados a cada edição."
        aba="Centro de Custos + Guia - CDC"
        descricao="O rateio industrial que transforma a folha de pagamento em custo por hora de setor, e este em custo de produção por produto. A manutenção de máquinas não é rateada: entra no % de despesas."
      />
      <EditLockBanner />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KPI rotulo="Setores produtivos" fonte="Setores cadastrados na tabela Custo por setor." valor={qtd(centroCustos.setores.length)} />
        <KPI rotulo="Produtos com roteiro" fonte="Linhas da tabela Roteiro de produção por produto." valor={qtd(centroCustos.roteiro.length)} />
        <KPI rotulo="Funções mapeadas" fonte="Linhas da tabela Alocação de mão de obra por função." valor={qtd(guiaCdc.maoDeObra.length)} detalhe="Guia - CDC" />
        <KPI
          rotulo="Setores com referência quebrada" fonte="Setores cujo custo por hora não pôde ser calculado por falta de um dado de origem."
          valor={qtd(quebrados)}
          detalhe="Erro herdado da planilha"
          destaque
        />
      </div>

      <div className="mt-4 rounded-md border border-warn bg-demo px-3 py-2 text-sm text-demo-foreground">
        <strong>Correções aplicadas no custo de produção:</strong> a armação passa a ser contada uma
        única vez (horas × {money(taxaHora(setoresCalculados, "Robô") ?? TAXA_ARMACAO_PADRAO)} por hora) — a planilha multiplicava pelas
        horas duas vezes em {qtd(resumo.duplaMultiplicacao)} produtos. Outros{" "}
        {qtd(resumo.armacaoEstimada)} produtos tinham horas de armação sem custo e agora recebem a
        taxa do setor. {qtd(resumo.referenciaQuebrada)} produto(s) com referência quebrada ficam
        bloqueados para preço, em vez de gerar valor incorreto. Impacto médio no custo de produção:{" "}
        {money(resumo.impactoMedio)} por peça.
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {[
          ["setores", "Custo por setor"],
          ["roteiro", "Roteiro por produto"],
          ["guia", "Rateio de mão de obra"],
        ].map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setAba(k as typeof aba)}
            className={
              aba === k
                ? "rounded-sm bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground uppercase"
                : "rounded-sm border border-input px-3 py-1.5 text-xs font-semibold text-muted-foreground uppercase"
            }
          >
            {l}
          </button>
        ))}
      </div>

      {aba === "setores" ? (
        <Panel
          className="mt-4"
          titulo="Custo por setor" fonte="Mão de obra vem da alocação de pessoas × salário médio da MOD (aba Salários); eficiência, transporte interno e horas são informados aqui."
          subtitulo="Mão de obra, eficiência e horas disponíveis — manutenção de máquinas entra no % de despesas"
          acoes={<RealTag />}
          bodyClassName="p-0"
        >
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <Th>Setor</Th>
                  <Th>Grupo</Th>
                  <Th align="right" fonte="Pessoas alocadas no setor (tabela Alocação de mão de obra por função) × salário médio da MOD (aba Salários).">Mão de obra</Th>
                  <Th align="right" fonte="Igual à mão de obra do setor; a manutenção de máquinas não entra aqui.">Total mês</Th>
                  <Th align="right" fonte="Valor informado nesta tela: planilha original ou última edição.">Eficiência</Th>
                  <Th align="right" fonte="Valor informado nesta tela: planilha original ou última edição.">EMPILH. FÁBRICA</Th>
                  <Th align="right" fonte="Valor informado nesta tela: planilha original ou última edição.">Horas disp.</Th>
                  <Th align="right" fonte="(Total mês + acabamento + transporte interno + hora ponte) ÷ horas disponíveis.">$/h ideal</Th>
                  <Th align="right" fonte="$/h ideal ÷ eficiência.">$/h real</Th>
                </tr>
              </thead>
              <tbody>
                {centroCustos.setores.map((s, i) => { const calc = setoresCalculados[i] ?? s; return (
                  <tr key={`${s.nome}-${i}`} className="odd:bg-secondary/30">
                    <Td className="font-semibold">{s.nome}</Td>
                    <Td className="text-xs">{s.grupo ?? "—"}</Td>
                    <Td align="right">{valor(calc.maoDeObra, "money")}</Td>
                    <Td align="right">{valor(calc.mesTotal, "money")}</Td>
                    <Td align="right"><EditableNumber disabled={!autenticado} value={s.eficienciaPerdida} onChange={(v) => atualizarSetor(i, { ...s, eficienciaPerdida: v })} /></Td>
                    <Td align="right"><EditableNumber disabled={!autenticado} value={s.transporteInterno} onChange={(v) => atualizarSetor(i, { ...s, transporteInterno: v })} /></Td>
                    <Td align="right"><EditableNumber disabled={!autenticado} value={s.horasDisponiveis} onChange={(v) => atualizarSetor(i, { ...s, horasDisponiveis: v })} /></Td>
                    <Td align="right">{valor(calc.horaIdeal, "money")}</Td>
                    <Td align="right" className="font-semibold">
                      {valor(calc.horaReal, "money")}
                    </Td>
                  </tr>
                ); })}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      {aba === "roteiro" ? (
        <Panel
          className="mt-4"
          titulo="Roteiro de produção por produto" fonte="Setor e tempos vêm do roteiro cadastrado de cada produto; os custos são calculados com o custo por hora do setor."
          subtitulo="Setor, tempo, armação, pintura e custo de produção"
          acoes={
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={buscaRoteiro}
                onChange={(e) => setBuscaRoteiro(e.target.value)}
                placeholder="Buscar produto por nome ou código…"
                aria-label="Buscar produto no roteiro"
                className="h-8 w-64 max-w-full rounded-sm border border-input bg-background px-2 text-sm outline-none focus:border-ring"
              />
              <RealTag />
            </div>
          }
          bodyClassName="p-0"
        >
          {roteiroFiltrado.length > 300 ? (
            <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
              Mostrando 300 de {qtd(roteiroFiltrado.length)} produtos. Use a busca para chegar aos demais.
            </p>
          ) : null}
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <Th>Produto</Th>
                  <Th>Setor</Th>
                  <Th align="right" fonte="Custo por hora real do setor, da tabela Custo por setor. No setor Chão, média de Tampa, Anéis e Galerias.">$/h setor</Th>
                  <Th align="right" fonte="Tempo informado no roteiro do produto.">Horas/produto</Th>
                  <Th align="right" fonte="Peso do produto ÷ 15 kg por segundo × custo por hora da Central.">Central</Th>
                  <Th align="right" fonte="Horas de armação informadas no roteiro do produto.">Armação</Th>
                  <Th align="right" fonte="Custo de produção da pintura por peça, da aba Premissas Precificação, para o produto marcado como pintado. Sem a premissa: 0,16 h × custo por hora da Pintura.">Pintura</Th>
                  <Th align="right" fonte="Peso informado no roteiro; nas tampas novas, é o peso do concreto calculado pelo traço.">Kg/produto</Th>
                  <Th align="right" fonte="Custo de produção gravado na planilha original, só para comparação.">Custo na planilha</Th>
                  <Th align="right" fonte="Recalculado pelo sistema com os dados atuais; é o valor usado no preço.">Custo corrigido</Th>
                </tr>
              </thead>
              <tbody>
                {roteiroFiltrado.slice(0, 300).map(({ r, i }) => {
                  const c = producaoCorrigida(r.produto, baseIndustrial);
                  return (
                  <tr key={`${r.produto}-${i}`} className="odd:bg-secondary/30">
                    <Td className="max-w-[20rem] truncate">{r.produto}</Td>
                    <Td className="text-xs">{r.setor ?? "—"}</Td>
                    <Td align="right">{valor(taxaDoSetor(setoresCalculados, r.setor), "money")}</Td>
                     <Td align="right"><EditableNumber disabled={!autenticado} value={r.horaProduto} onChange={(v) => atualizarRoteiro(i, { ...r, horaProduto: v })} /></Td>
                     <Td align="right">{valor(c.componentes?.central ?? null, "money")}</Td>
                     <Td align="right"><EditableNumber disabled={!autenticado} value={r.horaArmacao} onChange={(v) => atualizarRoteiro(i, { ...r, horaArmacao: v })} /></Td>
                     <Td align="right"><label className="inline-flex items-center gap-1"><input type="checkbox" disabled={!autenticado} checked={typeof r.pintura === "number" && r.pintura > 0} onChange={(e) => atualizarRoteiro(i, { ...r, pintura: e.target.checked ? 1 : null })} />{typeof r.pintura === "number" && r.pintura > 0 ? valor(c.componentes?.pintura || null, "money") : <span className="text-xs text-muted-foreground">Sem pintura</span>}</label></Td>
                     <Td align="right"><EditableNumber disabled={!autenticado} value={r.kgPorProduto} onChange={(v) => atualizarRoteiro(i, { ...r, kgPorProduto: v })} /></Td>
                    <Td align="right" className="text-muted-foreground">
                      {valor(r.custoProducao, "money")}
                    </Td>
                    <Td align="right" className="font-semibold">
                      {c.valor === null ? (
                        <span className="text-xs text-destructive">Bloqueado</span>
                      ) : (
                        money(c.valor)
                      )}
                      {c.armacaoEstimada ? (
                        <span className="ml-1 text-warn" title={c.alertas.join(" ")}>
                          *
                        </span>
                      ) : null}
                    </Td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      {aba === "guia" ? (
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <Panel
            titulo="Alocação de mão de obra por função" fonte="Quantidade de pessoas por função e setor: Planilha de precificação (aba Guia - CDC), editável aqui."
            subtitulo="Guia - CDC: quantas pessoas de cada função em cada setor"
            bodyClassName="p-0"
          >
            <div className="max-h-[52vh] overflow-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <Th>Função</Th>
                    {Object.keys(guiaCdc.maoDeObra[0]?.valores ?? {}).map((c) => (
                      <Th key={c} align="right">
                        {c}
                      </Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const ehTotal = (f: { funcao: string }) => f.funcao.trim().toLowerCase().startsWith("total");
                    const funcoes = guiaCdc.maoDeObra.filter((f) => !ehTotal(f));
                    const colunas = Object.keys(guiaCdc.maoDeObra[0]?.valores ?? {});
                    return (
                      <>
                        {funcoes.map((f) => (
                          <tr key={f.funcao} className="odd:bg-secondary/20">
                            <Td className="max-w-[16rem] truncate font-medium">{f.funcao}</Td>
                            {Object.entries(f.valores).map(([k, v]) => (
                              <Td key={k} align="right" className={isNum(v) && v > 0 ? "font-semibold" : "text-muted-foreground"}>
                                {autenticado ? (
                                  <EditableNumber inteiros value={v} onChange={(n) => atualizarMaoDeObra(guiaCdc.maoDeObra.indexOf(f), k, n ?? 0)} />
                                ) : isNum(v) ? (v === 0 ? "–" : qtd(v)) : "—"}
                              </Td>
                            ))}
                          </tr>
                        ))}
                        <tr className="border-t-2 border-border bg-secondary/40 font-semibold">
                          <Td>Total (soma)</Td>
                          {colunas.map((k) => {
                            const soma = funcoes.reduce((acc, f) => acc + (isNum(f.valores[k]) ? (f.valores[k] as number) : 0), 0);
                            return (
                              <Td key={k} align="right">
                                {soma === 0 ? "–" : qtd(Math.round(soma))}
                              </Td>
                            );
                          })}
                        </tr>
                      </>
                    );
                  })()}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel titulo="Manutenção de máquinas — onde ela entra" bodyClassName="p-3">
            <p className="text-sm text-muted-foreground">
              A manutenção de máquinas e equipamentos <strong>não é mais rateada por setor</strong>. Ela entra
              apenas no <strong>% de despesas</strong> aplicado no preço, a partir da conta real do DRE
              ("MANUTENÇÃO DE MAQUINAS E EQUIPAMENTOS", grupo 007), que é um número preciso de cada mês.
              Ratear de novo no custo por hora contaria a manutenção duas vezes e inflaria o preço.
            </p>
          </Panel>
        </div>
      ) : null}
    </>
  );
}

function EditableNumber({ value, onChange, disabled = false, inteiros = false }: { value: number | string | null; onChange: (value: number | null) => void; disabled?: boolean; inteiros?: boolean }) {
  if (disabled) return <>{isNum(value) ? qtd(value) : "—"}</>;
  const arredondar = (n: number | null) => (n === null ? null : inteiros ? Math.round(n) : n);
  return <input type="number" step={inteiros ? "1" : "0.01"} value={isNum(value) ? (inteiros ? Math.round(value) : value) : ""} onChange={(e) => onChange(arredondar(e.target.value === "" ? null : Number(e.target.value)))} className="h-7 w-24 rounded-sm border border-transparent bg-transparent px-1 text-right tabular-nums hover:border-input focus:border-ring focus:bg-background focus:outline-none" />;
}
