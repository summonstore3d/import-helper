import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { parametros } from "@/data";
import { money, moneyPreciso, pct, qtd } from "@/lib/format";
import { r2, r2pct } from "@/lib/arredondar";
import { custoMPComPerda, custoMPOriginal } from "@/lib/pricing";
import { descricaoProblema } from "@/lib/correcoes";
import { volumeConcreto } from "@/lib/volume-concreto";
import { usePrototype } from "@/state/prototype";
import { EmptyNote, KPI, PageHeader, Panel, Td, Th } from "@/components/ui-kit";

type Search = { produto?: string | undefined };

export const Route = createFileRoute("/bom")({
  validateSearch: (search: Record<string, unknown>): Search =>
    typeof search["produto"] === "string" ? { produto: search["produto"] } : {},
  head: () => ({
    meta: [
      { title: "Estruturas / BOM — Sistema de Precificação" },
      {
        name: "description",
        content:
          "Estrutura de materiais (BOM) de cada produto de concreto, com quantidade, unidade e custo unitário reais dos insumos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:title", content: "Estruturas / BOM — Sistema de Precificação" },
      {
        property: "og:description",
        content: "Composição de matéria-prima por produto, atualizada pelo OMIE via Bases/Fontes.",
      },
    ],
  }),
  component: Bom,
});

function normalizar(texto: string) {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

function SearchSelect({
  valor,
  opcoes,
  onChange,
  placeholder,
  className,
}: {
  valor: string;
  opcoes: string[];
  onChange: (valor: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [destaque, setDestaque] = useState(0);
  const raiz = useRef<HTMLDivElement>(null);

  const filtradas = useMemo(() => {
    const termo = normalizar(busca.trim());
    if (!termo) return opcoes;
    return opcoes.filter((o) => normalizar(o).includes(termo));
  }, [opcoes, busca]);

  useEffect(() => {
    function aoClicarFora(e: MouseEvent) {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false);
    }
    document.addEventListener("mousedown", aoClicarFora);
    return () => document.removeEventListener("mousedown", aoClicarFora);
  }, []);

  function escolher(opcao: string) {
    onChange(opcao);
    setBusca("");
    setAberto(false);
  }

  return (
    <div ref={raiz} className={`relative ${className ?? ""}`}>
      <div
        className="flex h-9 cursor-pointer items-center gap-2 rounded-sm border border-input bg-background px-2 text-sm focus-within:border-ring"
        onClick={() => {
          setAberto(true);
          raiz.current?.querySelector("input")?.focus();
        }}
      >
        <Search className="size-3.5 shrink-0 text-muted-foreground" />
        {aberto ? (
          <input
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value);
              setDestaque(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setDestaque((d) => Math.min(d + 1, filtradas.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setDestaque((d) => Math.max(d - 1, 0));
              } else if (e.key === "Enter" && filtradas[destaque]) {
                e.preventDefault();
                escolher(filtradas[destaque]);
              } else if (e.key === "Escape") {
                setAberto(false);
                setBusca("");
              }
            }}
            placeholder={placeholder ?? "Digite para buscar…"}
            className="w-full bg-transparent outline-none placeholder:text-muted-foreground"
          />
        ) : (
          <span className="w-full truncate">{valor || (placeholder ?? "Selecione…")}</span>
        )}
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
      </div>
      {aberto ? (
        <ul className="absolute z-40 mt-1 max-h-64 w-full overflow-auto rounded-sm border border-border bg-popover py-1 shadow-panel">
          {filtradas.length === 0 ? (
            <li className="px-3 py-2 text-xs text-muted-foreground">Nenhum resultado para “{busca}”.</li>
          ) : (
            filtradas.slice(0, 100).map((opcao, i) => (
              <li key={opcao}>
                <button
                  type="button"
                  onMouseEnter={() => setDestaque(i)}
                  onClick={() => escolher(opcao)}
                  className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${
                    i === destaque ? "bg-secondary" : ""
                  }`}
                >
                  <Check className={`size-3.5 shrink-0 ${opcao === valor ? "text-green" : "opacity-0"}`} />
                  <span className="truncate">{opcao}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}

function Bom() {
  const { produto } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { itensBom, itensBomExplodidos, catalogo: produtos, premissas } = usePrototype();

  const selecionado = produto && produtos.some((p) => p.full === produto) ? produto : parametros.produtoExemplo;
  const itens = itensBom(selecionado);
  const explodidos = itensBomExplodidos(selecionado);
  const custoMP = custoMPComPerda(explodidos, premissas.perdaMp);
  const totalAtual = custoMP.total;
  const original = custoMPOriginal(selecionado);
  const volume = volumeConcreto(explodidos, premissas.fatorAguaCimento, premissas.densidadeConcreto);
  const semPremissa = !(premissas.fatorAguaCimento > 0) || !(premissas.densidadeConcreto > 0);
  const kg = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} kg`;

  return (
    <>
      <PageHeader
        titulo="Estruturas / BOM" fonte="Estrutura cadastrada no OMIE e importada pelo quadro Produtos e Estruturas em Bases/Fontes."
        aba="Custo MP por Produto"
        descricao="Consulta da composição de matéria-prima por produto."
        acoes={
          <SearchSelect
            valor={selecionado}
            opcoes={produtos.map((p) => p.full)}
            onChange={(v) => navigate({ search: { produto: v } })}
            placeholder="Buscar produto por nome ou código…"
            className="w-[26rem] max-w-full"
          />
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KPI rotulo="Materiais após explosão" fonte="Estrutura do produto com todos os produtos-componentes abertos em seus materiais." valor={qtd(explodidos.length)} detalhe={`${qtd(itens.length)} linhas cadastradas antes da explosão`} />
        <KPI rotulo="Custo de matéria-prima" fonte="Soma de quantidade × CMC Omie de cada componente + perda de cada componente (índice de Premissas Precificação). É o valor usado no preço." valor={money(totalAtual)} detalhe={`${money(custoMP.materiais)} de materiais + ${money(custoMP.perda)} de perda (${pct(premissas.perdaMp, 2)})`} destaque />
        <KPI
          rotulo="Custo MP na planilha" fonte="Total de matéria-prima do produto na planilha original, guardado só para comparação."
          valor={original === null ? "—" : money(original)}
          detalhe="Valor de referência original"
        />
      </div>

      <Panel
        className="mt-4"
        titulo="Materiais após explosão"
        fonte="Derivação da estrutura vigente: cada produto-componente é substituído por seus materiais, com as quantidades multiplicadas. Horas de produção não são somadas."
        subtitulo="Esta é a composição usada no custo de matéria-prima, na Precificação e no Auditor."
        bodyClassName="p-0"
      >
        {explodidos.length === 0 ? (
          <div className="p-4"><EmptyNote>Este produto não possui materiais na estrutura.</EmptyNote></div>
        ) : (
          <div className="max-h-[52vh] overflow-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <Th fonte="Material depois de abrir os produtos usados como componentes.">Material</Th>
                  <Th fonte="Produto de onde o material foi herdado; Direto indica lançamento na própria estrutura.">Origem</Th>
                  <Th align="right" fonte="Quantidade do material multiplicada pela quantidade de cada produto-componente.">Quantidade</Th>
                  <Th>Unidade</Th>
                  <Th align="right" fonte="CMC Omie vigente do material na aba Matéria-prima e Insumos.">CMC OMIE</Th>
                  <Th align="right" fonte="Quantidade explodida × CMC Omie vigente.">Qtd × CMC</Th>
                  <Th align="right" fonte="Índice de perda de matéria-prima e insumos de Premissas Precificação aplicado ao componente: (quantidade × CMC Omie) × perda.">Perda ({pct(premissas.perdaMp, 2)})</Th>
                  <Th align="right" fonte="Quantidade × CMC Omie + perda do componente.">Custo total</Th>
                </tr>
              </thead>
              <tbody>
                {explodidos.map((l, i) => (
                  <tr key={`${l.item}-${l.unidade ?? ""}-${i}`} className="odd:bg-secondary/30">
                    <Td className="max-w-[28rem] truncate">{l.item}</Td>
                    <Td className="max-w-36 text-xs text-muted-foreground">
                      <span className="block truncate" title={l.origens?.join("; ")}>
                        {l.origens?.length ? l.origens.map((o) => o.split(" - ")[0]).join(", ") : "Direto"}
                      </span>
                    </Td>
                    <Td align="right">{qtd(l.quantidade)}</Td>
                    <Td>{l.unidade ?? "—"}</Td>
                    <Td align="right">{moneyPreciso(l.custoUnitario)}</Td>
                    <Td align="right">{money(l.custoTotal)}</Td>
                    <Td align="right">{money(r2((l.custoTotal ?? 0) * r2pct(premissas.perdaMp)))}</Td>
                    <Td align="right" className="font-semibold">
                      {money(r2((l.custoTotal ?? 0) + r2((l.custoTotal ?? 0) * r2pct(premissas.perdaMp))))}
                      {l.problemas.length ? <span className="ml-1 text-destructive" title={l.problemas.map(descricaoProblema).join(" ")}>!</span> : null}
                    </Td>
                  </tr>
                ))}
                <tr className="bg-table-total font-bold">
                  <Td>Total de matéria-prima</Td><Td /><Td /><Td /><Td />
                  <Td align="right">{money(custoMP.materiais)}</Td>
                  <Td align="right">{money(custoMP.perda)}</Td>
                  <Td align="right">{money(totalAtual)}</Td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel
        className="mt-4 max-w-md"
        titulo="Volume aproximado de concreto"
        subtitulo="Por unidade do produto"
        fonte="Cimento e agregados (areia e brita) da estrutura acima, mais a água pelo fator de água/cimento, divididos pela densidade do concreto adensado; fator e densidade vêm da aba Premissas Precificação. Aço, anéis e espaçadores não entram."
      >
        {volume ? (
          <div data-testid="volume-concreto">
            <p className="text-2xl font-bold text-foreground tabular-nums">
              {volume.volumeM3.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m³
            </p>
            <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <dt>Cimento</dt><dd className="text-right tabular-nums">{kg(volume.cimentoKg)}</dd>
              <dt>Areia e brita</dt><dd className="text-right tabular-nums">{kg(volume.agregadosKg)}</dd>
              <dt>Água (fator {premissas.fatorAguaCimento.toLocaleString("pt-BR")} × cimento)</dt><dd className="text-right tabular-nums">{kg(volume.aguaKg)}</dd>
              <dt className="font-semibold text-foreground">Massa de concreto</dt><dd className="text-right font-semibold text-foreground tabular-nums">{kg(volume.massaKg)}</dd>
              <dt>Densidade do concreto adensado</dt><dd className="text-right tabular-nums">{premissas.densidadeConcreto.toLocaleString("pt-BR")} kg/m³</dd>
            </dl>
          </div>
        ) : (
          <EmptyNote>
            {semPremissa
              ? "Informe o fator de água/cimento e a densidade do concreto adensado em Premissas Precificação para calcular o volume."
              : "Este produto não tem cimento em kg na estrutura, então o volume não pode ser calculado."}
          </EmptyNote>
        )}
      </Panel>

    </>
  );
}
