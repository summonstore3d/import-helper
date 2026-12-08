import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { categoriaDoProduto, impostos, produtos } from "@/data";
import tipoVenda from "@/data/tipo-venda.json";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { useAcesso } from "@/lib/acesso";
import { aneisDaEstrutura } from "@/lib/anel-junta";
import {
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
import { producaoCorrigida } from "@/lib/correcoes";
import { codigoMargem } from "@/lib/margens";
import { calcularPreco, cenarioSugerido, parametrosPadrao } from "@/lib/pricing";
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
  const [config, setConfig] = useState<Config>(CONFIG_PADRAO);
  const [referencia, setReferencia] = useState<Referencia | null>(null);
  const [historico, setHistorico] = useState<Execucao[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const assinaturaGravada = useRef<string | null>(null);

  useEffect(() => {
    if (!audita) return;
    let vivo = true;
    void supabase.from("system_state").select("domain,payload").like("domain", "auditor:%").then(({ data }) => {
      if (!vivo) return;
      const estado = new Map((data ?? []).map((r) => [r.domain, r.payload]));
      setConfig(lerConfig(estado.get(DOMINIO.config)));
      setReferencia(lerReferencia(estado.get(DOMINIO.referencia)));
      const ultima = lerUltima(estado.get(DOMINIO.ultima));
      assinaturaGravada.current = ultima?.assinatura ?? null;
      setHistorico(ultima?.historico ?? []);
      setCarregado(true);
    });
    return () => { vivo = false; };
  }, [audita]);

  const { itensBom, baseIndustrial, setoresCalculados, listaInsumos, demonstrativo, comparativoDespesas, despesasPercentual, margemProduto, tetoDescontoProduto, sincronizando } = proto;

  const entrada = useMemo<Entrada | null>(() => {
    if (!audita || sincronizando) return null;
    const padrao = parametrosPadrao();
    const cadastrados = new Set(produtos.map((p) => p.full));
    const roteiros = new Map(baseIndustrial.roteiro.map((r) => [r.produto, r]));
    const tipos = tipoVenda as Record<string, string>;
    const abertos = new Map<string, { materiais: Partial<Record<Familia, number>>; itens: { item: string }[] }>();
    const abrir = (produto: string, pilha: Set<string>) => {
      const pronto = abertos.get(produto);
      if (pronto) return pronto;
      const saida = { materiais: {} as Partial<Record<Familia, number>>, itens: [] as { item: string }[] };
      if (pilha.has(produto)) return saida;
      pilha.add(produto);
      for (const i of itensBom(produto)) {
        const q = isNum(i.quantidade) ? i.quantidade : 0;
        if (cadastrados.has(i.item)) {
          const filho = abrir(i.item, pilha);
          for (const [f, v] of Object.entries(filho.materiais)) saida.materiais[f as Familia] = (saida.materiais[f as Familia] ?? 0) + (v ?? 0) * q;
          saida.itens.push(...filho.itens);
        } else {
          const f = familiaDoMaterial(i.item);
          saida.materiais[f] = (saida.materiais[f] ?? 0) + q;
          saida.itens.push({ item: i.item });
        }
      }
      pilha.delete(produto);
      abertos.set(produto, saida);
      return saida;
    };
    const lista = produtos.map<ProdutoAuditado>((p) => {
      const itens = itensBom(p.full);
      const aberto = abrir(p.full, new Set());
      const margem = margemProduto(p.full);
      const r = calcularPreco({ produto: p.full, cenario: cenarioSugerido(p.full), itensMP: itens, margem, comissao: padrao.comissao, inadimplencia: padrao.inadimplencia, despesas: despesasPercentual ?? padrao.despesas, frota: false, km: padrao.km, pecasPorEntrega: padrao.pecasPorEntrega, base: baseIndustrial });
      const rot = roteiros.get(p.full);
      const codigo = codigoMargem(p.full);
      const producao = producaoCorrigida(p.full, baseIndustrial);
      return {
        codigo,
        nome: p.full,
        naLista: !PRODUTOS_FORA_PRECIFICACAO.has(codigo),
        itens: itens.map((i) => ({ item: i.item, quantidade: i.quantidade, unidade: i.unidade, semCusto: i.problemas.includes("sem-cadastro") || i.problemas.includes("custo-zero"), sobrescrito: i.problemas.includes("sobrescrito") })),
        materiais: aberto.materiais,
        aneis: aneisDaEstrutura(aberto.itens),
        custoMP: itens.length ? r.custoMP : null,
        roteiro: rot ? { setor: rot.setor, horas: num(rot.horaProduto), kg: num(rot.kgPorProduto), pintura: isNum(rot.pintura) && rot.pintura > 0 } : null,
        margem,
        teto: tetoDescontoProduto(p.full),
        tipoVenda: tipos[codigo] ?? null,
        outrosPercentuais: isNum(r.impostos) ? r.despesas + r.impostos + r.comissao + r.inadimplencia : null,
        custoAbsoluto: r.custoAbsoluto,
        preco: r.preco,
        bloqueios: r.bloqueios,
        correcoes: { armacaoDupla: producao.duplaMultiplicacaoCorrigida, armacaoEstimada: producao.armacaoEstimada },
      };
    });
    const faturamento = demonstrativo.rodape.find((x) => x.nome.toLowerCase().startsWith("faturamento por mês"))?.valores ?? [];
    const comImposto = new Set(impostos.cenarios.flatMap((c) => c.itens.map((i) => i.produto)));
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
  }, [audita, sincronizando, itensBom, baseIndustrial, setoresCalculados, listaInsumos, demonstrativo, comparativoDespesas, despesasPercentual, margemProduto, tetoDescontoProduto]);

  const relatorio = useMemo(() => (entrada && carregado ? auditar(entrada, config, referencia) : null), [entrada, carregado, config, referencia]);

  // Registra a execução quando o resultado muda depois de uma alteração.
  const { registrarAuditoria, usuario, gravacao } = proto;
  useEffect(() => {
    if (!relatorio || gravacao.estado === "salvando" || relatorio.assinatura === assinaturaGravada.current) return;
    const espera = setTimeout(async () => {
      const { data } = await supabase.from("system_state").select("payload").eq("domain", DOMINIO.ultima).maybeSingle();
      const remota = lerUltima(data?.payload);
      if (remota?.assinatura === relatorio.assinatura) {
        assinaturaGravada.current = remota.assinatura;
        setHistorico(remota.historico);
        return;
      }
      const anterior = remota?.historico[0];
      const execucao: Execucao = { em: new Date().toISOString(), por: usuario, status: relatorio.status, falhas: relatorio.falhas, alertas: relatorio.alertas };
      const novo = [execucao, ...(remota?.historico ?? [])].slice(0, 30);
      if (await gravar(DOMINIO.ultima, { assinatura: relatorio.assinatura, historico: novo })) return;
      assinaturaGravada.current = relatorio.assinatura;
      setHistorico(novo);
      const texto = (x: { status: string; falhas: number; alertas: number }) => `${x.status} (${x.falhas} falhas, ${x.alertas} alertas)`;
      registrarAuditoria({ modulo: "Auditor", registro: "Relatório de consistência", campo: "Status", valorAnterior: anterior ? texto(anterior) : "—", valorNovo: texto(execucao), motivo: "Execução automática após alteração" });
    }, 2500);
    return () => clearTimeout(espera);
  }, [relatorio, gravacao.estado, usuario, registrarAuditoria]);

  const salvarConfig = useCallback(async (nova: Config) => {
    const antes = config;
    setConfig(nova);
    const falha = await gravar(DOMINIO.config, nova);
    setErro(falha);
    if (falha) setConfig(antes);
    else registrarAuditoria({ modulo: "Auditor", registro: "Diretrizes", campo: "Critérios e parâmetros", valorAnterior: "Configuração anterior", valorNovo: "Atualizada", motivo: "Ajuste das diretrizes do auditor" });
  }, [config, registrarAuditoria]);

  const aprovarReferencia = useCallback(async () => {
    if (!entrada) return;
    const nova = gerarReferencia(entrada, usuario);
    const falha = await gravar(DOMINIO.referencia, nova);
    setErro(falha);
    if (falha) return;
    setReferencia(nova);
    registrarAuditoria({ modulo: "Auditor", registro: "Referência", campo: "Aprovação", valorAnterior: referencia?.em ?? "—", valorNovo: nova.em, motivo: "Números atuais aprovados como referência" });
  }, [entrada, usuario, referencia, registrarAuditoria]);

  const value = useMemo<Ctx>(() => ({ relatorio, config, referencia, historico, podeEditar: audita, erro, salvarConfig, aprovarReferencia }), [relatorio, config, referencia, historico, audita, erro, salvarConfig, aprovarReferencia]);
  return <AuditorContext.Provider value={value}>{children}</AuditorContext.Provider>;
}

export function useAuditor(): Ctx {
  const ctx = useContext(AuditorContext);
  if (!ctx) throw new Error("useAuditor precisa estar dentro de AuditorProvider");
  return ctx;
}
