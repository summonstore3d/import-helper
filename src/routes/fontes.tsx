import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Download, FileSpreadsheet, Loader2, RefreshCw, Trash2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { KPI, PageHeader, Panel } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAcesso } from "@/lib/acesso";
import { usePrototype } from "@/state/prototype";
import { useAuditor } from "@/state/auditor";
import { insumosTravados } from "@/lib/pendencias";
import { cn } from "@/lib/utils";
import { ImportarDre } from "@/components/ImportarDre";
import { anoDoArquivo, lerDreGerencial, type MesDre } from "@/lib/importar-dre";
import { lerPlanilhas } from "@/lib/ler-planilha";
import { importarInsumosExcel } from "@/lib/planilha-insumos";
import { lerEstruturas, lerImpostos, lerLogistica, lerSalarios, montarEstruturas, resumoEstruturasTexto } from "@/lib/propagar-fontes";
import { MARCA_FORA, lerPosicaoCmc, montarCmc, resumoCmcTexto } from "@/lib/cmc-insumos";
import { lerMargensDescontos, resumoMargensDescontosTexto } from "@/lib/margens-descontos";
import { TAMPAS_PELO_TRACO } from "@/lib/traco-tampa";
import type { Despesas } from "@/data";
import {
  BUCKET_FONTES,
  BASES_FONTE,
  caminhoFonte,
  tamanhoLegivel,
  validarFonte,
  type CategoriaFonte,
} from "@/lib/fontes";

export const Route = createFileRoute("/fontes")({
  head: () => ({
    meta: [
      { title: "Bases/Fontes — Ferramenta de Precificação" },
      { name: "description", content: "Envie os arquivos de origem de cada base e atualize na hora produtos, estruturas, insumos, despesas, logística, salários e impostos." },
      { property: "og:title", content: "Bases/Fontes — Ferramenta de Precificação" },
      { property: "og:description", content: "Arquivo das planilhas e documentos que alimentam o sistema." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Fontes,
});

type Arquivo = {
  id: string;
  categoria: string;
  nome_arquivo: string;
  caminho: string;
  tamanho: number;
  enviado_por_email: string | null;
  created_at: string;
  propagado_em: string | null;
  propagacao_resumo: string | null;
};

type Resultado = { ok: true; resumo: string } | { ok: false; motivo: string };
type PedidoDre = { arquivo: string; meses: MesDre[]; ano: number; responder: (r: { novo: Despesas; resumo: string } | null) => void };

const dataHora = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

function Fontes() {
  const acesso = useAcesso();
  const { registrarAuditoria, usuario, bases, propagarBase, propagarEstruturas, propagarInsumos, propagarMargensDescontos, linhasBom, itensBomExplodidos, listaInsumos, catalogo: produtos, demonstrativo, importarDemonstrativo } = usePrototype();
  const { pendencias } = useAuditor();
  const [propagando, setPropagando] = useState<string | null>(null);
  const [pedidoDre, setPedidoDre] = useState<PedidoDre | null>(null);
  const [arquivos, setArquivos] = useState<Arquivo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [enviando, setEnviando] = useState<CategoriaFonte | null>(null);
  const [excluirAlvo, setExcluirAlvo] = useState<Arquivo | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const ehAdmin = acesso.nivel === "admin";

  const carregar = useCallback(async () => {
    const { data, error } = await supabase
      .from("fontes_arquivos")
      .select("id,categoria,nome_arquivo,caminho,tamanho,enviado_por_email,created_at,propagado_em,propagacao_resumo")
      .order("created_at", { ascending: false });
    setCarregando(false);
    if (error) {
      toast.error("Não foi possível carregar os arquivos.");
      return;
    }
    setArquivos(data ?? []);
  }, []);

  useEffect(() => {
    if (acesso.logado) void carregar();
  }, [acesso.logado, carregar]);

  /** Lê o arquivo e atualiza a base correspondente; devolve o que foi feito ou por que não foi. */
  async function aplicar(categoria: string, nome: string, conteudo: Blob): Promise<Resultado> {
    if (!/\.(xlsx|xlsm|xls)$/i.test(nome)) return { ok: false, motivo: "Só planilhas Excel (.xlsx, .xlsm, .xls) atualizam a base." };
    try {
      if (categoria === "despesas") {
        const meses = await lerDreGerencial(new File([conteudo], nome));
        const escolha = await new Promise<{ novo: Despesas; resumo: string } | null>((responder) =>
          setPedidoDre({ arquivo: nome, meses, ano: anoDoArquivo(nome) ?? new Date().getFullYear(), responder }),
        );
        setPedidoDre(null);
        if (!escolha) return { ok: false, motivo: "Importação do DRE cancelada na conferência." };
        await importarDemonstrativo(escolha.novo, nome);
        return { ok: true, resumo: escolha.resumo };
      }
      if (categoria === "insumos") {
        const posicao = lerPosicaoCmc(await lerPlanilhas(conteudo));
        if (posicao) {
          // Código → rótulo de tudo que aparece nas estruturas (linhas diretas e materiais dos componentes).
          const uso = new Map<string, string>();
          produtos.forEach((p) => [...linhasBom(p.full), ...itensBomExplodidos(p.full)].forEach((l) => {
            const cod = l.item.split(" - ")[0]!.trim().toUpperCase();
            if (!uso.has(cod)) uso.set(cod, l.item);
          }));
          const r = montarCmc({ posicao, insumos: listaInsumos, uso, produtos: new Set(produtos.map((p) => p.codigo.toUpperCase())) });
          // O CMC do arquivo passa a ser o custo do item (coluna "CMC Omie"), usado nas estruturas e no preço.
          const cadastrados = new Map(listaInsumos.map((i) => [i.codigo.toUpperCase(), i]));
          if (!r.entradas.length) return { ok: false, motivo: "O arquivo não trouxe nenhuma matéria-prima ou insumo." };
          // Item do arquivo sem CMC mantém o custo que já tinha; se for novo, entra sem custo.
          // Item com pendência aberta no Auditor mantém o custo até alguém conferir o valor do Omie.
          const travados = insumosTravados(pendencias);
          await propagarInsumos(r.entradas.map((e) => {
            const atual = cadastrados.get(e.codigo.toUpperCase());
            return { codigo: atual?.codigo ?? e.codigo, descricao: atual?.descricao ?? e.descricao, custoUnitario: (travados.has(e.codigo.toUpperCase()) ? null : e.custoUnitario) ?? atual?.custoUnitario ?? null };
          }), nome);
          const mantidos = r.entradas.filter((e) => travados.has(e.codigo.toUpperCase())).length;
          const nota = mantidos ? ` ${mantidos} ${mantidos === 1 ? "item manteve" : "itens mantiveram"} o custo por pendência aberta no Auditor.` : "";
          const texto = resumoCmcTexto(r, posicao.periodos.length);
          return { ok: true, resumo: texto.includes(MARCA_FORA) ? texto.replace(MARCA_FORA, nota + MARCA_FORA) : texto + nota };
        }
        const { entradas, problemas } = await importarInsumosExcel(new File([conteudo], nome));
        const { atualizados, novos } = await propagarInsumos(entradas, nome);
        const partes = [`${atualizados} insumos atualizados`, novos ? `${novos} novos cadastrados` : "", problemas.length ? `${problemas.length} linhas ignoradas (${problemas[0]})` : ""];
        return { ok: true, resumo: `${partes.filter(Boolean).join(", ")}; os produtos que usam esses insumos foram reprecificados.` };
      }
      const planilhas = await lerPlanilhas(conteudo);
      if (categoria === "produtos" || categoria === "estruturas") {
        const arquivo = lerEstruturas(planilhas);
        if (!arquivo) return { ok: false, motivo: 'Planilha sem as colunas "Código do Produto", "Descrição do Item (completa)" e "Quantidade do Item".' };
        const { bom, resumo, novos } = montarEstruturas({ arquivo, catalogo: produtos, insumos: listaInsumos, atual: linhasBom, tampasPeloTraco: TAMPAS_PELO_TRACO });
        if (!resumo.atualizadas && !novos.length) return { ok: false, motivo: "Nenhum produto do arquivo está cadastrado no sistema." };
        const texto = resumoEstruturasTexto(resumo);
        await propagarEstruturas(bom, nome, texto, novos);
        return { ok: true, resumo: texto };
      }
      if (categoria === "logistica") {
        const lido = lerLogistica(planilhas);
        if (!lido) return { ok: false, motivo: 'Não encontrei os quadros "Fixos", "Variáveis" e "Km Rodados no mês" da aba Logística.' };
        await propagarBase("logistica", lido, nome);
        return { ok: true, resumo: `${lido.fixos.length} custos fixos, ${lido.variaveis.length} variáveis e ${lido.kmRodadosMes.toLocaleString("pt-BR")} km/mês atualizados.` };
      }
      if (categoria === "salarios") {
        const lido = lerSalarios(planilhas, bases.salarios.observacoes);
        if (!lido) return { ok: false, motivo: 'Não encontrei a tabela "Categoria / Salário Total / Colaboradores" com a linha MOD.' };
        await propagarBase("salarios", lido, nome);
        return { ok: true, resumo: `${lido.categorias.map((c) => c.categoria).join(" e ")} atualizados; o custo por hora dos setores foi recalculado.` };
      }
      if (categoria === "impostos") {
        const lido = lerImpostos(planilhas, bases.impostos.tonial);
        if (!lido) return { ok: false, motivo: 'Não encontrei as tabelas "VENDA NORMAL" / "VENDA COM BASE REDUZIDA" com ICMS, PIS, COFINS, IRPJ e CSLL.' };
        await propagarBase("impostos", lido, nome);
        return { ok: true, resumo: `${lido.cenarios.reduce((n, c) => n + c.itens.length, 0)} alíquotas por família atualizadas em ${lido.cenarios.map((c) => `${c.nome} (${c.itens.length})`).join(" e ")}; cenário Simples mantido.` };
      }
      if (categoria === "margens_descontos") {
        const lido = lerMargensDescontos(planilhas);
        if (!lido) return { ok: false, motivo: 'Não encontrei as colunas "ID", "Margem (%)" e a de desconto máximo do vendedor.' };
        return { ok: true, resumo: resumoMargensDescontosTexto(await propagarMargensDescontos(lido, nome)) };
      }
      return { ok: false, motivo: "Base sem propagação." };
    } catch (e) {
      setPedidoDre(null);
      return { ok: false, motivo: e instanceof Error ? e.message : "Não foi possível ler o arquivo." };
    }
  }

  /** Aplica o arquivo e grava no histórico se ele foi propagado ou só arquivado. */
  async function propagar(alvo: { id: string; categoria: string; nome_arquivo: string }, conteudo: Blob) {
    setPropagando(alvo.id);
    const r = await aplicar(alvo.categoria, alvo.nome_arquivo, conteudo);
    await supabase
      .from("fontes_arquivos")
      .update(r.ok ? { propagado_em: new Date().toISOString(), propagacao_resumo: r.resumo } : { propagacao_resumo: r.motivo })
      .eq("id", alvo.id);
    setPropagando(null);
    if (r.ok) toast.success(`"${alvo.nome_arquivo}" propagado. ${r.resumo}`);
    else toast.warning(`"${alvo.nome_arquivo}" ficou só arquivado. ${r.motivo}`);
  }

  async function propagarGuardado(a: Arquivo) {
    const { data, error } = await supabase.storage.from(BUCKET_FONTES).download(a.caminho);
    if (error || !data) {
      toast.error("Não foi possível abrir o arquivo guardado.");
      return;
    }
    await propagar(a, data);
    void carregar();
  }

  async function enviar(categoria: CategoriaFonte, lista: File[]) {
    if (lista.length === 0) return;
    const nomeBase = BASES_FONTE.find((c) => c.categorias.some((id) => id === categoria))?.nome ?? categoria;
    setEnviando(categoria);
    let enviados = 0;
    for (const arquivo of lista) {
      const erro = validarFonte(arquivo);
      if (erro) {
        toast.error(erro);
        continue;
      }
      const caminho = caminhoFonte(categoria, arquivo.name, crypto.randomUUID());
      const up = await supabase.storage.from(BUCKET_FONTES).upload(caminho, arquivo, {
        ...(arquivo.type ? { contentType: arquivo.type } : {}),
      });
      if (up.error) {
        toast.error(`Não foi possível enviar "${arquivo.name}".`);
        continue;
      }
      const reg = await supabase.from("fontes_arquivos").insert({
        categoria,
        nome_arquivo: arquivo.name,
        caminho,
        tamanho: arquivo.size,
        tipo: arquivo.type || null,
        enviado_por_email: usuario || null,
      }).select("id").single();
      if (reg.error || !reg.data) {
        await supabase.storage.from(BUCKET_FONTES).remove([caminho]);
        toast.error(`Não foi possível registrar "${arquivo.name}".`);
        continue;
      }
      enviados += 1;
      registrarAuditoria({
        modulo: "Bases/Fontes",
        registro: nomeBase,
        campo: "Arquivo",
        valorAnterior: "—",
        valorNovo: arquivo.name,
        motivo: "Arquivo de fonte enviado",
      });
      await carregar();
      await propagar({ id: reg.data.id, categoria, nome_arquivo: arquivo.name }, arquivo);
    }
    setEnviando(null);
    if (enviados > 0) {
      void carregar();
    }
  }

  async function baixar(a: Arquivo) {
    const { data, error } = await supabase.storage
      .from(BUCKET_FONTES)
      .createSignedUrl(a.caminho, 60, { download: a.nome_arquivo });
    if (error || !data?.signedUrl) {
      toast.error("Não foi possível baixar o arquivo.");
      return;
    }
    const link = document.createElement("a");
    link.href = data.signedUrl;
    link.download = a.nome_arquivo;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function confirmarExclusao() {
    if (!excluirAlvo) return;
    setExcluindo(true);
    const alvo = excluirAlvo;
    const { error } = await supabase.from("fontes_arquivos").delete().eq("id", alvo.id);
    if (!error) await supabase.storage.from(BUCKET_FONTES).remove([alvo.caminho]);
    setExcluindo(false);
    if (error) {
      toast.error("Não foi possível excluir o arquivo.");
      return;
    }
    registrarAuditoria({
      modulo: "Bases/Fontes",
      registro: BASES_FONTE.find((c) => c.categorias.some((id) => id === alvo.categoria))?.nome ?? alvo.categoria,
      campo: "Arquivo",
      valorAnterior: alvo.nome_arquivo,
      valorNovo: "—",
      motivo: "Arquivo de fonte excluído",
    });
    toast.success("Arquivo excluído.");
    setExcluirAlvo(null);
    void carregar();
  }

  const ultimo = arquivos[0];
  const basesComArquivo = BASES_FONTE.filter((c) => arquivos.some((a) => c.categorias.some((id) => id === a.categoria))).length;

  return (
    <>
      <PageHeader
        titulo="Bases/Fontes"
        fonte="Arquivos enviados por Administrador e Gerente nesta aba. Cada envio atualiza a aba da base correspondente e fica marcado como Propagada; se o arquivo não for reconhecido, fica só arquivado."
        descricao="Envie aqui a planilha de cada base: o sistema guarda o arquivo e atualiza a aba correspondente na hora. Cada envio fica no histórico com data e responsável; o mais recente de cada base aparece como vigente."
      />

      {pedidoDre ? (
        <ImportarDre
          arquivo={pedidoDre.arquivo}
          meses={pedidoDre.meses}
          anoInicial={pedidoDre.ano}
          base={demonstrativo}
          onConfirmar={(novo, resumo) => pedidoDre.responder({ novo, resumo })}
          onCancelar={() => pedidoDre.responder(null)}
        />
      ) : null}

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <KPI rotulo="Arquivos guardados" fonte="Contagem dos arquivos enviados nesta aba." valor={arquivos.length} />
        <KPI
          rotulo="Bases com arquivo"
          fonte="Contagem das bases com arquivos guardados; Produtos e Estruturas compartilham uma base."
          valor={`${basesComArquivo} de ${BASES_FONTE.length}`}
        />
        <KPI
          rotulo="Último envio"
          fonte="Data do arquivo mais recente guardado nesta aba."
          valor={ultimo ? dataHora.format(new Date(ultimo.created_at)) : "—"}
          {...(ultimo?.enviado_por_email ? { detalhe: ultimo.enviado_por_email } : {})}
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        {BASES_FONTE.map((c) => (
          <BaseCard
            key={c.id}
            id={c.id}
            nome={c.nome}
            descricao={c.descricao}
            arquivos={arquivos.filter((a) => c.categorias.some((id) => id === a.categoria))}
            carregando={carregando}
            enviando={enviando === c.id}
            bloqueado={enviando !== null || propagando !== null}
            propagando={propagando}
            onPropagar={(a) => void propagarGuardado(a)}
            podeExcluir={ehAdmin}
            onEnviar={(lista) => void enviar(c.id, lista)}
            onBaixar={(a) => void baixar(a)}
            onExcluir={setExcluirAlvo}
          />
        ))}
      </div>

      <AlertDialog
        open={excluirAlvo !== null}
        onOpenChange={(aberto) => {
          if (!aberto && !excluindo) setExcluirAlvo(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir este arquivo?</AlertDialogTitle>
            <AlertDialogDescription>
              "{excluirAlvo?.nome_arquivo}" será apagado de vez e não poderá ser recuperado. A
              exclusão fica registrada em Logs e Controle.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={excluindo}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={excluindo}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                void confirmarExclusao();
              }}
            >
              <Trash2 />
              {excluindo ? "Excluindo…" : "Excluir arquivo"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function BaseCard({
  id,
  nome,
  descricao,
  arquivos,
  carregando,
  enviando,
  bloqueado,
  propagando,
  podeExcluir,
  onEnviar,
  onPropagar,
  onBaixar,
  onExcluir,
}: {
  id: string;
  nome: string;
  descricao: string;
  arquivos: Arquivo[];
  carregando: boolean;
  enviando: boolean;
  bloqueado: boolean;
  propagando: string | null;
  podeExcluir: boolean;
  onPropagar: (a: Arquivo) => void;
  onEnviar: (lista: File[]) => void;
  onBaixar: (a: Arquivo) => void;
  onExcluir: (a: Arquivo) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [sobre, setSobre] = useState(false);

  return (
    <Panel
      titulo={nome}
      subtitulo={descricao}
      fonte={id === "margens_descontos" ? 'Planilhas de margens e tetos de desconto enviadas nesta aba. "Propagada" indica que a coluna "Margem (%)" atualizou a margem, a coluna de desconto máximo atualizou o teto de desconto na Precificação e a coluna "TipoDeVenda" atualizou o tipo de venda na aba Produtos.' : `Arquivos de origem da base ${nome}, enviados nesta aba. "Propagada" indica que o arquivo atualizou os dados da aba ${nome}.`}
      acoes={
        <Button size="sm" disabled={bloqueado} onClick={() => input.current?.click()}>
          {enviando ? <Loader2 className="animate-spin" /> : <Upload />}
          {enviando ? "Enviando…" : "Upload arquivo"}
        </Button>
      }
    >
      <input
        ref={input}
        type="file"
        multiple
        className="hidden"
        aria-label={`Enviar arquivo para ${nome}`}
        data-base={id}
        onChange={(e) => {
          onEnviar(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!bloqueado) setSobre(true);
        }}
        onDragLeave={() => setSobre(false)}
        onDrop={(e) => {
          e.preventDefault();
          setSobre(false);
          if (!bloqueado) onEnviar(Array.from(e.dataTransfer.files));
        }}
        className={cn(
          "rounded-sm border border-dashed px-3 py-2 text-center text-xs text-muted-foreground transition-colors",
          sobre ? "border-primary bg-primary/5 text-foreground" : "border-border",
        )}
      >
        Arraste arquivos para cá ou use "Upload arquivo" · até 50 MB cada · {id === "margens_descontos" ? "o envio atualiza margens, tetos e tipo de venda dos produtos" : "o envio atualiza a aba desta base"}
      </div>

      {carregando ? (
        <p className="mt-3 text-sm text-muted-foreground">Carregando…</p>
      ) : arquivos.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Nenhum arquivo guardado nesta base ainda.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {arquivos.map((a, i) => (
            <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2">
              <div className="flex min-w-0 items-start gap-2">
                <FileSpreadsheet className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground" title={a.nome_arquivo}>{a.nome_arquivo}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    {i === 0 ? (
                      <span className="shrink-0 rounded-sm bg-green-soft px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-accent-foreground uppercase">
                        Vigente
                      </span>
                    ) : null}
                    {propagando === a.id ? (
                      <span className="flex shrink-0 items-center gap-1 text-[10px] font-bold tracking-wide text-muted-foreground uppercase">
                        <Loader2 className="size-3 animate-spin" /> Propagando…
                      </span>
                    ) : a.propagado_em ? (
                      <span
                        data-testid="tag-propagada"
                        title={`Propagada em ${dataHora.format(new Date(a.propagado_em))}`}
                        className="shrink-0 rounded-sm bg-primary px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-primary-foreground uppercase"
                      >
                        Propagada
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-sm border border-border px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-muted-foreground uppercase">
                        Só arquivada
                      </span>
                    )}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {dataHora.format(new Date(a.created_at))} · {tamanhoLegivel(a.tamanho)}
                    {a.enviado_por_email ? ` · ${a.enviado_por_email}` : ""}
                  </p>
                  {a.propagacao_resumo ? (
                    <ResumoPropagacao texto={a.propagacao_resumo} />
                  ) : null}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {i === 0 && !a.propagado_em && /\.(xlsx|xlsm|xls)$/i.test(a.nome_arquivo) ? (
                  <Button size="sm" variant="outline" disabled={bloqueado} onClick={() => onPropagar(a)}>
                    <RefreshCw /> Propagar
                  </Button>
                ) : null}
                <Button size="icon" variant="ghost" aria-label={`Baixar ${a.nome_arquivo}`} onClick={() => onBaixar(a)}>
                  <Download />
                </Button>
                {podeExcluir ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Excluir ${a.nome_arquivo}`}
                    className="text-destructive hover:text-destructive"
                    onClick={() => onExcluir(a)}
                  >
                    <Trash2 />
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Resumo do que a propagação fez; a lista de itens fora das estruturas fica recolhida. */
function ResumoPropagacao({ texto }: { texto: string }) {
  const [resumo, fora] = texto.split(MARCA_FORA);
  const itens = fora ? fora.split(" | ") : [];
  return (
    <div className="mt-0.5 text-[11px] text-muted-foreground">
      <p data-testid="resumo-propagacao">{resumo}</p>
      {itens.length ? (
        <details className="mt-1" data-testid="fora-das-estruturas">
          <summary className="cursor-pointer font-medium text-amber-700">
            {itens.length} {itens.length === 1 ? "item não está" : "itens não estão"} em nenhuma estrutura
          </summary>
          <ul className="mt-1 max-h-48 list-disc space-y-0.5 overflow-y-auto pl-4">
            {itens.map((i) => <li key={i}>{i}</li>)}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
