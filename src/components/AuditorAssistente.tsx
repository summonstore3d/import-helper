import { RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { PromptInput, PromptInputFooter, PromptInputSubmit, PromptInputTextarea } from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Panel } from "@/components/ui-kit";
import { supabase } from "@/integrations/supabase/client";
import type { Parametros, Relatorio } from "@/lib/auditor";
import { MENSAGENS_MAXIMAS, montarContexto, PERGUNTA_MAXIMA, type MensagemAssistente } from "@/lib/auditor-assistente";

export type PedidoAoAssistente = { id: number; criterioId: string; texto: string };
type Estado = "ready" | "submitted" | "streaming";
type Item = MensagemAssistente & { id: number };

const SUGESTOES = [
  "Por que o status está assim e o que corrijo primeiro?",
  "Quais ocorrências mais distorcem o preço final?",
  "Há uma causa comum entre as falhas de estrutura?",
  "Quais alertas parecem limite sensível demais, e não erro de cadastro?",
];

export default function AuditorAssistente({ relatorio, parametros, pedido, ativo }: { relatorio: Relatorio; parametros: Parametros; pedido: PedidoAoAssistente | null; ativo: boolean }) {
  const [itens, setItens] = useState<Item[]>([]);
  const [estado, setEstado] = useState<Estado>("ready");
  const [erro, setErro] = useState<string | null>(null);
  const [focoId, setFocoId] = useState<string | null>(null);
  const itensRef = useRef<Item[]>([]);
  const ocupado = useRef(false);
  const cancelar = useRef<AbortController | null>(null);
  const seq = useRef(0);
  const pedidoAtendido = useRef(0);
  const caixa = useRef<HTMLDivElement>(null);
  const dados = useRef({ relatorio, parametros });
  dados.current = { relatorio, parametros };

  const focar = useCallback(() => caixa.current?.querySelector("textarea")?.focus(), []);
  const gravar = useCallback((proximos: Item[]) => { itensRef.current = proximos; setItens(proximos); }, []);

  const enviar = useCallback(async (texto: string, foco: string | null) => {
    const pergunta = texto.trim().slice(0, PERGUNTA_MAXIMA);
    if (!pergunta || ocupado.current) return;
    ocupado.current = true;
    setErro(null);
    const anteriores = itensRef.current;
    const conversa: Item[] = [...anteriores, { id: ++seq.current, papel: "usuario", texto: pergunta }];
    gravar(conversa);
    setEstado("submitted");
    const controle = new AbortController();
    cancelar.current = controle;
    const respostaId = ++seq.current;
    let resposta = "";
    const falhar = (mensagem: string) => {
      setErro(mensagem);
      if (!resposta) gravar(conversa);
    };

    try {
      const { data: sessao } = await supabase.auth.getSession();
      const token = sessao.session?.access_token;
      if (!token) { falhar("Sua sessão expirou. Entre de novo para usar o assistente."); return; }
      const r = await fetch("/api/auditor-assistente", {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        signal: controle.signal,
        body: JSON.stringify({
          mensagens: conversa.slice(-MENSAGENS_MAXIMAS).map(({ papel, texto: t }) => ({ papel, texto: t })),
          contexto: montarContexto(dados.current.relatorio, dados.current.parametros, foco),
        }),
      });
      if (!r.ok || !r.body) {
        const corpo: unknown = await r.json().catch(() => null);
        const mensagem = corpo && typeof corpo === "object" && typeof (corpo as { erro?: unknown }).erro === "string" ? (corpo as { erro: string }).erro : null;
        falhar(mensagem ?? "Não foi possível obter a resposta do assistente agora.");
        return;
      }
      const leitor = r.body.getReader();
      const decodificador = new TextDecoder();
      let resto = "";
      let terminou = false;
      for (;;) {
        const { done, value } = await leitor.read();
        if (done) break;
        resto += decodificador.decode(value, { stream: true });
        const linhas = resto.split("\n");
        resto = linhas.pop() ?? "";
        for (const l of linhas) {
          if (!l.trim()) continue;
          let ev: { t?: string; v?: string };
          try { ev = JSON.parse(l) as { t?: string; v?: string }; } catch { continue; }
          if (ev.t === "d" && typeof ev.v === "string") {
            resposta += ev.v;
            setEstado("streaming");
            gravar([...conversa, { id: respostaId, papel: "assistente", texto: resposta }]);
          } else if (ev.t === "e") {
            terminou = true;
            falhar(ev.v ?? "Não foi possível obter a resposta do assistente agora.");
          } else if (ev.t === "f") terminou = true;
        }
      }
      if (!terminou) falhar("A resposta foi interrompida antes do fim. Pergunte de novo se precisar do restante.");
    } catch {
      if (!controle.signal.aborted) falhar("Falha de conexão ao falar com o assistente. Tente de novo.");
    } finally {
      ocupado.current = false;
      cancelar.current = null;
      setEstado("ready");
      focar();
    }
  }, [focar, gravar]);

  useEffect(() => {
    if (pedido && pedido.id !== pedidoAtendido.current) {
      pedidoAtendido.current = pedido.id;
      setFocoId(pedido.criterioId);
      void enviar(pedido.texto, pedido.criterioId);
    } else if (ativo) focar();
  }, [pedido, ativo, enviar, focar]);

  const recomecar = () => {
    cancelar.current?.abort();
    gravar([]);
    setErro(null);
    setFocoId(null);
    focar();
  };
  const criterioEmFoco = focoId ? relatorio.resultados.find((r) => r.criterio.id === focoId)?.criterio.nome : null;
  const cheia = itens.length >= MENSAGENS_MAXIMAS;

  return (
    <Panel
      className="mt-4"
      titulo="Assistente do Auditor"
      fonte="Respostas geradas por um modelo de IA a partir do relatório atual do Auditor (status, parâmetros, critérios e ocorrências). O relatório continua sendo calculado pelas regras fixas."
      subtitulo="Explica causas prováveis e sugere correções em ordem de prioridade"
      bodyClassName="p-0"
      acoes={
        itens.length ? (
          <button type="button" onClick={recomecar} className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-border px-3 text-sm font-semibold text-foreground hover:bg-secondary">
            <RotateCcw className="size-4" /> Recomeçar
          </button>
        ) : null
      }
    >
      <div className="flex h-[620px] flex-col" ref={caixa}>
        <Conversation className="min-h-0">
          <ConversationContent className="gap-6">
            {itens.length === 0 ? (
              <div className="mx-auto flex max-w-xl flex-col items-center gap-3 py-8 text-center">
                <img src="/favicon.png" alt="" width={48} height={48} className="size-12 rounded-md bg-navy p-1.5" />
                <p className="text-base font-bold text-foreground">Pergunte sobre o relatório</p>
                <p className="text-sm text-muted-foreground">
                  O assistente lê o relatório como está agora — {relatorio.falhas} {relatorio.falhas === 1 ? "critério com falha" : "critérios com falha"} e {relatorio.alertas} com alerta — e explica o que provavelmente causou cada ocorrência e o que corrigir primeiro.
                </p>
                <div className="mt-2 flex flex-wrap justify-center gap-2">
                  {SUGESTOES.map((s) => (
                    <button key={s} type="button" onClick={() => void enviar(s, focoId)} className="rounded-full border border-border bg-card px-3 py-1.5 text-left text-xs font-semibold text-foreground hover:bg-secondary">
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {itens.map((m) => (
              <Message key={m.id} from={m.papel === "usuario" ? "user" : "assistant"}>
                <MessageContent className={m.papel === "usuario" ? "group-[.is-user]:bg-navy group-[.is-user]:text-navy-foreground" : undefined}>
                  {m.papel === "usuario" ? <p className="whitespace-pre-wrap">{m.texto}</p> : <MessageResponse>{m.texto}</MessageResponse>}
                </MessageContent>
              </Message>
            ))}
            {estado === "submitted" ? <Shimmer className="text-sm">Analisando o relatório…</Shimmer> : null}
            {erro ? <p role="alert" className="rounded-md border border-destructive bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">{erro}</p> : null}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>

        <div className="border-t border-border p-3">
          {criterioEmFoco ? (
            <p className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>Em foco: <span className="font-semibold text-foreground">{criterioEmFoco}</span></span>
              <button type="button" onClick={() => setFocoId(null)} className="font-semibold text-foreground underline underline-offset-2">Tirar o foco</button>
            </p>
          ) : null}
          {cheia ? (
            <p className="text-sm text-muted-foreground">Esta conversa chegou ao limite. Clique em Recomeçar para fazer novas perguntas.</p>
          ) : (
            <PromptInput
              onSubmit={(mensagem) => {
                if (ocupado.current) return Promise.reject(new Error("ocupado"));
                void enviar(mensagem.text, focoId);
                return undefined;
              }}
            >
              <PromptInputTextarea placeholder="Ex.: por que o TB004 foi apontado no peso do roteiro?" maxLength={PERGUNTA_MAXIMA} aria-label="Pergunta ao assistente do Auditor" />
              <PromptInputFooter className="justify-between">
                <span className="text-[11px] text-muted-foreground">Respostas geradas por IA: confira antes de alterar um cadastro.</span>
                <PromptInputSubmit status={estado} onStop={() => cancelar.current?.abort()} aria-label={estado === "ready" ? "Enviar pergunta" : "Parar resposta"} />
              </PromptInputFooter>
            </PromptInput>
          )}
        </div>
      </div>
    </Panel>
  );
}
