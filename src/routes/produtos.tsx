import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { categoriaDoProduto } from "@/data";
import { money, qtd } from "@/lib/format";
import { usePrototype } from "@/state/prototype";
import { precoRapido, premissaComercial, custoMPComPerda } from "@/lib/pricing";
import { nomeTipoVenda } from "@/lib/premissas";
import { volumeConcreto } from "@/lib/volume-concreto";
import { custoM3Calculado, despesaUtilizadaRateio, gastoTotalProduto } from "@/lib/custo-m3";
import { PageHeader, Panel, Td, Th } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { buscarSimilares } from "@/lib/busca-similar";

export const Route = createFileRoute("/produtos")({
  head: () => ({
    meta: [
      { title: "Produtos — Sistema de Precificação" },
      {
        name: "description",
        content:
          "Catálogo com os 246 produtos reais da ferramenta de precificação, com custo de matéria-prima, custo de produção e preço calculado.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:title", content: "Produtos — Sistema de Precificação" },
      {
        property: "og:description",
        content: "Catálogo de produtos reais com custo e preço calculados pelo sistema.",
      },
    ],
  }),
  component: Produtos,
});

const PAGINA = 50;
const TIPO_CURTO: Record<string, string> = { "Venda Normal": "Venda normal", "Venda com Base Reduzida": "Base reduzida", "Venda com Material Via Tonial": "Simples Nacional" };

function Produtos() {
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState("TODAS");
  const [pagina, setPagina] = useState(0);
  const [mostrarTipo, setMostrarTipo] = useState(false);
  const [mostrarFamilia, setMostrarFamilia] = useState(false);

  const { margemProduto, premissas, premissasProduto, cenarioProduto, itensBomExplodidos: itensBom, baseIndustrial, despesasPercentual, catalogo: produtos, planilhaDespesas, precosPericles } = usePrototype();
  const custoM3 = custoM3Calculado(despesaUtilizadaRateio(planilhaDespesas), premissas.capacidadeM3);
  const linhas = useMemo(
    () =>
      produtos.map((p) => {
        const itens = itensBom(p.full);
        const volume = volumeConcreto(itens, premissas.fatorAguaCimento, premissas.densidadeConcreto)?.volumeM3 ?? null;
        const comerciais = premissasProduto(p.full);
        const margem = margemProduto(p.full);
        const preco = precoRapido(p.full, "Venda Normal", { itensMP: itens, base: baseIndustrial, despesas: despesasPercentual, margem, ...comerciais });
        return {
          ...p,
          categoria: categoriaDoProduto(p.full),
          volume,
          gastoTotal: gastoTotalProduto(custoM3, volume, premissas.naoQualidade),
          componentes: itens.length,
          custoMP: itens.length ? custoMPComPerda(itens, premissas.perdaMp).total : null,
          cenario: cenarioProduto(p.full),
          premComercial: premissaComercial(preco, margem, comerciais.inadimplencia, comerciais.comissao),
          preco,
          precoPericles: precosPericles[p.codigo] ?? null,
        };
      }),
    [produtos, margemProduto, premissas.perdaMp, premissas.naoQualidade, premissas.fatorAguaCimento, premissas.densidadeConcreto, premissasProduto, cenarioProduto, itensBom, baseIndustrial, despesasPercentual, custoM3, precosPericles],
  );

  const categorias = useMemo(
    () => ["TODAS", ...Array.from(new Set(linhas.map((l) => l.categoria))).sort()],
    [linhas],
  );

  const resultadoBusca = useMemo(() => {
    const daCategoria = linhas.filter((l) => categoria === "TODAS" || l.categoria === categoria);
    return buscarSimilares(daCategoria, busca, (l) => l.full);
  }, [linhas, categoria, busca]);
  const filtradas = resultadoBusca.itens;
  const total = filtradas.length;
  const page = filtradas.slice(pagina * PAGINA, pagina * PAGINA + PAGINA);
  const paginas = Math.max(1, Math.ceil(total / PAGINA));

  return (
    <>
      <PageHeader
        titulo="Produtos" fonte="Planilha de precificação (aba Lista de Produtos), mais os produtos cadastrados depois no sistema ou pela propagação de Bases/Fontes."
        aba="Lista de Produtos"
        descricao="Catálogo único de produtos. No sistema, cada produto passa a ter estrutura, roteiro de produção e histórico próprios — hoje isso está espalhado por várias abas."
      />

      <Panel
        titulo={resultadoBusca.aproximada ? `${qtd(total)} mais próximos` : `${qtd(total)} produtos`}
        fonte="Custos e preços não ficam gravados: são recalculados a cada consulta com os dados atuais das outras abas."
        subtitulo="Custo e preço calculados no momento da consulta"
        acoes={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              aria-expanded={mostrarTipo}
              aria-label="Tipo de venda"
              title={mostrarTipo ? "Recolher Tipo de venda" : "Expandir Tipo de venda"}
              onClick={() => setMostrarTipo((atual) => !atual)}
            >
              {mostrarTipo ? <ChevronDown /> : <ChevronRight />}
              Tipo de venda
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-expanded={mostrarFamilia}
              aria-label="Família"
              title={mostrarFamilia ? "Recolher Família" : "Expandir Família"}
              onClick={() => setMostrarFamilia((atual) => !atual)}
            >
              {mostrarFamilia ? <ChevronDown /> : <ChevronRight />}
              Família
            </Button>
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2 size-4 text-muted-foreground" />
              <input
                value={busca}
                onChange={(e) => {
                  setBusca(e.target.value);
                  setPagina(0);
                }}
                placeholder="Buscar código ou descrição"
                className="h-9 w-56 rounded-sm border border-input bg-background pr-2 pl-8 text-sm outline-none focus:border-ring"
              />
            </div>
            <select
              value={categoria}
              onChange={(e) => {
                setCategoria(e.target.value);
                setPagina(0);
              }}
              className="h-9 rounded-sm border border-input bg-background px-2 text-sm outline-none focus:border-ring"
            >
              {categorias.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        }
        bodyClassName="p-0"
      >
        <div className="max-h-[62vh] overflow-auto">
          <table className={`w-full table-fixed ${mostrarTipo && mostrarFamilia ? "min-w-[80rem]" : mostrarTipo || mostrarFamilia ? "min-w-[72rem]" : "min-w-[62rem]"}`}>
            <colgroup>
              <col className="w-[5.25rem]" />
              <col />
              <col className="w-[5.5rem]" />
              <col className="w-[5.75rem]" />
              <col className="w-[7rem]" />
              <col className="w-[7.5rem]" />
              <col className="w-[9rem]" />
              <col className="w-[7rem]" />
              <col className="w-[7.5rem]" />
              {mostrarTipo && <col className="w-[9.5rem]" />}
              {mostrarFamilia && <col className="w-[6.5rem]" />}
            </colgroup>
            <thead>
              <tr>
                <Th fonte="Cadastro de produtos (planilha, aba Lista de Produtos).">Código</Th>
                <Th fonte="Cadastro de produtos (planilha, aba Lista de Produtos).">Descrição</Th>
                <Th align="right" fonte="Volume aproximado por peça, igual ao de Estruturas/BOM: cimento, areia e brita da estrutura explodida mais água pelo fator água/cimento, divididos pela densidade do concreto adensado de Premissas Precificação.">Volume (m³)</Th>
                <Th align="right" fonte="Quantidade de linhas da estrutura do produto na aba Estruturas / BOM.">Comp.</Th>
                <Th align="right" fonte="Soma da estrutura do produto: quantidade de cada componente × CMC Omie da aba Matéria-prima e Insumos + perda de cada componente (índice de Premissas Precificação). É o mesmo valor usado no preço.">Custo MP</Th>
                <Th align="right" fonte="Custo do m³ calculado em Premissas Precificação (gasto utilizado rateio ÷ capacidade fabril mensal) × volume aproximado desta peça, mais o custo da não qualidade (premissa fabril) aplicado sobre esse valor. Usa os valores completos antes de arredondar; não altera o preço.">Gasto total</Th>
                <Th align="right" fonte="Preço × (margem do produto + inadimplência + comissão da família): a parte do preço, em reais, que cobre as premissas comerciais de Premissas Precificação.">Prem. Comercial</Th>
                <Th align="right" fonte="(Custo MP + gasto total + pintura nos produtos pintados) ÷ (1 − margem do produto − impostos − comissão − inadimplência), a mesma regra da Precificação; comissão, inadimplência, pintura e perda vêm da aba Premissas Precificação.">Preço</Th>
                <Th align="right" fonte='Coluna "ValorFinal" da planilha do quadro Margens e descontos, copiada pelo botão Propagar em Bases/Fontes. Não entra no cálculo do preço do sistema.'>P. Pericles</Th>
                {mostrarTipo && <Th fonte='Coluna "TipoDeVenda" da planilha do quadro Margens e descontos, em Bases/Fontes; produto sem tipo na planilha recebe o tipo mais frequente da família. Um tipo definido para a família em Premissas Precificação prevalece.'>Tipo de venda</Th>}
                {mostrarFamilia && <Th fonte="Identificada pela descrição do produto.">Família</Th>}
              </tr>
            </thead>
            <tbody>
              {page.map((l) => (
                <tr key={l.full} className="odd:bg-secondary/30">
                  <Td className="font-semibold">{l.codigo}</Td>
                  <Td className="whitespace-normal break-words">{l.descricao}</Td>
                  <Td align="right" className="tabular-nums">{l.volume === null ? "—" : l.volume.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Td>
                  <Td align="right">{l.componentes ? qtd(l.componentes) : "—"}</Td>
                  <Td align="right">{l.custoMP === null ? "—" : money(l.custoMP)}</Td>
                  <Td align="right" className="tabular-nums">{l.gastoTotal === null ? "—" : money(l.gastoTotal)}</Td>
                  <Td align="right" className="tabular-nums">{l.premComercial === null ? "—" : money(l.premComercial)}</Td>
                  <Td align="right" className="font-semibold">
                    {l.preco === null ? "—" : money(l.preco)}
                  </Td>
                  <Td align="right" className="tabular-nums">{l.precoPericles === null ? "—" : money(l.precoPericles)}</Td>
                  {mostrarTipo && <Td className="whitespace-normal break-words text-xs"><span title={nomeTipoVenda(l.cenario)}>{TIPO_CURTO[l.cenario] ?? nomeTipoVenda(l.cenario)}</span></Td>}
                  {mostrarFamilia && <Td className="whitespace-normal break-words text-xs">{l.categoria}</Td>}
                </tr>
              ))}
              {page.length === 0 ? (
                <tr>
                  <Td colSpan={9 + Number(mostrarTipo) + Number(mostrarFamilia)} className="text-muted-foreground">Nenhum produto encontrado.</Td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-2 text-xs text-muted-foreground">
          <span>
            Página {pagina + 1} de {paginas}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pagina === 0}
              onClick={() => setPagina((p) => p - 1)}
              className="rounded-sm border border-input px-2.5 py-1 font-semibold disabled:opacity-40"
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={pagina + 1 >= paginas}
              onClick={() => setPagina((p) => p + 1)}
              className="rounded-sm border border-input px-2.5 py-1 font-semibold disabled:opacity-40"
            >
              Próxima
            </button>
          </div>
        </div>
      </Panel>
    </>
  );
}
