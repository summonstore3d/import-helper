import { createFileRoute } from "@tanstack/react-router";
import { ChevronDown, ChevronRight, Loader2, MessageCircleQuestion, ScanSearch, ShieldAlert, ShieldCheck, ShieldX } from "lucide-react";
import { toast } from "sonner";
import { lazy, Suspense, useState } from "react";
import type { PedidoAoAssistente } from "@/components/AuditorAssistente";
import { EmptyNote, KPI, PageHeader, Panel, SeverityTag, Td, Th } from "@/components/ui-kit";
import {
  AREAS,
  criterioAtivo,
  CRITERIOS,
  PARAMETROS_INFO,
  parametrosDe,
  type Parametros,
  type ResultadoCriterio,
  type SituacaoCriterio,
} from "@/lib/auditor";
import { dataHoraBR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuditor } from "@/state/auditor";
import { AuditorPendencias } from "@/components/AuditorPendencias";
import { aberta } from "@/lib/pendencias";

export const Route = createFileRoute("/auditor")({
  head: () => ({
    meta: [
      { title: "Auditor — Consistência da Precificação" },
      { name: "description", content: "Diretrizes, parâmetros, relatório e status do auditor que confere os dados a cada alteração." },
      { property: "og:title", content: "Auditor — Consistência da Precificação" },
      { property: "og:description", content: "Relatório automático de consistência de estruturas, insumos, custos, despesas e preços." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Auditor,
});

const SITUACAO: Record<SituacaoCriterio, { rotulo: string; classe: string }> = {
  ok: { rotulo: "OK", classe: "bg-green-soft text-accent-foreground" },
  alerta: { rotulo: "Alerta", classe: "bg-warn text-warn-foreground" },
  falha: { rotulo: "Falha", classe: "bg-destructive text-destructive-foreground" },
  desligado: { rotulo: "Desligado", classe: "bg-secondary text-muted-foreground" },
  "sem-referencia": { rotulo: "Sem referência", classe: "bg-demo text-demo-foreground" },
};
const LIMITE = 60;
type Aba = "relatorio" | "pendencias" | "assistente" | "diretrizes" | "categorias";
const AuditorAssistente = lazy(() => import("@/components/AuditorAssistente"));

function Auditor() {
  const { relatorio, config, referencia, historico, podeEditar, erro, salvarConfig, aprovarReferencia, auditarAgora, auditando, pendencias } = useAuditor();
  const [aba, setAba] = useState<Aba>("relatorio");
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [aprovando, setAprovando] = useState(false);
  const [pedido, setPedido] = useState<PedidoAoAssistente | null>(null);
  const [assistenteAberto, setAssistenteAberto] = useState(false);
  const abrirAba = (id: Aba) => { if (id === "assistente") setAssistenteAberto(true); setAba(id); };
  const perguntar = (r: ResultadoCriterio) => {
    setPedido((p) => ({ id: (p?.id ?? 0) + 1, criterioId: r.criterio.id, texto: `Explique as ocorrências do critério "${r.criterio.nome}": causas prováveis e o que corrigir primeiro.` }));
    abrirAba("assistente");
    window.scrollTo({ top: 0 });
  };

  if (!relatorio) return (
    <>
      <PageHeader titulo="Auditor" descricao="Confere a consistência dos dados a cada alteração." />
      <EmptyNote>{podeEditar ? "Carregando os dados para auditar…" : "O Auditor fica disponível para Administrador e Gerente."}</EmptyNote>
    </>
  );

  const parametros = parametrosDe(config);
  const Icone = relatorio.status === "Aprovado" ? ShieldCheck : relatorio.status === "Reprovado" ? ShieldX : ShieldAlert;
  const alternar = (id: string) => setAbertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const semReferencia = relatorio.resultados.some((r) => r.situacao === "sem-referencia");

  return (
    <>
      <PageHeader
        titulo="Auditor"
        fonte="Regras fixas aplicadas sobre os dados vigentes de Produtos, Insumos, Estruturas, Centro de Custos, Despesas e Precificação. Roda sozinho a cada alteração; o botão Auditar relê todos os dados e roda o ciclo completo na hora."
        descricao="O auditor confere a consistência dos dados sempre que algo muda na plataforma e mostra aqui o relatório e o status."
      />

      <section
        className={cn(
          "mb-4 flex flex-wrap items-center gap-4 rounded-md border px-5 py-4 shadow-panel",
          relatorio.status === "Aprovado" && "border-green bg-green-soft",
          relatorio.status === "Com ressalvas" && "border-warn bg-warn/15",
          relatorio.status === "Reprovado" && "border-destructive bg-destructive/10",
        )}
      >
        <Icone className={cn("size-10 shrink-0", relatorio.status === "Aprovado" ? "text-green" : relatorio.status === "Reprovado" ? "text-destructive" : "text-warn-foreground")} />
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-widest text-muted-foreground uppercase">Status da auditoria</p>
          <p className="text-2xl font-black tracking-tight text-foreground uppercase" data-testid="status-auditor">{relatorio.status}</p>
          <p className="text-sm text-muted-foreground">
            {relatorio.falhas} {relatorio.falhas === 1 ? "critério com falha" : "critérios com falha"} · {relatorio.alertas} com alerta · {relatorio.ativos} critérios ativos
          </p>
        </div>
        <div className="ml-auto flex flex-col items-end gap-1">
          <button
            type="button"
            disabled={auditando || !podeEditar}
            onClick={async () => {
              const e = await auditarAgora();
              if (e) toast.success(`Auditoria concluída: ${e.status} (${e.falhas} falhas, ${e.alertas} alertas).`);
              else toast.error("Não foi possível registrar a auditoria. Tente de novo.");
            }}
            className="inline-flex h-10 items-center gap-2 rounded-sm bg-navy px-5 text-sm font-bold text-navy-foreground hover:bg-navy-deep disabled:opacity-60"
          >
            {auditando ? <Loader2 className="size-4 animate-spin" /> : <ScanSearch className="size-4" />}
            {auditando ? "Auditando…" : "Auditar"}
          </button>
          <p className="text-[11px] text-muted-foreground" data-testid="ultima-execucao">
            {historico[0] ? `Última execução: ${dataHoraBR(historico[0].em)}${historico[0].origem ? ` · ${historico[0].origem}` : ""}` : "Nenhuma execução registrada"}
          </p>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPI rotulo="Critérios ativos" fonte="Critérios ligados na aba Diretrizes." valor={`${relatorio.ativos} de ${CRITERIOS.length}`} />
        <KPI rotulo="Falhas" fonte="Critérios de severidade crítica ou alta com pelo menos uma ocorrência." valor={String(relatorio.falhas)} destaque={relatorio.falhas > 0} />
        <KPI rotulo="Alertas" fonte="Critérios de severidade média ou baixa com pelo menos uma ocorrência." valor={String(relatorio.alertas)} />
        <KPI
          rotulo="Referência aprovada"
          fonte="Fotografia dos custos, taxas e preços aprovada por um Administrador ou Gerente. As variações são medidas contra ela."
          valor={referencia ? dataHoraBR(referencia.em) : "Nenhuma"}
          detalhe={referencia ? `por ${referencia.por}` : "Aprove os números atuais para medir variações"}
        />
      </div>

      {erro ? <p className="mt-4 rounded-md border border-destructive bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive" role="alert">{erro}</p> : null}

      <div className="mt-5 flex flex-wrap gap-1 border-b border-border" role="tablist">
        {([["relatorio", "Relatório"], ["pendencias", `Pendências (${pendencias.filter(aberta).length})`], ["assistente", "Perguntar ao assistente"], ["diretrizes", "Diretrizes e parâmetros"], ["categorias", "Categorias comparadas"]] as [Aba, string][]).map(([id, nome]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={aba === id}
            onClick={() => abrirAba(id)}
            className={cn("rounded-t-sm border-b-2 px-4 py-2 text-sm font-semibold", aba === id ? "border-green text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {nome}
          </button>
        ))}
      </div>

      {aba === "pendencias" ? <AuditorPendencias /> : null}

      {aba === "relatorio" ? (
        <>
          <Panel
            className="mt-4"
            titulo="Referência para medir variações"
            fonte="Ao aprovar, o sistema guarda os custos de insumos, custos por hora, taxa de despesas, matéria-prima e preço de cada produto como estão agora."
            acoes={
              <button
                type="button"
                disabled={aprovando || !podeEditar}
                onClick={async () => { setAprovando(true); await aprovarReferencia(); setAprovando(false); }}
                className="h-9 rounded-sm bg-navy px-3 text-sm font-semibold text-navy-foreground hover:bg-navy-deep disabled:opacity-60"
              >
                {aprovando ? "Aprovando…" : "Aprovar números atuais como referência"}
              </button>
            }
          >
            <p className="text-sm text-muted-foreground">
              {semReferencia
                ? "Ainda não há referência aprovada, então os critérios de variação não rodam. Aprove os números atuais para começar a medir."
                : `Qualquer número que mudar mais de ${(parametros.variacaoMaxima * 100).toLocaleString("pt-BR")}% em relação à referência é apontado. Depois de conferir uma variação esperada, aprove de novo para zerar a comparação.`}
            </p>
          </Panel>

          {AREAS.map((area) => {
            const linhas = relatorio.resultados.filter((r) => r.criterio.area === area);
            return (
              <Panel key={area} className="mt-4" titulo={area} fonte="Um critério por linha; clique para ver cada ocorrência." bodyClassName="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr>
                        <Th fonte="OK: nenhuma ocorrência. Falha: severidade crítica ou alta. Alerta: média ou baixa.">Situação</Th>
                        <Th fonte="Diretriz conferida pelo auditor.">Critério</Th>
                        <Th fonte="Peso do critério no status geral.">Severidade</Th>
                        <Th align="right" fonte="Quantidade de produtos, insumos, setores ou meses apontados.">Ocorrências</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {linhas.map((r) => <LinhaCriterio key={r.criterio.id} r={r} aberto={abertos.has(r.criterio.id)} alternar={() => alternar(r.criterio.id)} perguntar={() => perguntar(r)} />)}
                    </tbody>
                  </table>
                </div>
              </Panel>
            );
          })}

          <Panel className="mt-4" titulo="Últimas execuções" fonte="Gravado sempre que o resultado do auditor muda depois de uma alteração e a cada clique em Auditar. Também aparece em Logs e Controle." bodyClassName="p-0">
            {historico.length ? (
              <div className="max-h-72 overflow-auto">
                <table className="w-full">
                  <thead>
                    <tr>
                      <Th fonte="Momento da execução.">Data / hora</Th>
                      <Th fonte="Conta que clicou em Auditar ou fez a alteração que mudou o resultado.">Por</Th>
                      <Th fonte="Manual: botão Auditar. Automática: disparada por uma alteração nos dados.">Origem</Th>
                      <Th>Status</Th>
                      <Th align="right" fonte="Critérios com falha naquela execução.">Falhas</Th>
                      <Th align="right" fonte="Critérios com alerta naquela execução.">Alertas</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {historico.map((h) => (
                      <tr key={h.em} className="odd:bg-secondary/30">
                        <Td className="text-xs whitespace-nowrap">{dataHoraBR(h.em)}</Td>
                        <Td className="text-xs">{h.por}</Td>
                        <Td className="text-xs capitalize">{h.origem ?? "automática"}</Td>
                        <Td className="text-xs font-semibold">{h.status}</Td>
                        <Td align="right">{h.falhas}</Td>
                        <Td align="right">{h.alertas}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="p-4 text-sm text-muted-foreground">Nenhuma execução registrada ainda.</p>}
          </Panel>
        </>
      ) : null}

      {assistenteAberto ? (
        <div hidden={aba !== "assistente"}>
          <Suspense fallback={<EmptyNote>Abrindo o assistente…</EmptyNote>}>
            <AuditorAssistente relatorio={relatorio} parametros={parametros} pedido={pedido} ativo={aba === "assistente"} />
          </Suspense>
        </div>
      ) : null}

      {aba === "diretrizes" ? (
        <>
          <Panel className="mt-4" titulo="Parâmetros" fonte="Limites usados pelos critérios. Valem para todos os usuários assim que são salvos." subtitulo="Altere o valor e saia do campo para salvar">
            <fieldset disabled={!podeEditar} className="grid gap-x-6 gap-y-4 md:grid-cols-2">
              {PARAMETROS_INFO.map((info) => (
                <CampoParametro
                  key={`${info.chave}-${parametros[info.chave]}`}
                  info={info}
                  valor={parametros[info.chave]}
                  onSalvar={(v) => void salvarConfig({ ...config, parametros: { ...config.parametros, [info.chave]: v } })}
                />
              ))}
            </fieldset>
          </Panel>
          {AREAS.map((area) => (
            <Panel key={area} className="mt-4" titulo={area} fonte="Desligue um critério para que o auditor deixe de conferi-lo.">
              <ul className="divide-y divide-border">
                {CRITERIOS.filter((c) => c.area === area).map((c) => {
                  const ativo = criterioAtivo(config, c.id);
                  return (
                    <li key={c.id} className="flex items-start gap-3 py-2.5">
                      <button
                        type="button"
                        role="switch"
                        disabled={!podeEditar}
                        aria-checked={ativo}
                        aria-label={c.nome}
                        onClick={() => void salvarConfig({ ...config, criterios: { ...config.criterios, [c.id]: { ativo: !ativo } } })}
                        className={cn("relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors", ativo ? "bg-green" : "bg-muted-foreground/40")}
                      >
                        <span className={cn("absolute top-0.5 left-0.5 size-4 rounded-full bg-card transition-transform", ativo && "translate-x-4")} />
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-foreground">{c.nome}</p>
                        <p className="text-xs text-muted-foreground">{c.descricao}</p>
                      </div>
                      <SeverityTag nivel={c.severidade} />
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ))}
        </>
      ) : null}

      {aba === "categorias" ? (
        <Panel className="mt-4" titulo="Categorias comparadas" fonte="Os produtos são agrupados pelo prefixo do código; cada produto é comparado com o padrão (mediana) da sua categoria." bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <Th>Categoria</Th>
                  <Th fonte="Início do código dos produtos que entram na categoria.">Códigos</Th>
                  <Th align="right" fonte="Produtos cadastrados na categoria.">Produtos</Th>
                  <Th align="right" fonte="Mediana de cimento ÷ (cimento + areia + brita) das estruturas da categoria.">Teor de cimento</Th>
                  <Th align="right" fonte="Mediana de aço por kg de concreto das estruturas da categoria.">Aço por kg</Th>
                  <Th fonte="Tipos de material que aparecem nas estruturas da categoria.">Materiais usados</Th>
                </tr>
              </thead>
              <tbody>
                {relatorio.grupos.map((g) => (
                  <tr key={g.nome} className="odd:bg-secondary/30">
                    <Td className="font-semibold">{g.nome}</Td>
                    <Td className="text-xs">{g.prefixos.join(", ") || "—"}</Td>
                    <Td align="right">{g.produtos}</Td>
                    <Td align="right">{g.teorCimento === null ? "—" : `${(g.teorCimento * 100).toFixed(1).replace(".", ",")}%`}</Td>
                    <Td align="right">{g.acoPorKg === null ? "—" : `${(g.acoPorKg * 1000).toFixed(1).replace(".", ",")} g`}</Td>
                    <Td className="text-xs">{g.familias.join(", ") || "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}
    </>
  );
}

function LinhaCriterio({ r, aberto, alternar, perguntar }: { r: ResultadoCriterio; aberto: boolean; alternar: () => void; perguntar: () => void }) {
  const s = SITUACAO[r.situacao];
  const tem = r.ocorrencias.length > 0;
  return (
    <>
      <tr className={cn("odd:bg-secondary/30", tem && "cursor-pointer hover:bg-secondary/60")} onClick={tem ? alternar : undefined}>
        <Td><span className={cn("inline-flex min-w-[92px] justify-center rounded-sm px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase", s.classe)}>{s.rotulo}</span></Td>
        <Td>
          <button type="button" disabled={!tem} aria-expanded={tem ? aberto : undefined} className="flex items-start gap-1.5 text-left" onClick={(e) => { e.stopPropagation(); alternar(); }}>
            {tem ? (aberto ? <ChevronDown className="mt-0.5 size-4 shrink-0" /> : <ChevronRight className="mt-0.5 size-4 shrink-0" />) : <span className="w-4 shrink-0" />}
            <span>
              <span className="block text-sm font-semibold text-foreground">{r.criterio.nome}</span>
              <span className="block text-xs text-muted-foreground">{r.criterio.descricao}</span>
            </span>
          </button>
        </Td>
        <Td><SeverityTag nivel={r.criterio.severidade} /></Td>
        <Td align="right" className="font-semibold">{r.situacao === "desligado" || r.situacao === "sem-referencia" ? "—" : r.ocorrencias.length}</Td>
      </tr>
      {aberto && tem ? (
        <tr>
          <Td colSpan={4} className="bg-muted/40">
            <button type="button" onClick={perguntar} className="mb-1 ml-6 inline-flex h-8 items-center gap-1.5 rounded-sm border border-border bg-card px-2.5 text-xs font-semibold text-foreground hover:bg-secondary">
              <MessageCircleQuestion className="size-4" /> Perguntar ao assistente sobre este critério
            </button>
            <ul className="max-h-80 space-y-1 overflow-auto py-1 pl-6 text-xs">
              {r.ocorrencias.slice(0, LIMITE).map((o, i) => (
                <li key={`${o.alvo}-${i}`}><span className="font-semibold text-foreground">{o.alvo}</span> — <span className="text-muted-foreground">{o.detalhe}</span></li>
              ))}
              {r.ocorrencias.length > LIMITE ? <li className="text-muted-foreground">… e mais {r.ocorrencias.length - LIMITE}</li> : null}
            </ul>
          </Td>
        </tr>
      ) : null}
    </>
  );
}

function CampoParametro({ info, valor, onSalvar }: { info: (typeof PARAMETROS_INFO)[number]; valor: Parametros[keyof Parametros]; onSalvar: (v: number) => void }) {
  const escala = info.tipo === "pct" ? 100 : 1;
  const inicial = String(Math.round(valor * escala * 100) / 100).replace(".", ",");
  const [texto, setTexto] = useState(inicial);
  const id = `param-${info.chave}`;
  const salvar = () => {
    const n = Number(texto.replace(",", ".")) / escala;
    if (!Number.isFinite(n) || n <= 0) { setTexto(inicial); return; }
    if (Math.abs(n - valor) > 1e-9) onSalvar(n);
  };
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-foreground">{info.nome}</label>
      <div className="mt-1 flex items-center gap-2">
        <input
          id={id}
          inputMode="decimal"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={salvar}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          className="h-9 w-24 rounded-sm border border-input bg-background px-2 text-right text-sm tabular-nums outline-hidden focus:border-ring"
        />
        <span className="text-sm text-muted-foreground">{info.tipo === "pct" ? "%" : "vezes"}</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{info.ajuda}</p>
    </div>
  );
}
