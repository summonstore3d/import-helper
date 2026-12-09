import { useState } from "react";
import { Check, Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { EmptyNote, Panel } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { dataHoraBR } from "@/lib/format";
import { aberta, ordenarPendencias } from "@/lib/pendencias";
import { cn } from "@/lib/utils";
import { useAuditor } from "@/state/auditor";

export function AuditorPendencias() {
  const { pendencias, adicionarPendencia, alternarPendencia, excluirPendencia, podeEditar } = useAuditor();
  const [titulo, setTitulo] = useState("");
  const [detalhe, setDetalhe] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const lista = ordenarPendencias(pendencias);

  async function executar(acao: () => Promise<string | null>, sucesso: string) {
    setOcupado(true);
    const falha = await acao();
    setOcupado(false);
    if (falha) toast.error(falha);
    else toast.success(sucesso);
    return !falha;
  }

  return (
    <>
      <Panel
        className="mt-4"
        titulo="Nova pendência"
        subtitulo="Um ponto que alguém precisa conferir fora do sistema"
        fonte="Pendências são anotadas aqui por Administrador e Gerente; não mudam o status nem o relatório do Auditor."
      >
        <form
          className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] md:items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await executar(() => adicionarPendencia(titulo, detalhe), "Pendência registrada.")) { setTitulo(""); setDetalhe(""); }
          }}
        >
          <label className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            O que conferir
            <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} required className="mt-1 h-9 w-full rounded-sm border border-input bg-background px-2 text-sm font-normal text-foreground normal-case outline-none focus:border-ring" />
          </label>
          <label className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Detalhes
            <input value={detalhe} onChange={(e) => setDetalhe(e.target.value)} maxLength={500} className="mt-1 h-9 w-full rounded-sm border border-input bg-background px-2 text-sm font-normal text-foreground normal-case outline-none focus:border-ring" />
          </label>
          <Button type="submit" size="sm" disabled={!podeEditar || ocupado || !titulo.trim()}><Plus className="size-4" /> Adicionar</Button>
        </form>
      </Panel>

      <Panel
        className="mt-4"
        titulo="Pendências"
        subtitulo={`${lista.filter(aberta).length} em aberto de ${lista.length}`}
        fonte="Lista gravada nesta aba. Enquanto uma pendência de custo está aberta, o Propagar de Matéria-prima e Insumos não troca o custo dos itens citados nela."
        bodyClassName="p-0"
      >
        {lista.length ? (
          <ul className="divide-y divide-border">
            {lista.map((p) => (
              <li key={p.id} data-testid="pendencia" className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className={cn("rounded-sm px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase", aberta(p) ? "bg-warn text-warn-foreground" : "bg-green-soft text-accent-foreground")}>{aberta(p) ? "Em aberto" : "Resolvida"}</span>
                    <span className={cn("text-sm font-semibold", aberta(p) ? "text-foreground" : "text-muted-foreground line-through")}>{p.titulo}</span>
                  </p>
                  {p.detalhe ? <p className="mt-1 text-sm text-muted-foreground">{p.detalhe}</p> : null}
                  {p.insumos?.length && aberta(p) ? <p className="mt-1 text-xs font-medium text-foreground">Custo travado no Propagar: {p.insumos.join(", ")}</p> : null}
                  <p className="mt-1 text-xs text-muted-foreground">
                    Aberta em {dataHoraBR(p.criadaEm)} por {p.criadaPor}
                    {p.resolvidaEm ? ` · resolvida em ${dataHoraBR(p.resolvidaEm)} por ${p.resolvidaPor ?? "—"}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <Button type="button" size="sm" variant="outline" disabled={!podeEditar || ocupado} onClick={() => void executar(() => alternarPendencia(p.id), aberta(p) ? "Pendência resolvida." : "Pendência reaberta.")}>
                    {aberta(p) ? <><Check className="size-4" /> Resolver</> : <><RotateCcw className="size-4" /> Reabrir</>}
                  </Button>
                  <Button type="button" size="icon" variant="outline" aria-label={`Excluir pendência ${p.titulo}`} disabled={!podeEditar || ocupado} onClick={() => { if (window.confirm("Excluir esta pendência?")) void executar(() => excluirPendencia(p.id), "Pendência excluída."); }}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="p-4"><EmptyNote>Nenhuma pendência registrada.</EmptyNote></div>
        )}
      </Panel>
    </>
  );
}
