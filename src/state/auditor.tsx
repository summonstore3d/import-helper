import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { categoriaDoProduto } from "@/data";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { podeEditar, useAcesso } from "@/lib/acesso";
import { aneisDaEstrutura } from "@/lib/anel-junta";
import {
  acrescentarExecucao,
  auditar,
  CONFIG_PADRAO,
  familiaDoMaterial,
  gerarReferencia,
  lerConfig,
  lerReferencia,
  lerUltima,
  type Config,
  type Entrada,
  type Execucao,
  type Familia,
  type ProdutoAuditado,
  type Referencia,
  type Relatorio,
} from "@/lib/auditor";
import { isNum } from "@/lib/format";
import { alternarPendencia as alternar, DOMINIO_PENDENCIAS, lerPendencias, type Pendencia } from "@/lib/pendencias";
import { producaoCorrigida } from "@/lib/correcoes";
import { codigoMargem } from "@/lib/margens";
import { calcularPreco, parametrosPadrao } from "@/lib/pricing";
import { tipoVendaDaFamilia } from "@/lib/premissas";
import { PRODUTOS_FORA_PRECIFICACAO } from "@/lib/produtos-fora";
import { usePrototype } from "@/state/prototype";

type Ctx = {
  /** `null` enquanto os dados carregam ou para quem não audita (vendedor). */
  relatorio: Relatorio | null;
  config: Config;
  referencia: Referencia | null;
  historico: Execucao[];
  podeEditar: boolean;
  erro: string | null;
  salvarConfig: (config: Config) => Promise<void>;
  aprovarReferencia: () => Promise<void>;
  /** Ciclo manual: relê os dados da plataforma, roda todos os critérios e registra a execução. */
  auditarAgora: () => Promise<Execucao | null>;
  auditando: boolean;
  /** Pontos a conferir anotados na aba Pendências; não entram no relatório. */
  pendencias: Pendencia[];
  /** Cada ação devolve a mensagem de erro, ou null quando gravou. */
  adicionarPendencia: (titulo: string, detalhe: string) => Promise<string | null>;
  alternarPendencia: (id: string) => Promise<string | null>;
  excluirPendencia: (id: string) => Promise<string | null>;
};

const AuditorContext = createContext<Ctx | null>(null);
const DOMINIO = { config: "auditor:config", referencia: "auditor:reference", ultima: "auditor:last" } as const;
const num = (v: unknown) => (isNum(v) ? v : null);

async function gravar(domain: string, payload: unknown) {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return "Entre na sua conta para salvar.";
  const { error } = await supabase.from("system_state").upsert({ domain, payload: payload as NonNullable<Json>, updated_by: data.user.id });
  return error ? "Não foi possível salvar. Só Administrador e Gerente alteram o Auditor." : null;
}

export function AuditorProvider({ children }: { children: ReactNode }) {
  const proto = usePrototype();
  const acesso = useAcesso();
  const audita = acesso.nivel === "admin" || acesso.nivel === "gerente";
  const edita = audita && podeEditar(acesso.nivel, acesso.editar, "/auditor");
  const [config, setConfig] = useState<Config>(CONFIG_PADRAO);
  const [referencia, setReferencia] = useState<Referencia | null>(null);
  const [historico, setHistorico] = useState<Execucao[]>([]);
  const [pendencias, setPendencias] = useState<Pendencia[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const assinaturaGravada = useRef<string | null>(null);

  const carregarEstado = useCallback(async () => {
    const { data, error } = await supabase.from("system_state").select("domain,payload").like("domain", "auditor:%");
    if (error) return false;
    const estado = new Map((data ?? []).map((r) => [r.domain, r.payload]));
    setConfig(lerConfig(estado.get(DOMINIO.config)));
    setReferencia(lerReferencia(estado.get(DOMINIO.referencia)));
    const ultima = lerUltima(estado.get(DOMINIO.ultima));
    assinaturaGravada.current = ultima?.assinatura ?? null;
    setHistorico(ultima?.historico ?? []);
    setPendencias(lerPendencias(estado.get(DOMINIO_PENDENCIAS)));
    setCarregado(true);
    return true;
  }, []);

  useEffect(() => {
    if (audita) void carregarEstado();
  }, [audita, carregarEstado]);

  const { itensBom, itensBomExplodidos, baseIndustrial, setoresCalculados, listaInsumos, demonstrativo, comparativoDespesas, despesasPercentual, margemProduto, premissasProduto, cenarioProduto, premissas, tetoDescontoProduto, sincronizando, recarregar, bases, catalogo: produtos } = proto;

  const entrada = useMemo<Entrada | null>(() => {
    if (!audita || sincronizando) return null;
    const padrao = parametrosPadrao();
    const roteiros = new Map(baseIndustrial.roteiro.map((r) => [r.produto, r]));
    const tipos: Record<string, string> = bases.tiposVenda;
    const lista = produtos.map<ProdutoAuditado>((p) => {
      const diretos = itensBom(p.full);
      const itens = itensBomExplodidos(p.full);
      const materiais: Partial<Record<Familia, number>> = {};
      for (const i of itens) {
        const f = familiaDoMaterial(i.item);
        const q = isNum(i.quantidade) ? i.quantidade : 0;
        materiais[f] = (materiais[f] ?? 0) + q;
      }
      const margem = margemProduto(p.full);
      const r = calcularPreco({ produto: p.full, cenario: cenarioProduto(p.full), itensMP: itens, margem, ...premissasProduto(p.full), despesas: despesasPercentual ?? padrao.despesas, frota: false, km: padrao.km, pecasPorEntrega: padrao.pecasPorEntrega, base: baseIndustrial });
      const rot = roteiros.get(p.full);
      const codigo = codigoMargem(p.full);
      const producao = producaoCorrigida(p.full, baseIndustrial);
      return {
        codigo,
        nome: p.full,
        naLista: !PRODUTOS_FORA_PRECIFICACAO.has(codigo),
        itens: itens.map((i) => ({ item: i.item, quantidade: i.quantidade, unidade: i.unidade, semCusto: i.problemas.includes("sem-cadastro") || i.problemas.includes("custo-zero"), sobrescrito: i.problemas.includes("sobrescrito") })),
        itensDiretos: diretos.map((i) => ({ item: i.item, quantidade: i.quantidade, unidade: i.unidade, semCusto: i.problemas.includes("sem-cadastro") || i.problemas.includes("custo-zero"), sobrescrito: i.problemas.includes("sobrescrito") })),
        materiais,
        aneis: aneisDaEstrutura(itens),
        custoMP: itens.length ? r.custoMP : null,
        roteiro: rot ? { setor: rot.setor, horas: num(rot.horaProduto), kg: num(rot.kgPorProduto), pintura: isNum(rot.pintura) && rot.pintura > 0 } : null,
        margem,
        teto: tetoDescontoProduto(p.full),
        tipoVenda: tipoVendaDaFamilia(premissas, categoriaDoProduto(p.full)) ?? tipos[codigo] ?? null,
        outrosPercentuais: isNum(r.impostos) ? r.despesas + r.impostos + r.comissao + r.inadimplencia : null,
        custoAbsoluto: r.custoAbsoluto,
        preco: r.preco,
        bloqueios: r.bloqueios,
        correcoes: { armacaoDupla: producao.duplaMultiplicacaoCorrigida, armacaoEstimada: producao.armacaoEstimada },
      };
    });
    const faturamento = demonstrativo.rodape.find((x) => x.nome.toLowerCase().startsWith("faturamento por mês"))?.valores ?? [];
    const comImposto = new Set(bases.impostos.cenarios.flatMap((c) => c.itens.map((i) => i.produto)));
    const categoriasSemImposto = [...new Set(produtos.map((p) => categoriaDoProduto(p.full)))].filter((c) => !comImposto.has(c)).sort();
    return {
      categoriasSemImposto,
      produtos: lista,
      insumos: listaInsumos.map((i) => ({ codigo: i.codigo, nome: i.full, custo: i.custoUnitario })),
      setores: setoresCalculados.map((s) => ({ nome: s.nome, horaReal: num(s.horaReal), horasDisponiveis: num(s.horasDisponiveis), eficiencia: num(s.eficienciaPerdida) })),
      despesas: {
        taxa: despesasPercentual,
        meses: demonstrativo.meses.map((nome, i) => ({ nome, taxa: comparativoDespesas.taxasPorMes[i] ?? null, faturamento: num(faturamento[i]) })),
      },
    };
  }, [audita, sincronizando, itensBom, itensBomExplodidos, baseIndustrial, setoresCalculados, listaInsumos, demonstrativo, comparativoDespesas, despesasPercentual, margemProduto, premissasProduto, cenarioProduto, premissas, tetoDescontoProduto, bases, produtos]);

  const relatorio = useMemo(() => (entrada && carregado ? auditar(entrada, config, referencia) : null), [entrada, carregado, config, referencia]);

  // Registra a execução quando o resultado muda depois de uma alteração.
  const { registrarAuditoria, usuario, gravacao } = proto;
  useEffect(() => {
    if (!edita || !relatorio || gravacao.estado === "salvando" || relatorio.assinatura === assinaturaGravada.current) return;
    const espera = setTimeout(async () => {
      const { data } = await supabase.from("system_state").select("payload").eq("domain", DOMINIO.ultima).maybeSingle();
      const remota = lerUltima(data?.payload);
      if (remota?.assinatura === relatorio.assinatura) {
        assinaturaGravada.current = remota.assinatura;
        setHistorico(remota.historico);
        return;
      }
      const anterior = remota?.historico[0];
      const execucao: Execucao = { em: new Date().toISOString(), por: usuario, status: relatorio.status, falhas: relatorio.falhas, alertas: relatorio.alertas, origem: "automática" };
      const novo = acrescentarExecucao(remota?.historico ?? [], execucao);
      if (await gravar(DOMINIO.ultima, { assinatura: relatorio.assinatura, historico: novo })) return;
      assinaturaGravada.current = relatorio.assinatura;
      setHistorico(novo);
      const texto = (x: { status: string; falhas: number; alertas: number }) => `${x.status} (${x.falhas} falhas, ${x.alertas} alertas)`;
      registrarAuditoria({ modulo: "Auditor", registro: "Relatório de consistência", campo: "Status", valorAnterior: anterior ? texto(anterior) : "—", valorNovo: texto(execucao), motivo: "Execução automática após alteração" });
    }, 2500);
    return () => clearTimeout(espera);
  }, [edita, relatorio, gravacao.estado, usuario, registrarAuditoria]);

  // Ciclo manual: o pedido só é atendido depois que os dados relidos chegaram ao relatório.
  const [pedidoManual, setPedidoManual] = useState(0);
  const pedidoAtendido = useRef(0);
  const aoConcluir = useRef<((e: Execucao | null) => void) | null>(null);
  const [auditando, setAuditando] = useState(false);

  const auditarAgora = useCallback(async () => {
    if (!edita || aoConcluir.current) return null;
    setAuditando(true);
    setErro(null);
    const resultado = new Promise<Execucao | null>((resolve) => { aoConcluir.current = resolve; });
    await recarregar();
    await carregarEstado();
    setPedidoManual((n) => n + 1);
    return resultado;
  }, [edita, recarregar, carregarEstado]);

  useEffect(() => {
    if (pedidoManual === pedidoAtendido.current || !relatorio || gravacao.estado === "salvando") return;
    pedidoAtendido.current = pedidoManual;
    void (async () => {
      const { data } = await supabase.from("system_state").select("payload").eq("domain", DOMINIO.ultima).maybeSingle();
      const remota = lerUltima(data?.payload);
      const anterior = remota?.historico[0];
      const execucao: Execucao = { em: new Date().toISOString(), por: usuario, status: relatorio.status, falhas: relatorio.falhas, alertas: relatorio.alertas, origem: "manual" };
      const novo = acrescentarExecucao(remota?.historico ?? [], execucao);
      const falha = await gravar(DOMINIO.ultima, { assinatura: relatorio.assinatura, historico: novo });
      setErro(falha);
      if (!falha) {
        assinaturaGravada.current = relatorio.assinatura;
        setHistorico(novo);
        const texto = (x: { status: string; falhas: number; alertas: number }) => `${x.status} (${x.falhas} falhas, ${x.alertas} alertas)`;
        registrarAuditoria({ modulo: "Auditor", registro: "Relatório de consistência", campo: "Status", valorAnterior: anterior ? texto(anterior) : "—", valorNovo: texto(execucao), motivo: "Execução manual pelo botão Auditar" });
      }
      setAuditando(false);
      aoConcluir.current?.(falha ? null : execucao);
      aoConcluir.current = null;
    })();
  }, [pedidoManual, relatorio, gravacao.estado, usuario, registrarAuditoria]);

  const salvarConfig = useCallback(async (nova: Config) => {
    if (!edita) return;
    const antes = config;
    setConfig(nova);
    const falha = await gravar(DOMINIO.config, nova);
    setErro(falha);
    if (falha) setConfig(antes);
    else registrarAuditoria({ modulo: "Auditor", registro: "Diretrizes", campo: "Critérios e parâmetros", valorAnterior: "Configuração anterior", valorNovo: "Atualizada", motivo: "Ajuste das diretrizes do auditor" });
  }, [edita, config, registrarAuditoria]);

  const aprovarReferencia = useCallback(async () => {
    if (!edita || !entrada) return;
    const nova = gerarReferencia(entrada, usuario);
    const falha = await gravar(DOMINIO.referencia, nova);
    setErro(falha);
    if (falha) return;
    setReferencia(nova);
    registrarAuditoria({ modulo: "Auditor", registro: "Referência", campo: "Aprovação", valorAnterior: referencia?.em ?? "—", valorNovo: nova.em, motivo: "Números atuais aprovados como referência" });
  }, [edita, entrada, usuario, referencia, registrarAuditoria]);

  // Relê a lista gravada antes de alterar, para não apagar a pendência de outra sessão.
  const mudarPendencias = useCallback(async (mudar: (atual: Pendencia[]) => Pendencia[], log: (atual: Pendencia[]) => { registro: string; campo: string; valorAnterior: string; valorNovo: string }) => {
    if (!edita) return "Seu nível não pode editar o Auditor.";
    const { data, error } = await supabase.from("system_state").select("payload").eq("domain", DOMINIO_PENDENCIAS).maybeSingle();
    if (error) return "Não foi possível ler as pendências. Tente novamente.";
    const atual = lerPendencias(data?.payload);
    const nova = mudar(atual);
    const falha = await gravar(DOMINIO_PENDENCIAS, nova);
    if (falha) return falha;
    setPendencias(nova);
    await registrarAuditoria({ modulo: "Auditor", ...log(atual), motivo: "Pendências do Auditor" });
    return null;
  }, [edita, registrarAuditoria]);

  const adicionarPendencia = useCallback((titulo: string, detalhe: string) => {
    const nova: Pendencia = { id: crypto.randomUUID(), titulo: titulo.trim(), detalhe: detalhe.trim(), criadaEm: new Date().toISOString(), criadaPor: usuario };
    if (!nova.titulo) return Promise.resolve<string | null>("Informe o que precisa ser conferido.");
    return mudarPendencias((atual) => [nova, ...atual], () => ({ registro: nova.titulo, campo: "Pendência", valorAnterior: "—", valorNovo: "Em aberto" }));
  }, [mudarPendencias, usuario]);

  const alternarPendencia = useCallback((id: string) => mudarPendencias(
    (atual) => alternar(atual, id, usuario, new Date().toISOString()),
    (atual) => {
      const p = atual.find((x) => x.id === id);
      return { registro: p?.titulo ?? id, campo: "Pendência", valorAnterior: p?.resolvidaEm ? "Resolvida" : "Em aberto", valorNovo: p?.resolvidaEm ? "Em aberto" : "Resolvida" };
    },
  ), [mudarPendencias, usuario]);

  const excluirPendencia = useCallback((id: string) => mudarPendencias(
    (atual) => atual.filter((p) => p.id !== id),
    (atual) => ({ registro: atual.find((x) => x.id === id)?.titulo ?? id, campo: "Pendência", valorAnterior: "Registrada", valorNovo: "Excluída" }),
  ), [mudarPendencias]);

  const value = useMemo<Ctx>(() => ({ relatorio, config, referencia, historico, podeEditar: edita, erro, salvarConfig, aprovarReferencia, auditarAgora, auditando, pendencias, adicionarPendencia, alternarPendencia, excluirPendencia }), [relatorio, config, referencia, historico, edita, erro, salvarConfig, aprovarReferencia, auditarAgora, auditando, pendencias, adicionarPendencia, alternarPendencia, excluirPendencia]);
  return <AuditorContext.Provider value={value}>{children}</AuditorContext.Provider>;
}

export function useAuditor(): Ctx {
  const ctx = useContext(AuditorContext);
  if (!ctx) throw new Error("useAuditor precisa estar dentro de AuditorProvider");
  return ctx;
}
