import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { CopyCheck, LoaderCircle, RotateCcw, Save } from "lucide-react";
import { useEdicao } from "@/lib/acesso";
import { toast } from "sonner";
import { categoriaDoProduto } from "@/data";
import { capacidadeValida, comissaoDaFamilia, descontoDaFamilia, margemDaFamilia, percentualValido, TIPOS_VENDA, tipoVendaDaFamilia, tipoVendaValido, type Premissas, familiasAlteradas } from "@/lib/premissas";
import { cenarioSugerido, type Cenario } from "@/lib/pricing";
import { money, pct, qtd } from "@/lib/format";
import { custoM3Calculado, despesaUtilizadaRateio, percentualGastoMedioTotal } from "@/lib/custo-m3";
import { TETO_MAXIMO, tetoMaisFrequente, tetoValido } from "@/lib/descontos";
import { usePrototype } from "@/state/prototype";
import { Fonte } from "@/components/Fonte";
import { KPI, PageHeader, Panel, Td, Th } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/premissas")({
  head: () => ({
    meta: [
      { title: "Premissas Precificação — D'AGOSTINI" },
      { name: "description", content: "Premissas fabris e comerciais: perda de matéria-prima, margem, comissão, inadimplência e faturamento Tonial dos últimos 12 meses." },
      { property: "og:title", content: "Premissas Precificação — D'AGOSTINI" },
      { property: "og:description", content: "Premissas do preço e faturamento Tonial dos últimos 12 meses como referência comercial." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PremissasPrecificacao,
});

/** Rascunho em percentuais digitados (ex.: "25"), convertido em fração só ao salvar. */
type Rascunho = { perdaMp: string; naoQualidade: string; capacidadeM3: string; fatorAguaCimento: string; densidadeConcreto: string; custoPintura: string; inadimplencia: string; faturamentoTonial12Meses: string; familias: Record<string, { margem: string; comissao: string; tipoVenda: string; desconto: string }> };

const emTexto = (fracao: number) => String(Number((fracao * 100).toFixed(4)));
const emFracao = (texto: string) => (texto.trim() === "" ? Number.NaN : Number(texto.replace(",", ".")) / 100);

function CampoPct({ rotulo, valor, aoMudar, desabilitado, id, teto, centro }: { rotulo: string; valor: string; aoMudar: (v: string) => void; desabilitado: boolean; id?: string; teto?: boolean; centro?: boolean }) {
  const invalido = teto ? !tetoValido(emFracao(valor)) : !percentualValido(emFracao(valor));
  return (
    <span className="relative inline-block w-24">
      <input
        id={id}
        aria-label={rotulo}
        aria-invalid={invalido}
        type="number"
        min="0"
        max={teto ? TETO_MAXIMO * 100 : 99.99}
        step="0.01"
        inputMode="decimal"
        value={valor}
        disabled={desabilitado}
        onChange={(e) => aoMudar(e.target.value)}
        className={`h-9 w-full rounded-sm border bg-green-soft ${centro ? "px-7 text-center" : "px-2.5 pr-7 text-right"} text-sm font-bold text-accent-foreground tabular-nums outline-none focus:ring-2 focus:ring-ring ${invalido ? "border-destructive" : "border-input"}`}
      />
      <span className="pointer-events-none absolute top-2 right-2.5 text-xs font-bold text-accent-foreground">%</span>
    </span>
  );
}

function PremissasPrecificacao() {
  const podeEditar = useEdicao("/premissas");
  const { premissas, salvarPremissas, catalogo, margemProduto, sincronizando, autenticado, bases, replicarMargemFamilia, replicarDescontoFamilia, tetoDescontoProduto, planilhaDespesas } = usePrototype();

  const familias = useMemo(() => {
    const mapa = new Map<string, { produtos: number; comMargemPropria: number; tipos: Map<Cenario, number>; tetos: number[] }>();
    for (const p of catalogo) {
      const nome = categoriaDoProduto(p.full);
      const f = mapa.get(nome) ?? { produtos: 0, comMargemPropria: 0, tipos: new Map<Cenario, number>(), tetos: [] as number[] };
      f.tetos.push(tetoDescontoProduto(p.full));
      const tipo = cenarioSugerido(p.full);
      f.tipos.set(tipo, (f.tipos.get(tipo) ?? 0) + 1);
      f.produtos += 1;
      if (Math.abs(margemProduto(p.full) - margemDaFamilia(premissas, nome)) > 1e-9) f.comMargemPropria += 1;
      mapa.set(nome, f);
    }
    // Tipo em vigor sem premissa gravada: o registrado nos produtos, quando todos têm o mesmo.
    // Desconto em vigor sem premissa gravada: o teto mais frequente dos produtos (vindos de Bases/Fontes, quadro Margens e descontos).
    return [...mapa.entries()].map(([nome, f]) => {
      const descontoDosProdutos = tetoMaisFrequente(f.tetos);
      const desconto = descontoDaFamilia(premissas, nome) ?? descontoDosProdutos;
      return { nome, ...f, tipoDosProdutos: f.tipos.size === 1 ? [...f.tipos.keys()][0] : undefined, descontoDosProdutos, desconto, comDescontoProprio: f.tetos.filter((t) => Math.abs(t - desconto) > 1e-9).length };
    }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [catalogo, margemProduto, premissas, bases, tetoDescontoProduto]);

  const doSalvo = (): Rascunho => ({
    perdaMp: emTexto(premissas.perdaMp),
    naoQualidade: emTexto(premissas.naoQualidade),
    capacidadeM3: String(premissas.capacidadeM3),
    fatorAguaCimento: String(premissas.fatorAguaCimento),
    densidadeConcreto: String(premissas.densidadeConcreto),
    custoPintura: String(premissas.custoPintura),
    inadimplencia: emTexto(premissas.inadimplencia),
    faturamentoTonial12Meses: String(premissas.faturamentoTonial12Meses),
    familias: Object.fromEntries(familias.map((f) => [f.nome, { margem: emTexto(margemDaFamilia(premissas, f.nome)), comissao: emTexto(comissaoDaFamilia(premissas, f.nome)), tipoVenda: tipoVendaDaFamilia(premissas, f.nome) ?? f.tipoDosProdutos ?? "", desconto: emTexto(f.desconto) }])),
  });
  const [editado, setEditado] = useState<Rascunho | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [replicar, setReplicar] = useState<{ familia: string; campo: "margem" | "desconto" } | null>(null);
  const rascunho = editado ?? doSalvo();
  const mudar = (parte: Partial<Rascunho>) => setEditado({ ...rascunho, ...parte });
  const mudarFamilia = (nome: string, campo: "margem" | "comissao" | "tipoVenda" | "desconto", valor: string) =>
    mudar({ familias: { ...rascunho.familias, [nome]: { margem: rascunho.familias[nome]?.margem ?? "", comissao: rascunho.familias[nome]?.comissao ?? "", tipoVenda: rascunho.familias[nome]?.tipoVenda ?? "", desconto: rascunho.familias[nome]?.desconto ?? "", [campo]: valor } } });

  const novas: Premissas = {
    perdaMp: emFracao(rascunho.perdaMp),
    naoQualidade: emFracao(rascunho.naoQualidade),
    capacidadeM3: rascunho.capacidadeM3.trim() === "" ? Number.NaN : Number(rascunho.capacidadeM3.replace(",", ".")),
    fatorAguaCimento: rascunho.fatorAguaCimento.trim() === "" ? Number.NaN : Number(rascunho.fatorAguaCimento.replace(",", ".")),
    densidadeConcreto: rascunho.densidadeConcreto.trim() === "" ? Number.NaN : Number(rascunho.densidadeConcreto.replace(",", ".")),
    custoPintura: rascunho.custoPintura.trim() === "" ? Number.NaN : Number(rascunho.custoPintura.replace(",", ".")),
    inadimplencia: emFracao(rascunho.inadimplencia),
    faturamentoTonial12Meses: rascunho.faturamentoTonial12Meses.trim() === "" ? Number.NaN : Number(rascunho.faturamentoTonial12Meses.replace(",", ".")),
    familias: Object.fromEntries(Object.entries(rascunho.familias).map(([nome, f]) => {
      // Só grava o tipo de venda que alguém escolheu; o que apenas repete o cadastro dos produtos não vira premissa.
      const gravar = tipoVendaValido(f.tipoVenda) && (tipoVendaDaFamilia(premissas, nome) !== undefined || f.tipoVenda !== familias.find((x) => x.nome === nome)?.tipoDosProdutos);
      // O desconto que apenas repete o teto mais frequente dos produtos também não vira premissa.
      const desconto = emFracao(f.desconto);
      const gravarDesconto = descontoDaFamilia(premissas, nome) !== undefined || Math.abs(desconto - (familias.find((x) => x.nome === nome)?.descontoDosProdutos ?? Number.NaN)) > 1e-9 || Number.isNaN(desconto);
      return [nome, { margem: emFracao(f.margem), comissao: emFracao(f.comissao), ...(gravar ? { tipoVenda: f.tipoVenda as Cenario } : {}), ...(gravarDesconto ? { desconto } : {}) }];
    })),
  };
  const valido = percentualValido(novas.perdaMp) && percentualValido(novas.naoQualidade) && percentualValido(novas.inadimplencia) && capacidadeValida(novas.capacidadeM3) && capacidadeValida(novas.fatorAguaCimento) && capacidadeValida(novas.densidadeConcreto) && capacidadeValida(novas.custoPintura) && capacidadeValida(novas.faturamentoTonial12Meses)
    && Object.values(novas.familias).every((f) => percentualValido(f.margem) && percentualValido(f.comissao) && (f.desconto === undefined || tetoValido(f.desconto)));
  const alterado = editado !== null && JSON.stringify(editado) !== JSON.stringify(doSalvo());
  const bloqueado = sincronizando || salvando || !podeEditar;
  const despesaRateio = despesaUtilizadaRateio(planilhaDespesas);
  const gastoMedioTotal = percentualGastoMedioTotal(planilhaDespesas);
  const custoM3 = custoM3Calculado(despesaRateio, novas.capacidadeM3);

  async function salvar() {
    setSalvando(true);
    try {
      // Mantém as famílias gravadas que hoje não têm produto no catálogo.
      const gravar = { ...novas, familias: { ...premissas.familias, ...novas.familias } };
      const alteradas = familiasAlteradas(premissas, gravar);
      const total = await salvarPremissas(gravar);
      setEditado(null);
      // Só as famílias alteradas neste salvamento levam margem e desconto aos produtos.
      let produtos = 0;
      for (const f of alteradas.margem) produtos += await replicarMargemFamilia(f.familia, f.valor);
      for (const f of alteradas.desconto) produtos += await replicarDescontoFamilia(f.familia, f.valor);
      const propagadas = new Set([...alteradas.margem, ...alteradas.desconto].map((f) => f.familia)).size;
      const propagacao = propagadas ? ` Margem e desconto propagados para ${produtos} ${produtos === 1 ? "produto" : "produtos"} de ${propagadas} ${propagadas === 1 ? "família alterada" : "famílias alteradas"}.` : "";
      toast.success(total ? `Premissas salvas — ${total} ${total === 1 ? "alteração registrada" : "alterações registradas"} em Logs e Controle.${propagacao}` : "Nenhuma alteração para salvar.");
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível salvar as premissas.");
    } finally {
      setSalvando(false);
    }
  }

  const familiaReplicar = familias.find((f) => f.nome === replicar?.familia);
  const replicandoDesconto = replicar?.campo === "desconto";
  async function confirmarReplicar() {
    if (!replicar) return;
    const { familia, campo } = replicar;
    setReplicar(null);
    setSalvando(true);
    try {
      if (campo === "desconto") {
        const total = await replicarDescontoFamilia(familia);
        toast.success(total ? `Desconto da família ${familia} replicado para ${total} ${total === 1 ? "produto" : "produtos"}, com registro em Logs e Controle.` : `Todos os produtos da família ${familia} já estavam com o desconto da família.`);
      } else {
        const total = await replicarMargemFamilia(familia);
        toast.success(total ? `Margem da família ${familia} replicada para ${total} ${total === 1 ? "produto" : "produtos"}, com registro em Logs e Controle.` : `Todos os produtos da família ${familia} já estavam com a margem da família.`);
      }
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : campo === "desconto" ? "Não foi possível replicar o desconto." : "Não foi possível replicar a margem.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      <AlertDialog open={familiaReplicar !== undefined} onOpenChange={(aberto) => { if (!aberto) setReplicar(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{replicandoDesconto ? "Replicar o desconto da família?" : "Replicar a margem da família?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {familiaReplicar && replicandoDesconto ? (
                <>
                  Deseja replicar o desconto de <strong>{pct(familiaReplicar.desconto, 2)}</strong> da família <strong>{familiaReplicar.nome}</strong> para todos os {qtd(familiaReplicar.produtos)} produtos da família?{" "}
                  {familiaReplicar.comDescontoProprio
                    ? `${qtd(familiaReplicar.comDescontoProprio)} ${familiaReplicar.comDescontoProprio === 1 ? "produto tem teto de desconto diferente e será alterado" : "produtos têm teto de desconto diferente e serão alterados"}; o teto individual atual deles será substituído.`
                    : "Hoje todos já estão com esse teto de desconto, então nada será alterado."}
                </>
              ) : familiaReplicar ? (
                <>
                  Deseja replicar a margem de <strong>{pct(margemDaFamilia(premissas, familiaReplicar.nome), 2)}</strong> da família <strong>{familiaReplicar.nome}</strong> para todos os {qtd(familiaReplicar.produtos)} produtos da família?{" "}
                  {familiaReplicar.comMargemPropria
                    ? `${qtd(familiaReplicar.comMargemPropria)} ${familiaReplicar.comMargemPropria === 1 ? "produto tem margem diferente e será alterado" : "produtos têm margem diferente e serão alterados"}; a margem individual atual deles será substituída.`
                    : "Hoje todos já estão com essa margem, então nada será alterado."}
                </>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmarReplicar()}>{replicandoDesconto ? "Replicar desconto" : "Replicar margem"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <PageHeader
        titulo="Premissas Precificação"
        fonte="Premissas definidas aqui por Administrador e Gerente; as premissas de preço valem para todos os produtos, e o faturamento Tonial é apenas informativo. Cada alteração fica em Logs e Controle."
        descricao="Premissas fabris e comerciais do preço de todos os produtos, mais o faturamento Tonial dos últimos 12 meses como referência. A margem também pode ser ajustada produto a produto na aba Precificação."
        acoes={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setEditado(null)} disabled={!alterado || bloqueado}>
              <RotateCcw className="size-4" /> Descartar
            </Button>
            <Button type="button" size="sm" onClick={salvar} disabled={!alterado || !valido || bloqueado || !autenticado}>
              {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />} Salvar premissas
            </Button>
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KPI rotulo="Perda de matéria-prima" valor={pct(premissas.perdaMp, 2)} detalhe="Acréscimo no custo de materiais" fonte="Premissa fabril gravada nesta aba." />
        <KPI rotulo="Custo da não qualidade" valor={pct(premissas.naoQualidade, 2)} detalhe="Acréscimo no custo de fabricação" fonte="Premissa fabril gravada nesta aba." />
        <KPI rotulo="Inadimplência" valor={pct(premissas.inadimplencia, 2)} detalhe="Única para todos os produtos" fonte="Premissa comercial gravada nesta aba." />
        <KPI rotulo="Famílias" valor={qtd(familias.length)} detalhe={`${qtd(catalogo.length)} produtos no catálogo`} fonte="Famílias dos produtos cadastrados na aba Produtos." />
      </div>

      <fieldset disabled={bloqueado} className="min-w-0 space-y-4">
        <Panel titulo="Premissas fabris" subtitulo="Valem para todos os produtos" fonte="Percentuais informados nesta aba: a perda multiplica o custo de matéria-prima e insumos da estrutura; a não qualidade multiplica o custo de fabricação (materiais + produção); a capacidade fabril, o fator de água/cimento e a densidade do concreto são só referência.">
          <label htmlFor="perda-mp" className="flex flex-wrap items-center justify-between gap-3">
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-foreground">Perda de matéria-prima e insumos</span>
              <span className="block text-xs text-muted-foreground">Acresce o custo de materiais de cada produto: custo × (1 + perda). Com 0% nada muda.</span>
            </span>
            <CampoPct id="perda-mp" rotulo="Perda de matéria-prima e insumos (%)" valor={rascunho.perdaMp} aoMudar={(v) => mudar({ perdaMp: v })} desabilitado={bloqueado} />
          </label>
          <label htmlFor="nao-qualidade" className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-foreground">Custo da não qualidade</span>
              <span className="block text-xs text-muted-foreground">Acresce o custo de fabricação de cada produto (materiais com perda + produção): custo × (1 + percentual). Com 0% nada muda.</span>
            </span>
            <CampoPct id="nao-qualidade" rotulo="Custo da não qualidade (%)" valor={rascunho.naoQualidade} aoMudar={(v) => mudar({ naoQualidade: v })} desabilitado={bloqueado} />
          </label>
          <CampoReferencia id="custo-pintura" titulo="Custo de produção da pintura" descricao="Valor por peça pintada, somado ao custo no preço dos produtos pintados e usado na coluna Pintura do roteiro de produção (Custeio ABC). Com 0, não entra no preço e o roteiro calcula 0,16 h × custo por hora do setor Pintura." rotulo="Custo de produção da pintura (R$ por peça)" unidade="R$/peça" passo="0.01" valor={rascunho.custoPintura} valido={capacidadeValida(novas.custoPintura)} aoMudar={(v) => mudar({ custoPintura: v })} desabilitado={bloqueado} />
          <CampoReferencia id="capacidade-m3" titulo="Capacidade fabril em m³" descricao="Volume que a fábrica consegue produzir por mês." rotulo="Capacidade fabril (m³ por mês)" unidade="m³/mês" passo="1" valor={rascunho.capacidadeM3} valido={capacidadeValida(novas.capacidadeM3)} aoMudar={(v) => mudar({ capacidadeM3: v })} desabilitado={bloqueado} />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">Gasto Total médio 4 Sigma<Fonte texto="Percentual da linha Gasto utilizado rateio na Planilha de origem da aba Despesas, propagada em Bases/Fontes. Também aceita os nomes anteriores Gasto médio total e Despesa utilizada rateio. Não é a taxa do demonstrativo." /></span>
            <output aria-label="Gasto Total médio 4 Sigma" className="text-right text-sm font-bold tabular-nums text-foreground">{gastoMedioTotal !== null ? pct(gastoMedioTotal, 2) : "Percentual não encontrado na planilha"}</output>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <span className="min-w-0">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">Custo do m³ calculado <Fonte texto="Gasto utilizado rateio da Planilha de origem na aba Despesas, propagada em Bases/Fontes, dividido pela capacidade fabril mensal informada nesta aba. Também aceita o nome anterior Despesa utilizada rateio. Não altera o preço dos produtos." /></span>
              <span className="block text-xs text-muted-foreground">{despesaRateio === null ? "Gasto utilizado rateio não encontrado na planilha propagada." : `${money(despesaRateio)} ÷ ${capacidadeValida(novas.capacidadeM3) ? qtd(novas.capacidadeM3) : "—"} m³/mês`}</span>
            </span>
            <output aria-label="Custo do m³ calculado" className="text-right text-sm font-bold tabular-nums text-foreground">{custoM3 !== null ? `${money(custoM3)}/m³` : despesaRateio === null ? "Sem gasto de rateio" : "Informe a capacidade"}</output>
          </div>
          <CampoReferencia id="fator-agua-cimento" titulo="Fator de água/cimento" descricao="Quilos de água para cada quilo de cimento no concreto (por exemplo, 0,45). Fica registrado como referência e não altera o preço." rotulo="Fator de água/cimento" unidade="a/c" passo="0.01" valor={rascunho.fatorAguaCimento} valido={capacidadeValida(novas.fatorAguaCimento)} aoMudar={(v) => mudar({ fatorAguaCimento: v })} desabilitado={bloqueado} />
          <CampoReferencia id="densidade-concreto" titulo="Densidade do concreto adensado" descricao="Peso de um metro cúbico de concreto depois de adensado (por exemplo, 2400). Fica registrada como referência e não altera o preço." rotulo="Densidade do concreto adensado (kg/m³)" unidade="kg/m³" passo="1" valor={rascunho.densidadeConcreto} valido={capacidadeValida(novas.densidadeConcreto)} aoMudar={(v) => mudar({ densidadeConcreto: v })} desabilitado={bloqueado} />
        </Panel>

        <Panel titulo="Premissas comerciais" subtitulo="Faturamento Tonial e inadimplência únicos; margem, desconto, comissão e tipo de venda por família" fonte="Valores informados nesta aba; o faturamento Tonial dos últimos 12 meses é apenas uma referência e não entra no preço. A família de cada produto é a mesma da aba Produtos." bodyClassName="p-0">
          <label htmlFor="inadimplencia" className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-foreground">Inadimplência</span>
              <span className="block text-xs text-muted-foreground">Um único percentual para todos os produtos.</span>
            </span>
            <CampoPct id="inadimplencia" rotulo="Inadimplência (%)" valor={rascunho.inadimplencia} aoMudar={(v) => mudar({ inadimplencia: v })} desabilitado={bloqueado} />
          </label>
          <CampoReferencia
            id="faturamento-tonial-12-meses"
            titulo="Faturamento Tonial — últimos 12 meses"
            descricao="Total faturado pela Tonial nos últimos 12 meses. Valor apenas informativo: não altera o preço dos produtos."
            rotulo="Faturamento Tonial últimos 12 meses (R$)"
            unidade="R$"
            passo="0.01"
            valor={rascunho.faturamentoTonial12Meses}
            valido={capacidadeValida(novas.faturamentoTonial12Meses)}
            aoMudar={(v) => mudar({ faturamentoTonial12Meses: v })}
            desabilitado={bloqueado}
            className="border-b border-border p-4"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <Th fonte="Família do produto, a mesma da aba Produtos.">Família</Th>
                  <Th align="center" fonte="Produtos cadastrados nesta família.">Produtos</Th>
                  <Th align="center" fonte="Margem usada pelos produtos da família que não têm margem própria. O botão ao lado replica essa margem para todos os produtos da família, substituindo as margens individuais.">Margem da família</Th>
                  <Th align="center" fonte="Produtos cuja margem individual, gravada na aba Precificação, é diferente da margem da família.">Com margem própria</Th>
                  <Th align="center" fonte="Teto de desconto da família. Sem valor salvo aqui, mostra o teto que mais aparece entre os produtos da família, vindos de Bases/Fontes (quadro Margens e descontos). O botão ao lado replica esse desconto para todos os produtos da família, substituindo os tetos individuais.">Desconto da família</Th>
                  <Th align="center" fonte="Produtos cujo teto de desconto individual é diferente do desconto da família.">Com desconto próprio</Th>
                  <Th align="center" fonte="Comissão aplicada a todos os produtos da família.">Comissão</Th>
                  <Th fonte="Tipo de venda da família: define a alíquota de imposto (aba Impostos) de todos os produtos dela. Sem escolha, vale o tipo registrado em cada produto.">Tipo de venda</Th>
                </tr>
              </thead>
              <tbody>
                {familias.map((f) => (
                  <tr key={f.nome} className="odd:bg-secondary/30" data-testid={`familia-${f.nome}`}>
                    <Td className="font-semibold">{f.nome}</Td>
                    <Td align="center">{qtd(f.produtos)}</Td>
                    <Td align="center">
                      <span className="inline-flex items-center justify-center gap-1.5">
                        <CampoPct centro rotulo={`Margem da família ${f.nome} (%)`} valor={rascunho.familias[f.nome]?.margem ?? ""} aoMudar={(v) => mudarFamilia(f.nome, "margem", v)} desabilitado={bloqueado} />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="size-9 shrink-0"
                          aria-label={`Replicar a margem da família ${f.nome} para todos os produtos`}
                          title={alterado ? "Salve ou descarte as alterações antes de replicar a margem" : "Replicar a margem da família para todos os produtos dela"}
                          disabled={bloqueado || alterado || !autenticado}
                          onClick={() => setReplicar({ familia: f.nome, campo: "margem" })}
                        >
                          <CopyCheck className="size-4" />
                        </Button>
                      </span>
                    </Td>
                    <Td align="center" className="text-muted-foreground">{f.comMargemPropria ? qtd(f.comMargemPropria) : "—"}</Td>
                    <Td align="center">
                      <span className="inline-flex items-center justify-center gap-1.5">
                        <CampoPct centro teto rotulo={`Desconto da família ${f.nome} (%)`} valor={rascunho.familias[f.nome]?.desconto ?? ""} aoMudar={(v) => mudarFamilia(f.nome, "desconto", v)} desabilitado={bloqueado} />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="size-9 shrink-0"
                          aria-label={`Replicar o desconto da família ${f.nome} para todos os produtos`}
                          title={alterado ? "Salve ou descarte as alterações antes de replicar o desconto" : "Replicar o desconto da família para todos os produtos dela"}
                          disabled={bloqueado || alterado || !autenticado}
                          onClick={() => setReplicar({ familia: f.nome, campo: "desconto" })}
                        >
                          <CopyCheck className="size-4" />
                        </Button>
                      </span>
                    </Td>
                    <Td align="center" className="text-muted-foreground">{f.comDescontoProprio ? qtd(f.comDescontoProprio) : "—"}</Td>
                    <Td align="center">
                      <CampoPct centro rotulo={`Comissão da família ${f.nome} (%)`} valor={rascunho.familias[f.nome]?.comissao ?? ""} aoMudar={(v) => mudarFamilia(f.nome, "comissao", v)} desabilitado={bloqueado} />
                    </Td>
                    <Td>
                      <select
                        aria-label={`Tipo de venda da família ${f.nome}`}
                        value={rascunho.familias[f.nome]?.tipoVenda ?? ""}
                        disabled={bloqueado}
                        onChange={(e) => mudarFamilia(f.nome, "tipoVenda", e.target.value)}
                        className="h-9 w-full min-w-48 rounded-sm border border-input bg-green-soft px-2 text-sm font-bold text-accent-foreground outline-none focus:ring-2 focus:ring-ring"
                      >
                        {!f.tipoDosProdutos ? <option value="">Conforme o produto (misto)</option> : null}
                        {TIPOS_VENDA.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                      </select>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="flex items-center gap-1.5 border-t border-border px-4 py-3 text-xs text-muted-foreground">
            A margem da família vale para os produtos sem margem própria; a margem individual continua sendo editada na aba Precificação. O desconto da família só chega aos produtos quando é replicado; cada produto segue com o próprio teto de desconto. O tipo de venda da família vale para todos os produtos dela.
            <Fonte texto="Regra de precedência: margem individual do produto, depois margem da família." />
          </p>
        </Panel>
      </fieldset>
    </>
  );
}

function CampoReferencia({ id, titulo, descricao, rotulo, unidade, passo, valor, valido, aoMudar, desabilitado, className }: { id: string; titulo: string; descricao: string; rotulo: string; unidade: string; passo: string; valor: string; valido: boolean; aoMudar: (v: string) => void; desabilitado: boolean; className?: string }) {
  return (
    <label htmlFor={id} className={`flex flex-wrap items-center justify-between gap-3 ${className ?? "mt-4 border-t border-border pt-4"}`}>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-foreground">{titulo}</span>
        <span className="block text-xs text-muted-foreground">{descricao}</span>
      </span>
      <span className="relative ml-auto inline-block w-44 shrink-0">
        <input
          id={id}
          aria-label={rotulo}
          aria-invalid={!valido}
          type="number"
          min="0"
          step={passo}
          inputMode="decimal"
          value={valor}
          disabled={desabilitado}
          onChange={(e) => aoMudar(e.target.value)}
          className={`h-9 w-full rounded-sm border bg-green-soft px-2.5 ${unidade.length > 4 ? "pr-16" : "pr-12"} text-right text-sm font-bold text-accent-foreground tabular-nums outline-none focus:ring-2 focus:ring-ring ${valido ? "border-input" : "border-destructive"}`}
        />
        <span className="pointer-events-none absolute top-2 right-2.5 text-xs font-bold text-accent-foreground">{unidade}</span>
      </span>
    </label>
  );
}
