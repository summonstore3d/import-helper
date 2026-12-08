import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Download, FileSpreadsheet, Loader2, Trash2, Upload } from "lucide-react";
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
import { cn } from "@/lib/utils";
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
      { name: "description", content: "Envie e guarde os arquivos de origem de cada base: produtos, estruturas, despesas, logística, salários e impostos." },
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
};

const dataHora = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

function Fontes() {
  const acesso = useAcesso();
  const { registrarAuditoria, usuario } = usePrototype();
  const [arquivos, setArquivos] = useState<Arquivo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [enviando, setEnviando] = useState<CategoriaFonte | null>(null);
  const [excluirAlvo, setExcluirAlvo] = useState<Arquivo | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const ehAdmin = acesso.nivel === "admin";

  const carregar = useCallback(async () => {
    const { data, error } = await supabase
      .from("fontes_arquivos")
      .select("id,categoria,nome_arquivo,caminho,tamanho,enviado_por_email,created_at")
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
      });
      if (reg.error) {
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
    }
    setEnviando(null);
    if (enviados > 0) {
      toast.success(enviados === 1 ? "Arquivo guardado." : `${enviados} arquivos guardados.`);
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
        fonte="Arquivos enviados por Administrador e Gerente nesta aba. Guardar um arquivo aqui não altera os dados das outras abas."
        descricao="Guarde aqui as planilhas e documentos de origem de cada base. Cada envio fica no histórico com data e responsável; o mais recente de cada base aparece como vigente."
      />

      <div className="grid gap-4 sm:grid-cols-3">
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
            bloqueado={enviando !== null}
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
  podeExcluir,
  onEnviar,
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
  podeExcluir: boolean;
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
      fonte={`Arquivos de origem da base ${nome}, enviados nesta aba.`}
      acoes={
        <Button size="sm" disabled={bloqueado} onClick={() => input.current?.click()}>
          {enviando ? <Loader2 className="animate-spin" /> : <Upload />}
          {enviando ? "Enviando…" : "Enviar arquivo"}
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
        Arraste arquivos para cá ou use "Enviar arquivo" · até 50 MB cada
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
                  <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <span className="truncate" title={a.nome_arquivo}>{a.nome_arquivo}</span>
                    {i === 0 ? (
                      <span className="shrink-0 rounded-sm bg-green-soft px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-accent-foreground uppercase">
                        Vigente
                      </span>
                    ) : null}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {dataHora.format(new Date(a.created_at))} · {tamanhoLegivel(a.tamanho)}
                    {a.enviado_por_email ? ` · ${a.enviado_por_email}` : ""}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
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
