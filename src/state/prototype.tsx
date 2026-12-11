import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Context,
} from "react";
import { bomBruto, cenarioSugerido, type Cenario, type ItemMP } from "@/lib/pricing";
import { explodirBom, type LinhaBom } from "@/lib/explosao-bom";
import { custearItem, despesasPonderadas, mapaInsumos, setoresVigentes, type FontesCusto } from "@/lib/correcoes";
import type { BaseIndustrial } from "@/lib/custos-industriais";
import {
  centroCustos as centroCustosBase,
  despesas as despesasBase,
  guiaCdc as guiaCdcBase,
  insumos as insumosBase,
  definirProdutosExtras,
  produtos,
  type Despesas,
  type GuiaCdc,
  type Insumo,
  type Produto,
  type RoteiroLinha,
  type Setor,
} from "@/data";
import type { PlanilhaDespesas } from "@/lib/despesas-planilha";
import { basesIniciais, definirBasesVivas, type BasesVivas } from "@/data/bases-vivas";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { lerTetos, tetoDoProduto, tetoMaisFrequente, tetosParaReplicar, tetoValido, type TetosDesconto } from "@/lib/descontos";
import { roteiroDosNovos } from "@/lib/propagar-fontes";
import { separarMoiLogistica } from "@/lib/moi-logistica";
import { categoriaDoProduto } from "@/data";
import { custoM3Calculado, despesaUtilizadaRateio } from "@/lib/custo-m3";
import { alteracoesPremissas, descontoDaFamilia, DOMINIO_PREMISSAS, lerPremissas, margemDaFamilia, capacidadeValida, percentualValido, premissasDoProduto, premissasPadrao, nomeTipoVenda, tipoVendaDaFamilia, tipoVendaValido, type Premissas } from "@/lib/premissas";
import { lerPrecosPericles, montarMargensDescontos, montarPrecosPericles, montarTiposVenda, type LinhaMargemDesconto, type PrecosPericles, type ResumoMargensDescontos } from "@/lib/margens-descontos";
import { codigoMargem, lerMargens, margemDoProduto, margemValida, margensParaReplicar, type MargensProdutos } from "@/lib/margens";

export type ItemAdicionado = LinhaBom;

export type AuditoriaEntrada = {
  id: string;
  data: string;
  usuario: string;
  modulo: string;
  registro: string;
  campo: string;
  valorAnterior: string;
  valorNovo: string;
  motivo: string;
  origem: "Sistema compartilhado";
};

export type VersaoPreco = {
  id: string;
  produto: string;
  data: string;
  custo: number;
  margem: number;
  preco: number;
  cenario: string;
  desconto?: number;
  precoOriginal?: number;
  quantidade?: number;
  status: "Vigente" | "Substituída" | "Simulação";
  origem: "Sistema compartilhado";
};

export type InsumoEntrada = { codigo: string; descricao: string; custoUnitario: number | null };
/** Monta o insumo gravado; `custoUnitario` é o CMC Omie, o único custo do item. */
function montarInsumo(e: InsumoEntrada): Insumo {
  return { codigo: e.codigo, descricao: e.descricao, custoUnitario: e.custoUnitario, full: `${e.codigo} - ${e.descricao}` };
}
export type MetodoDespesas = "ponderado" | "media";
export type CentroCustosEditavel = { setores: Setor[]; roteiro: RoteiroLinha[] };

type AuditInput = Omit<AuditoriaEntrada, "id" | "data" | "origem" | "usuario"> & {
  usuario?: string;
  origem?: string;
};

type Ctx = {
  tetoDescontoProduto: (produto: string) => number;
  salvarTetoDesconto: (produto: string, teto: number) => Promise<void>;
  margemProduto: (produto: string) => number;
  /** Premissas de precificação em vigor (aba Premissas Precificação). */
  premissas: Premissas;
  /** Perda, inadimplência e comissão que entram no preço do produto, pela família dele. */
  premissasProduto: (produto: string) => { perdaMp: number; naoQualidade: number; fatorAguaCimento: number; densidadeConcreto: number; custoM3: number | null; inadimplencia: number; comissao: number };
  /** Tipo de venda do produto: o da família (Premissas Precificação) e, sem ele, o registrado no produto. */
  cenarioProduto: (produto: string) => Cenario;
  /** Grava as premissas, confere a leitura e registra cada alteração nos logs. */
  salvarPremissas: (novas: Premissas) => Promise<number>;
  salvarMargemProduto: (produto: string, margem: number) => Promise<void>;
  demonstrativo: Despesas;
  planilhaDespesas: PlanilhaDespesas | null;
  propagarPlanilhaDespesas: (planilha: PlanilhaDespesas) => Promise<void>;
  importarDemonstrativo: (novo: Despesas, arquivo: string) => Promise<Despesas>;
  atualizarDespesa: (linha: number, mes: number, valor: number | null) => void;
  metodoDespesas: MetodoDespesas;
  definirMetodoDespesas: (m: MetodoDespesas) => void;
  despesasPercentual: number | null;
  comparativoDespesas: ReturnType<typeof despesasPonderadas>;
  listaInsumos: Insumo[];
  salvarInsumo: (entrada: InsumoEntrada, fullOriginal?: string) => void;
  importarInsumos: (entradas: InsumoEntrada[], arquivo: string) => { atualizados: number; novos: number };
  /** Linhas diretas e editáveis, antes de abrir produtos usados como componentes. */
  itensBom: (produto: string) => ItemMP[];
  /** Materiais derivados da explosão; alimentam custo, preço e Auditor. */
  itensBomExplodidos: (produto: string) => ItemMP[];
  adicionarItemBom: (produto: string, item: ItemAdicionado) => void;
  salvarItemBom: (produto: string, indice: number, item: ItemAdicionado) => void;
  removerItemBom: (produto: string, indice: number) => void;
  removerItemAdicionado: (produto: string, item: string) => void;
  centroCustos: CentroCustosEditavel;
  /** Base industrial vigente usada pelo motor de preço. */
  baseIndustrial: BaseIndustrial;
  /** Setores com mão de obra, manutenção e $/hora recalculados. */
  setoresCalculados: Setor[];
  guiaCdc: GuiaCdc;
  atualizarSetor: (indice: number, setor: Setor) => void;
  atualizarRoteiro: (indice: number, roteiro: RoteiroLinha) => void;
  atualizarMaoDeObra: (linha: number, setor: string, valor: number) => void;
  auditoria: AuditoriaEntrada[];
  registrarAuditoria: (e: AuditInput) => void;
  historico: VersaoPreco[];
  registrarVersao: (v: Omit<VersaoPreco, "id" | "data" | "origem">) => void;
  usuario: string;
  autenticado: boolean;
  /** Logística, Salários e Impostos em vigor (propagados em Bases/Fontes). */
  bases: BasesVivas;
  /** Grava uma base propagada e só devolve depois de conferir a leitura. */
  propagarBase: <K extends keyof BasesVivas>(base: K, valor: BasesVivas[K], arquivo: string) => Promise<void>;
  /** Substitui as estruturas indicadas (as demais ficam como estão) e confere a gravação. */
  propagarEstruturas: (estruturas: Record<string, ItemAdicionado[]>, arquivo: string, resumo: string, novos?: Produto[]) => Promise<void>;
  /** Catálogo de produtos em vigor: os embarcados mais os cadastrados pela propagação. */
  catalogo: Produto[];
  /** Importação de insumos vinda de Bases/Fontes: só conclui depois de gravar e reler a base. */
  propagarInsumos: (entradas: InsumoEntrada[], arquivo: string) => Promise<{ atualizados: number; novos: number }>;
  /** Preços P. Pericles por código, copiados de ValorFinal pela propagação de Margens e descontos. */
  precosPericles: PrecosPericles;
  /** Margens e tetos de desconto vindos de Bases/Fontes: grava só o que muda, confere e registra cada alteração nos logs. */
  /** Grava a margem da família como margem de todos os produtos dela; devolve quantos mudaram. */
  replicarMargemFamilia: (familia: string, valor?: number) => Promise<number>;
  /** Grava o desconto da família como teto de cada produto dela que está diferente; devolve quantos mudaram. */
  replicarDescontoFamilia: (familia: string, valor?: number) => Promise<number>;
  propagarMargensDescontos: (linhas: LinhaMargemDesconto[], arquivo: string) => Promise<ResumoMargensDescontos>;
  /** Linhas diretas em vigor, sem custo: base para montar uma propagação. */
  linhasBom: (produto: string) => ItemAdicionado[];
  /** Relê os dados compartilhados; devolve false quando há edição local ainda sendo gravada. */
  recarregar: () => Promise<boolean>;
  sincronizando: boolean;
  gravacao: EstadoGravacao;
};

export type EstadoGravacao =
  | { estado: "ocioso" }
  | { estado: "salvando" }
  | { estado: "salvo"; em: string }
  | { estado: "erro"; mensagem: string };

// Mantém a mesma instância do contexto entre recargas a quente (HMR),
// evitando que provider e consumidores apontem para contextos diferentes.
const g = globalThis as typeof globalThis & { __prototypeCtx?: Context<Ctx | null> };
const PrototypeContext: Context<Ctx | null> =
  g.__prototypeCtx ?? (g.__prototypeCtx = createContext<Ctx | null>(null));

/** JSON com chaves ordenadas: o banco devolve os objetos em outra ordem de chaves. */
function canonico(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : x);
}

function normalizeItem(item: ItemMP): ItemAdicionado {
  return {
    item: item.item,
    tipo: item.tipo,
    quantidade: item.quantidade,
    unidade: item.unidade,
    custoUnitario: item.custoUnitario,
    custoTotal: item.custoTotal,
  };
}

export function PrototypeProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState("Visitante");
  const [userId, setUserId] = useState<string | null>(null);
  const [sincronizando, setSincronizando] = useState(true);
  const [demonstrativo, setDemonstrativo] = useState<Despesas>(() => separarMoiLogistica(despesasBase));
  const [planilhaDespesas, setPlanilhaDespesas] = useState<PlanilhaDespesas | null>(null);
  const [metodoDespesas, setMetodoDespesas] = useState<MetodoDespesas>("ponderado");
  const [listaInsumos, setListaInsumos] = useState<Insumo[]>(insumosBase);
  const [bomEditado, setBomEditado] = useState<Record<string, ItemAdicionado[]>>({});
  const [centroCustos, setCentroCustos] = useState<CentroCustosEditavel>(centroCustosBase);
  const [catalogo, setCatalogo] = useState<Produto[]>(() => [...produtos]);
  const produtosExtras = useRef<Produto[]>([]);
  const [guiaCdc, setGuiaCdc] = useState<GuiaCdc>(guiaCdcBase);
  const [auditoria, setAuditoria] = useState<AuditoriaEntrada[]>([]);
  const [historico, setHistorico] = useState<VersaoPreco[]>([]);
  const [bases, setBases] = useState<BasesVivas>(basesIniciais);
  const [tetos, setTetos] = useState<TetosDesconto>({});
  const [margens, setMargens] = useState<MargensProdutos>({});
  const [precosPericles, setPrecosPericles] = useState<PrecosPericles>({});
  const [premissas, setPremissas] = useState<Premissas>(premissasPadrao);
  const [gravacao, setGravacao] = useState<EstadoGravacao>({ estado: "ocioso" });
  const loaded = useRef(false);

  const carregar = useCallback(async () => {
    const [{ data: auth }, { data: states }] = await Promise.all([
      supabase.auth.getUser(),
      supabase.from("system_state").select("domain,payload"),
    ]);
    const user = auth.user;
    setUserId(user?.id ?? null);
    setUsuario(user?.email ?? "Visitante");
    const state = new Map((states ?? []).map((row) => [row.domain, row.payload]));
    setMargens(lerMargens(states ?? []));
    setTetos(lerTetos(states ?? []));
    setPrecosPericles(lerPrecosPericles(state.get("periclesPrices")));
    setPremissas(lerPremissas(state.get(DOMINIO_PREMISSAS)));
    const materials = state.get("materials");
    const bomState = state.get("bom");
    const costs = state.get("costCenters");
    const expenses = state.get("expenses");
    const copiaDespesas = state.get("expensesSheet") as PlanilhaDespesas | undefined;
    setPlanilhaDespesas(copiaDespesas && Array.isArray(copiaDespesas.abas) ? copiaDespesas : null);
    const settings = state.get("settings");
    const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
    const logistics = objeto(state.get("logistics"));
    const salaries = objeto(state.get("salaries"));
    const taxes = objeto(state.get("taxes"));
    const iniciais = basesIniciais();
    setBases(definirBasesVivas({
      logistica: logistics && Array.isArray(logistics["fixos"]) && Array.isArray(logistics["variaveis"]) ? (logistics as unknown as BasesVivas["logistica"]) : iniciais.logistica,
      salarios: salaries && Array.isArray(salaries["categorias"]) ? (salaries as unknown as BasesVivas["salarios"]) : iniciais.salarios,
      impostos: taxes && Array.isArray(taxes["cenarios"]) && objeto(taxes["tonial"]) ? (taxes as unknown as BasesVivas["impostos"]) : iniciais.impostos,
      tiposVenda: { ...iniciais.tiposVenda, ...Object.fromEntries(Object.entries(objeto(state.get("saleTypes")) ?? {}).filter((par): par is [string, Cenario] => tipoVendaValido(par[1]))) },
    }));
    const extras = (Array.isArray(state.get("products")) ? (state.get("products") as unknown[]) : []).filter(
      (p): p is Produto => !!p && typeof p === "object" && typeof (p as Produto).codigo === "string" && typeof (p as Produto).full === "string",
    );
    produtosExtras.current = extras;
    const cadastrados = new Set(definirProdutosExtras(extras).map((p) => p.full));
    setCatalogo([...produtos]);
    if (Array.isArray(materials) && materials.length) setListaInsumos(materials as Insumo[]);
    if (bomState && typeof bomState === "object" && !Array.isArray(bomState)) setBomEditado(bomState as Record<string, ItemAdicionado[]>);
    if (costs && typeof costs === "object" && !Array.isArray(costs)) {
      const value = costs as { setores?: Setor[]; roteiro?: RoteiroLinha[]; guia?: GuiaCdc };
      if (value.setores?.length && value.roteiro?.length) {
        // Produtos cadastrados depois da última gravação ainda não têm linha no roteiro salvo.
        const salvos = new Set(value.roteiro.map((r) => r.produto));
        const novos = centroCustosBase.roteiro.filter((r) => cadastrados.has(r.produto) && !salvos.has(r.produto));
        setCentroCustos({ setores: value.setores, roteiro: [...value.roteiro, ...novos] });
      }
      if (value.guia?.maoDeObra?.length) setGuiaCdc(value.guia);
    }
    // Produto cadastrado pela propagação ganha linha de roteiro (sem horas) até alguém preencher.
    if (extras.length) setCentroCustos((cc) => ({ ...cc, roteiro: [...cc.roteiro, ...roteiroDosNovos(extras, cc.roteiro)] }));
    if (expenses && typeof expenses === "object" && !Array.isArray(expenses)) {
      const value = expenses as Partial<Despesas>;
      if (value.meses?.length && value.linhas?.length && value.rodape) setDemonstrativo(separarMoiLogistica(value as Despesas));
    }
    if (settings && typeof settings === "object" && !Array.isArray(settings)) {
      const method = (settings as { expenseMethod?: string }).expenseMethod;
      if (method === "media" || method === "weighted") setMetodoDespesas(method === "media" ? "media" : "ponderado");
    }
    if (user) {
      const [{ data: audits }, { data: versions }] = await Promise.all([
        supabase.from("audit_log").select("*").order("created_at", { ascending: false }).limit(300),
        supabase.from("price_simulations").select("*").order("created_at", { ascending: false }).limit(300),
      ]);
      setAuditoria((audits ?? []).map((a) => ({
        id: a.id,
        data: a.created_at,
        usuario: a.user_email ?? "Usuário",
        modulo: a.module,
        registro: a.record_label,
        campo: a.field_name,
        valorAnterior: a.previous_value,
        valorNovo: a.new_value,
        motivo: a.reason,
        origem: "Sistema compartilhado",
      })));
      setHistorico((versions ?? []).map((v) => ({
        id: v.id,
        produto: v.product,
        data: v.created_at,
        custo: Number(v.cost),
        margem: Number(v.margin),
        preco: Number(v.price),
        cenario: v.scenario,
        status: v.status as VersaoPreco["status"],
        origem: "Sistema compartilhado",
      })));
    }
    loaded.current = true;
    setSincronizando(false);
  }, []);

  useEffect(() => {
    void carregar();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") void carregar();
    });
    return () => data.subscription.unsubscribe();
  }, [carregar]);

  // Agrupa gravações rápidas (digitação) por domínio e informa o resultado.
  const pendentes = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const revisaoLocal = useRef(0);
  const dominiosEmGravacao = useRef(new Set<string>());

  // Atualiza outras sessões sem sobrescrever uma edição local ainda não salva.
  useEffect(() => {
    const atualizarDespesasCompartilhadas = async () => {
      if (!loaded.current || document.visibilityState !== "visible" || dominiosEmGravacao.current.size) return;
      const revisao = revisaoLocal.current;
      const { data, error } = await supabase.from("system_state").select("domain,payload").or("domain.in.(expenses,settings,assumptions,periclesPrices),domain.like.margin:*,domain.like.discount:*");
      if (error || revisao !== revisaoLocal.current || dominiosEmGravacao.current.size) return;
      setMargens(lerMargens(data ?? []));
      setTetos(lerTetos(data ?? []));
      for (const row of data ?? []) {
        if (!row.payload || typeof row.payload !== "object" || Array.isArray(row.payload)) continue;
        if (row.domain === DOMINIO_PREMISSAS) {
          const lidas = lerPremissas(row.payload);
          setPremissas((anterior) => JSON.stringify(anterior) === JSON.stringify(lidas) ? anterior : lidas);
        } else if (row.domain === "periclesPrices") {
          const lidos = lerPrecosPericles(row.payload);
          setPrecosPericles((anterior) => canonico(anterior) === canonico(lidos) ? anterior : lidos);
        } else if (row.domain === "expenses") {
          const value = row.payload as Partial<Despesas>;
          if (value.meses?.length && value.linhas?.length && value.rodape) {
            const separado = separarMoiLogistica(value as Despesas);
            setDemonstrativo((anterior) => JSON.stringify(anterior) === JSON.stringify(separado) ? anterior : separado);
          }
        } else if (row.domain === "settings") {
          const method = (row.payload as { expenseMethod?: string }).expenseMethod;
          if (method === "media" || method === "weighted") setMetodoDespesas(method === "media" ? "media" : "ponderado");
        }
      }
    };
    const atualizar = () => { void atualizarDespesasCompartilhadas(); };
    window.addEventListener("focus", atualizar);
    document.addEventListener("visibilitychange", atualizar);
    const intervalo = window.setInterval(atualizar, 15000);
    return () => {
      window.removeEventListener("focus", atualizar);
      document.removeEventListener("visibilitychange", atualizar);
      window.clearInterval(intervalo);
    };
  }, []);

  const recarregar = useCallback(async () => {
    if (!loaded.current || pendentes.current.size || dominiosEmGravacao.current.size) return false;
    await carregar();
    return true;
  }, [carregar]);

  const persistir = useCallback(async (domain: string, payload: unknown) => {
    if (!loaded.current || !userId) return;
    revisaoLocal.current += 1;
    dominiosEmGravacao.current.add(domain);
    setGravacao({ estado: "salvando" });
    const anterior = pendentes.current.get(domain);
    if (anterior) clearTimeout(anterior);
    pendentes.current.set(domain, setTimeout(() => {
      pendentes.current.delete(domain);
      void supabase
        .from("system_state")
        .upsert({ domain, payload: payload as NonNullable<Json>, updated_by: userId })
        .then(({ error }) => {
          if (error) setGravacao({ estado: "erro", mensagem: "Não foi possível salvar a alteração. Verifique sua conexão e tente novamente." });
          else {
            if (!pendentes.current.has(domain)) dominiosEmGravacao.current.delete(domain);
            if (dominiosEmGravacao.current.size === 0) setGravacao({ estado: "salvo", em: new Date().toISOString() });
          }
        });
    }, 600));
  }, [userId]);

  /** Devolve a gravação do log, para quem precisa esperar por ela antes de confirmar. */
  const registrarAuditoria = useCallback(async (e: AuditInput): Promise<void> => {
    if (!userId) return;
    const local: AuditoriaEntrada = {
      id: crypto.randomUUID(),
      data: new Date().toISOString(),
      usuario,
      modulo: e.modulo,
      registro: e.registro,
      campo: e.campo,
      valorAnterior: e.valorAnterior,
      valorNovo: e.valorNovo,
      motivo: e.motivo,
      origem: "Sistema compartilhado",
    };
    setAuditoria((prev) => [local, ...prev]);
    await supabase.from("audit_log").insert({
      user_id: userId,
      user_email: usuario,
      module: e.modulo,
      record_label: e.registro,
      field_name: e.campo,
      previous_value: e.valorAnterior,
      new_value: e.valorNovo,
      reason: e.motivo,
    });
  }, [userId, usuario]);

  const margemProduto = useCallback((produto: string) => margemDoProduto(produto, margens, margemDaFamilia(premissas, categoriaDoProduto(produto))), [margens, premissas]);
  // Custo do m³ (gasto utilizado rateio ÷ capacidade fabril): base do gasto total que entra no preço.
  const custoM3 = useMemo(() => custoM3Calculado(despesaUtilizadaRateio(planilhaDespesas), premissas.capacidadeM3), [planilhaDespesas, premissas.capacidadeM3]);
  const premissasProduto = useCallback((produto: string) => ({ ...premissasDoProduto(premissas, produto), custoM3 }), [premissas, custoM3]);
  // `bases` entra de propósito: sem tipo na família nem no produto, a sugestão vem da tabela de impostos.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cenarioProduto = useCallback((produto: string) => tipoVendaDaFamilia(premissas, categoriaDoProduto(produto)) ?? cenarioSugerido(produto), [premissas, bases]);
  const salvarMargemProduto = useCallback(async (produto: string, margem: number) => {
    if (!loaded.current || !userId) throw new Error("Entre na sua conta e aguarde o carregamento dos dados.");
    if (!margemValida(margem)) throw new Error("Informe uma margem entre 0% e menos de 100%.");
    const codigo = codigoMargem(produto);
    const domain = `margin:${codigo}`;
    const anterior = margemProduto(produto);
    revisaoLocal.current += 1;
    dominiosEmGravacao.current.add(domain);
    setGravacao({ estado: "salvando" });
    try {
      const { error } = await supabase.from("system_state").upsert({ domain, payload: { margin: margem }, updated_by: userId });
      if (error) throw error;
      const { data, error: leituraErro } = await supabase.from("system_state").select("domain,payload").eq("domain", domain).single();
      if (leituraErro || !data || lerMargens([data])[codigo] !== margem) throw new Error("Não foi possível conferir a margem salva.");
      setMargens((prev) => ({ ...prev, [codigo]: margem }));
      await registrarAuditoria({ modulo: "Precificação", registro: produto, campo: "Margem de lucro", valorAnterior: `${anterior * 100}%`, valorNovo: `${margem * 100}%`, motivo: "Margem individual do produto" });
      setGravacao({ estado: "salvo", em: new Date().toISOString() });
    } catch {
      const mensagem = "Não foi possível salvar a margem. Verifique sua conexão e seu acesso de gerente ou administrador.";
      setGravacao({ estado: "erro", mensagem });
      throw new Error(mensagem);
    } finally {
      dominiosEmGravacao.current.delete(domain);
    }
  }, [userId, margemProduto, registrarAuditoria]);

  const tetoDescontoProduto = useCallback((produto: string) => tetoDoProduto(produto, tetos), [tetos]);
  const salvarTetoDesconto = useCallback(async (produto: string, teto: number) => {
    if (!loaded.current || !userId) throw new Error("Entre na sua conta e aguarde o carregamento dos dados.");
    if (!tetoValido(teto)) throw new Error("Informe um teto entre 0% e 30%.");
    const codigo = codigoMargem(produto);
    const domain = `discount:${codigo}`;
    const anterior = tetoDoProduto(produto, tetos);
    revisaoLocal.current += 1;
    dominiosEmGravacao.current.add(domain);
    setGravacao({ estado: "salvando" });
    try {
      const { error } = await supabase.from("system_state").upsert({ domain, payload: { cap: teto }, updated_by: userId });
      if (error) throw error;
      const { data, error: leituraErro } = await supabase.from("system_state").select("domain,payload").eq("domain", domain).single();
      if (leituraErro || !data || lerTetos([data])[codigo] !== teto) throw new Error("Não foi possível conferir o teto salvo.");
      setTetos((prev) => ({ ...prev, [codigo]: teto }));
      registrarAuditoria({ modulo: "Precificação", registro: produto, campo: "Teto de desconto", valorAnterior: `${anterior * 100}%`, valorNovo: `${teto * 100}%`, motivo: "Teto individual do produto" });
      setGravacao({ estado: "salvo", em: new Date().toISOString() });
    } catch {
      const mensagem = "Não foi possível salvar o teto. Verifique sua conexão e seu acesso de gerente ou administrador.";
      setGravacao({ estado: "erro", mensagem });
      throw new Error(mensagem);
    } finally {
      dominiosEmGravacao.current.delete(domain);
    }
  }, [userId, tetos, registrarAuditoria]);

  const importarDemonstrativo = useCallback(async (novo: Despesas, arquivo: string): Promise<Despesas> => {
    if (!loaded.current || !userId) throw new Error("Entre na sua conta e aguarde o carregamento dos dados antes de importar.");
    revisaoLocal.current += 1;
    dominiosEmGravacao.current.add("expenses");
    const anterior = pendentes.current.get("expenses");
    if (anterior) clearTimeout(anterior);
    pendentes.current.delete("expenses");
    setGravacao({ estado: "salvando" });
    try {
      const { error } = await supabase.from("system_state").upsert({ domain: "expenses", payload: novo as unknown as NonNullable<Json>, updated_by: userId });
      if (error) throw error;
      const { data, error: leituraErro } = await supabase.from("system_state").select("payload").eq("domain", "expenses").single();
      if (leituraErro || !data?.payload || typeof data.payload !== "object" || Array.isArray(data.payload)) throw new Error("Falha ao conferir as despesas salvas.");
      const confirmado = data.payload as unknown as Despesas;
      if (!confirmado.meses?.length || !confirmado.linhas?.length || !confirmado.rodape) throw new Error("Não foi possível conferir o demonstrativo salvo.");
      setDemonstrativo(confirmado);
      dominiosEmGravacao.current.delete("expenses");
      setGravacao({ estado: "salvo", em: new Date().toISOString() });
      registrarAuditoria({ modulo: "Despesas", registro: "Demonstrativo mensal", campo: "Importação", valorAnterior: "Base anterior", valorNovo: arquivo, motivo: "Importação validada e sincronizada" });
      return confirmado;
    } catch {
      const mensagem = "Não foi possível confirmar a sincronização das despesas. Verifique sua conexão e tente novamente.";
      setGravacao({ estado: "erro", mensagem });
      throw new Error(mensagem);
    }
  }, [userId, registrarAuditoria]);

  const atualizarDespesa = useCallback((linha: number, mes: number, valor: number | null) => {
    const novo = structuredClone(demonstrativo);
    const alvo = novo.linhas[linha]?.valores[mes];
    if (!alvo) return;
    const antes = alvo.valor;
    alvo.valor = valor;
    const receita = novo.rodape.find((r) => r.nome.toLowerCase().includes("faturamento"))?.valores[mes];
    alvo.percentual = typeof receita === "number" && receita !== 0 && valor !== null ? valor / receita : null;
    setDemonstrativo(novo);
    void persistir("expenses", novo);
    registrarAuditoria({ modulo: "Despesas", registro: novo.linhas[linha]?.nome ?? "Conta", campo: novo.meses[mes] ?? "Mês", valorAnterior: String(antes ?? "—"), valorNovo: String(valor ?? "—"), motivo: "Preenchimento manual" });
  }, [demonstrativo, persistir, registrarAuditoria]);

  const comparativoDespesas = useMemo(() => despesasPonderadas(demonstrativo), [demonstrativo]);
  const despesasPercentual = metodoDespesas === "media" ? comparativoDespesas.mediaSimples : comparativoDespesas.mediaFiltrada;

  const definirMetodoDespesas = useCallback((m: MetodoDespesas) => {
    const anterior = metodoDespesas;
    setMetodoDespesas(m);
    void persistir("settings", { expenseMethod: m === "media" ? "media" : "weighted" });
    if (anterior !== m) registrarAuditoria({ modulo: "Despesas", registro: "Parâmetros", campo: "Método", valorAnterior: anterior, valorNovo: m, motivo: "Comparação de critérios" });
  }, [metodoDespesas, persistir, registrarAuditoria]);

  const salvarInsumo = useCallback((entrada: InsumoEntrada, fullOriginal?: string) => {
    const full = `${entrada.codigo} - ${entrada.descricao}`;
    const anterior = listaInsumos.find((i) => i.full === fullOriginal);
    const novo = montarInsumo(entrada);
    const lista = anterior ? listaInsumos.map((i) => i.full === fullOriginal ? novo : i) : [novo, ...listaInsumos];
    setListaInsumos(lista);
    void persistir("materials", lista);
    registrarAuditoria({ modulo: "Insumos", registro: full, campo: anterior ? "Cadastro" : "Novo insumo", valorAnterior: anterior?.full ?? "—", valorNovo: `${full} — ${entrada.custoUnitario ?? "sem custo"}`, motivo: anterior ? "Edição cadastral" : "Inclusão cadastral" });
  }, [listaInsumos, persistir, registrarAuditoria]);

  const importarInsumos = useCallback((entradas: InsumoEntrada[], arquivo: string) => {
    let atualizados = 0;
    let novos = 0;
    const mapa = new Map(listaInsumos.map((i) => [i.codigo.toUpperCase(), i]));
    entradas.forEach((e) => {
      if (mapa.has(e.codigo.toUpperCase())) atualizados += 1; else novos += 1;
      mapa.set(e.codigo.toUpperCase(), montarInsumo(e));
    });
    const lista = Array.from(mapa.values());
    setListaInsumos(lista);
    void persistir("materials", lista);
    registrarAuditoria({ modulo: "Insumos", registro: arquivo, campo: "Importação em lote", valorAnterior: "Base anterior", valorNovo: `${atualizados} atualizados; ${novos} novos`, motivo: "Importação validada" });
    return { atualizados, novos };
  }, [listaInsumos, persistir, registrarAuditoria]);

  const insumosVigentes = useMemo(() => mapaInsumos(listaInsumos), [listaInsumos]);
  const explosaoBom = useMemo(() => {
    const cache = new Map<string, ReturnType<typeof explodirBom>>();
    // Itens fora do catálogo com estrutura gravada (ex.: armações) também são abertos.
    const cadastrados = new Set([...catalogo.map((p) => p.full), ...Object.keys(bomEditado)]);
    return (produto: string) => {
      const pronto = cache.get(produto);
      if (pronto) return pronto;
      const resultado = explodirBom(
        produto,
        (p) => bomEditado[p] ?? bomBruto(p),
        cadastrados,
      );
      cache.set(produto, resultado);
      return resultado;
    };
  }, [bomEditado, catalogo]);

  const fontes = useMemo<FontesCusto>(() => {
    const cache = new Map<string, number | null>();
    const f: FontesCusto = { insumos: insumosVigentes };
    // Custo do semiacabado na linha editável: a mesma explosão usada no preço.
    f.semiacabado = (item) => {
      if (cache.has(item)) return cache.get(item) ?? null;
      const explosao = explosaoBom(item);
      if (explosao.problemas.length) return null;
      const itens = explosao.itens.map((l) => custearItem(l, { insumos: insumosVigentes }));
      const total = itens.length && itens.every((i) => i.custoTotal !== null)
        ? itens.reduce((s, i) => s + (i.custoTotal ?? 0), 0)
        : null;
      cache.set(item, total);
      return total;
    };
    return f;
  }, [insumosVigentes, explosaoBom]);

  const itensBom = useCallback((produto: string) => {
    const editado = bomEditado[produto];
    return (editado ?? bomBruto(produto)).map((i) => custearItem(i, fontes));
  }, [bomEditado, fontes]);

  const itensBomExplodidos = useCallback((produto: string) =>
    explosaoBom(produto).itens.map((i) => custearItem(i, { insumos: insumosVigentes })),
  [explosaoBom, insumosVigentes]);

  // `bases` entra nas dependências de propósito: salário, impostos e logística são lidos
  // pelo motor em basesVivas(), então a base industrial muda de identidade e tudo recalcula.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const baseIndustrial = useMemo<BaseIndustrial>(() => ({ setores: centroCustos.setores, roteiro: centroCustos.roteiro, guia: guiaCdc, custoPintura: premissas.custoPintura }), [centroCustos, guiaCdc, bases, premissas.custoPintura]);

  /** Gravação direta com leitura de conferência, sem a espera das edições digitadas. */
  const gravarConferido = useCallback(async (domain: string, payload: unknown) => {
    if (!loaded.current || !userId) throw new Error("Entre na sua conta e aguarde o carregamento dos dados.");
    revisaoLocal.current += 1;
    dominiosEmGravacao.current.add(domain);
    const anterior = pendentes.current.get(domain);
    if (anterior) clearTimeout(anterior);
    pendentes.current.delete(domain);
    setGravacao({ estado: "salvando" });
    try {
      const { error } = await supabase.from("system_state").upsert({ domain, payload: payload as NonNullable<Json>, updated_by: userId });
      if (error) throw error;
      const { data, error: leituraErro } = await supabase.from("system_state").select("payload").eq("domain", domain).single();
      if (leituraErro || canonico(data?.payload) !== canonico(payload)) throw new Error("Leitura de conferência diferente do que foi gravado.");
      setGravacao({ estado: "salvo", em: new Date().toISOString() });
    } catch {
      const mensagem = "Não foi possível gravar a base. Verifique sua conexão e seu acesso de gerente ou administrador.";
      setGravacao({ estado: "erro", mensagem });
      throw new Error(mensagem);
    } finally {
      dominiosEmGravacao.current.delete(domain);
    }
  }, [userId]);

  const propagarPlanilhaDespesas = useCallback(async (planilha: PlanilhaDespesas) => {
    await gravarConferido("expensesSheet", planilha);
    setPlanilhaDespesas(planilha);
    await registrarAuditoria({ modulo: "Despesas", registro: planilha.arquivo, campo: "Planilha propagada", valorAnterior: "Cópia anterior", valorNovo: `${planilha.abas.length} abas`, motivo: "Cópia integral de Bases/Fontes; demonstrativo preservado" });
  }, [gravarConferido, registrarAuditoria]);

  const propagarBase = useCallback(async <K extends keyof BasesVivas>(base: K, valor: BasesVivas[K], arquivo: string) => {
    const dominio = { logistica: "logistics", salarios: "salaries", impostos: "taxes", tiposVenda: "saleTypes" }[base];
    const modulo = { logistica: "Logística", salarios: "Salários", impostos: "Impostos", tiposVenda: "Produtos" }[base];
    await gravarConferido(dominio, valor);
    setBases(definirBasesVivas({ [base]: valor }));
    registrarAuditoria({ modulo, registro: "Base", campo: "Propagação de Bases/Fontes", valorAnterior: "Base anterior", valorNovo: arquivo, motivo: "Arquivo enviado em Bases/Fontes" });
  }, [gravarConferido, registrarAuditoria]);

  const salvarPremissas = useCallback(async (novas: Premissas) => {
    const validas = percentualValido(novas.perdaMp) && percentualValido(novas.naoQualidade) && percentualValido(novas.inadimplencia) && capacidadeValida(novas.capacidadeM3) && capacidadeValida(novas.fatorAguaCimento) && capacidadeValida(novas.densidadeConcreto) && capacidadeValida(novas.custoPintura) && capacidadeValida(novas.faturamentoTonial12Meses)
      && Object.values(novas.familias).every((f) => (f.margem === undefined || percentualValido(f.margem)) && (f.comissao === undefined || percentualValido(f.comissao)) && (f.tipoVenda === undefined || tipoVendaValido(f.tipoVenda)));
    if (!validas) throw new Error("Informe percentuais entre 0% e menos de 100%.");
    const alteracoes = alteracoesPremissas(premissas, novas);
    if (!alteracoes.length) return 0;
    await gravarConferido(DOMINIO_PREMISSAS, novas);
    setPremissas(novas);
    await Promise.all(alteracoes.map((a) => registrarAuditoria({ modulo: "Premissas Precificação", ...a, motivo: "Alteração de premissa" })));
    return alteracoes.length;
  }, [premissas, gravarConferido, registrarAuditoria]);

  const linhasBom = useCallback((produto: string): ItemAdicionado[] => (bomEditado[produto] ?? bomBruto(produto)).map((l) => ({ item: l.item, tipo: l.tipo, quantidade: l.quantidade, unidade: l.unidade, custoUnitario: l.custoUnitario, custoTotal: l.custoTotal })), [bomEditado]);

  const propagarEstruturas = useCallback(async (estruturas: Record<string, ItemAdicionado[]>, arquivo: string, resumo: string, novos: Produto[] = []) => {
    const state = { ...bomEditado, ...estruturas };
    await gravarConferido("bom", state);
    setBomEditado(state);
    if (novos.length) {
      const chegando = new Set(novos.map((p) => p.codigo.toUpperCase()));
      const extras = [...produtosExtras.current.filter((p) => !chegando.has(p.codigo.toUpperCase())), ...novos];
      await gravarConferido("products", extras);
      produtosExtras.current = extras;
      setCatalogo(definirProdutosExtras(extras));
      setCentroCustos((cc) => ({ ...cc, roteiro: [...cc.roteiro, ...roteiroDosNovos(novos, cc.roteiro)] }));
      registrarAuditoria({ modulo: "Produtos", registro: arquivo, campo: "Cadastro por Bases/Fontes", valorAnterior: "—", valorNovo: `${novos.length} produtos novos: ${novos.map((p) => p.codigo).join(", ")}`.slice(0, 900), motivo: "Arquivo enviado em Bases/Fontes" });
    }
    registrarAuditoria({ modulo: "Estruturas / BOM", registro: arquivo, campo: "Propagação de Bases/Fontes", valorAnterior: "Estruturas anteriores", valorNovo: resumo, motivo: "Arquivo enviado em Bases/Fontes" });
  }, [bomEditado, gravarConferido, registrarAuditoria]);
  const propagarInsumos = useCallback(async (entradas: InsumoEntrada[], arquivo: string) => {
    let atualizados = 0;
    let novos = 0;
    const mapa = new Map(listaInsumos.map((i) => [i.codigo.toUpperCase(), i]));
    entradas.forEach((e) => {
      if (mapa.has(e.codigo.toUpperCase())) atualizados += 1; else novos += 1;
      mapa.set(e.codigo.toUpperCase(), montarInsumo(e));
    });
    const lista = Array.from(mapa.values());
    await gravarConferido("materials", lista);
    setListaInsumos(lista);
    registrarAuditoria({ modulo: "Insumos", registro: arquivo, campo: "Propagação de Bases/Fontes", valorAnterior: "Base anterior", valorNovo: `${atualizados} atualizados; ${novos} novos`, motivo: "Arquivo enviado em Bases/Fontes" });
    return { atualizados, novos };
  }, [listaInsumos, gravarConferido, registrarAuditoria]);
  const replicarMargemFamilia = useCallback(async (familia: string, valor?: number) => {
    if (!loaded.current || !userId) throw new Error("Entre na sua conta e aguarde o carregamento dos dados.");
    const nomes = new Map(catalogo.map((p) => [p.codigo, p.full]));
    const mudancas = margensParaReplicar({
      produtos: catalogo.map((p) => ({ codigo: p.codigo, familia: categoriaDoProduto(p.full) })),
      familia,
      margemFamilia: valor ?? margemDaFamilia(premissas, familia),
      margemAtual: (codigo) => margemProduto(nomes.get(codigo) ?? codigo),
    });
    if (!mudancas.length) return 0;
    const dominios = mudancas.map((m) => `margin:${m.codigo}`);
    revisaoLocal.current += 1;
    dominios.forEach((d) => dominiosEmGravacao.current.add(d));
    setGravacao({ estado: "salvando" });
    try {
      const { error } = await supabase.from("system_state").upsert(mudancas.map((m) => ({ domain: `margin:${m.codigo}`, payload: { margin: m.para }, updated_by: userId })));
      if (error) throw error;
      const lidas: { domain: string; payload: unknown }[] = [];
      for (let i = 0; i < dominios.length; i += 100) {
        const { data, error: leituraErro } = await supabase.from("system_state").select("domain,payload").in("domain", dominios.slice(i, i + 100));
        if (leituraErro) throw leituraErro;
        lidas.push(...(data ?? []));
      }
      const margensLidas = lerMargens(lidas);
      if (mudancas.some((m) => margensLidas[m.codigo] !== m.para)) throw new Error("Leitura de conferência diferente do que foi gravado.");
      setMargens((prev) => ({ ...prev, ...margensLidas }));
      const pct = (v: number) => `${Math.round(v * 1e4) / 100}%`;
      const logs = mudancas.map((m) => ({ modulo: "Precificação", registro: nomes.get(m.codigo) ?? m.codigo, campo: "Margem de lucro", valorAnterior: pct(m.de), valorNovo: pct(m.para), motivo: `Margem da família ${familia} replicada para os produtos` }));
      const agora = new Date().toISOString();
      setAuditoria((prev) => [...logs.map((l) => ({ id: crypto.randomUUID(), data: agora, usuario, origem: "Sistema compartilhado" as const, ...l })), ...prev]);
      const { error: logErro } = await supabase.from("audit_log").insert(logs.map((l) => ({ user_id: userId, user_email: usuario, module: l.modulo, record_label: l.registro, field_name: l.campo, previous_value: l.valorAnterior, new_value: l.valorNovo, reason: l.motivo })));
      if (logErro) throw logErro;
      setGravacao({ estado: "salvo", em: new Date().toISOString() });
      return mudancas.length;
    } catch {
      const mensagem = "Não foi possível replicar a margem. Verifique sua conexão e seu acesso de gerente ou administrador.";
      setGravacao({ estado: "erro", mensagem });
      throw new Error(mensagem);
    } finally {
      dominios.forEach((d) => dominiosEmGravacao.current.delete(d));
    }
  }, [userId, usuario, catalogo, premissas, margemProduto]);
  const replicarDescontoFamilia = useCallback(async (familia: string, valor?: number) => {
    if (!loaded.current || !userId) throw new Error("Entre na sua conta e aguarde o carregamento dos dados.");
    const nomes = new Map(catalogo.map((p) => [p.codigo, p.full]));
    const produtosFamilia = catalogo.map((p) => ({ codigo: p.codigo, familia: categoriaDoProduto(p.full) }));
    const tetoAtual = (codigo: string) => tetoDoProduto(codigo, tetos);
    const mudancas = tetosParaReplicar({
      produtos: produtosFamilia,
      familia,
      tetoFamilia: valor ?? descontoDaFamilia(premissas, familia) ?? tetoMaisFrequente(produtosFamilia.filter((p) => p.familia === familia).map((p) => tetoAtual(p.codigo))),
      tetoAtual,
    });
    if (!mudancas.length) return 0;
    const dominios = mudancas.map((m) => `discount:${m.codigo}`);
    revisaoLocal.current += 1;
    dominios.forEach((d) => dominiosEmGravacao.current.add(d));
    setGravacao({ estado: "salvando" });
    try {
      const { error } = await supabase.from("system_state").upsert(mudancas.map((m) => ({ domain: `discount:${m.codigo}`, payload: { cap: m.para }, updated_by: userId })));
      if (error) throw error;
      const lidas: { domain: string; payload: unknown }[] = [];
      for (let i = 0; i < dominios.length; i += 100) {
        const { data, error: leituraErro } = await supabase.from("system_state").select("domain,payload").in("domain", dominios.slice(i, i + 100));
        if (leituraErro) throw leituraErro;
        lidas.push(...(data ?? []));
      }
      const tetosLidos = lerTetos(lidas);
      if (mudancas.some((m) => tetosLidos[m.codigo] !== m.para)) throw new Error("Leitura de conferência diferente do que foi gravado.");
      setTetos((prev) => ({ ...prev, ...tetosLidos }));
      const pct = (v: number) => `${Math.round(v * 1e4) / 100}%`;
      const logs = mudancas.map((m) => ({ modulo: "Precificação", registro: nomes.get(m.codigo) ?? m.codigo, campo: "Teto de desconto", valorAnterior: pct(m.de), valorNovo: pct(m.para), motivo: `Desconto da família ${familia} replicado para os produtos` }));
      const agora = new Date().toISOString();
      setAuditoria((prev) => [...logs.map((l) => ({ id: crypto.randomUUID(), data: agora, usuario, origem: "Sistema compartilhado" as const, ...l })), ...prev]);
      const { error: logErro } = await supabase.from("audit_log").insert(logs.map((l) => ({ user_id: userId, user_email: usuario, module: l.modulo, record_label: l.registro, field_name: l.campo, previous_value: l.valorAnterior, new_value: l.valorNovo, reason: l.motivo })));
      if (logErro) throw logErro;
      setGravacao({ estado: "salvo", em: new Date().toISOString() });
      return mudancas.length;
    } catch {
      const mensagem = "Não foi possível replicar o desconto. Verifique sua conexão e seu acesso de gerente ou administrador.";
      setGravacao({ estado: "erro", mensagem });
      throw new Error(mensagem);
    } finally {
      dominios.forEach((d) => dominiosEmGravacao.current.delete(d));
    }
  }, [userId, usuario, catalogo, tetos, premissas]);
  const propagarMargensDescontos = useCallback(async (linhas: LinhaMargemDesconto[], arquivo: string) => {
    if (!loaded.current || !userId) throw new Error("Entre na sua conta e aguarde o carregamento dos dados.");
    const { gravar, resumo } = montarMargensDescontos({
      linhas, codigos: catalogo.map((p) => p.codigo), margens, tetos,
      margemDaFamilia: (codigo) => margemDaFamilia(premissas, categoriaDoProduto(catalogo.find((p) => p.codigo === codigo)?.full ?? codigo)),
    });
    const nomes = new Map(catalogo.map((p) => [p.codigo, p.full]));
    const tiposNovos = montarTiposVenda({
      linhas,
      produtos: catalogo.map((p) => ({ codigo: p.codigo, familia: categoriaDoProduto(p.full) })),
      atual: (codigo) => cenarioSugerido(nomes.get(codigo) ?? codigo),
    });
    resumo.tipos = tiposNovos.alteracoes.length;
    resumo.tiposPelaFamilia = tiposNovos.pelaFamilia;
    if (tiposNovos.alteracoes.length) {
      await gravarConferido("saleTypes", tiposNovos.tipos);
      setBases(definirBasesVivas({ tiposVenda: tiposNovos.tipos }));
      const logsTipo = tiposNovos.alteracoes.map((a) => ({
        modulo: "Produtos", registro: nomes.get(a.codigo) ?? a.codigo, campo: "Tipo de venda", valorAnterior: nomeTipoVenda(a.de), valorNovo: nomeTipoVenda(a.para),
        motivo: `Propagação de Bases/Fontes: ${arquivo}${a.pelaFamilia ? " (tipo mais frequente da família)" : ""}`,
      }));
      const agora = new Date().toISOString();
      setAuditoria((prev) => [...logsTipo.map((l) => ({ id: crypto.randomUUID(), data: agora, usuario, origem: "Sistema compartilhado" as const, ...l })), ...prev]);
      await supabase.from("audit_log").insert(logsTipo.map((l) => ({ user_id: userId, user_email: usuario, module: l.modulo, record_label: l.registro, field_name: l.campo, previous_value: l.valorAnterior, new_value: l.valorNovo, reason: l.motivo })));
    }
    const novosPrecosPericles = montarPrecosPericles(linhas, catalogo.map((p) => p.codigo));
    if (novosPrecosPericles) {
      const codigosPrecos = new Set([...Object.keys(precosPericles), ...Object.keys(novosPrecosPericles)]);
      resumo.precosPericles = [...codigosPrecos].filter((codigo) => precosPericles[codigo] !== novosPrecosPericles[codigo]).length;
      if (canonico(precosPericles) !== canonico(novosPrecosPericles)) {
        await gravarConferido("periclesPrices", novosPrecosPericles);
        setPrecosPericles(novosPrecosPericles);
        await registrarAuditoria({
          modulo: "Produtos",
          registro: arquivo,
          campo: "P. Pericles",
          valorAnterior: `${Object.keys(precosPericles).length} preços na base anterior`,
          valorNovo: `${Object.keys(novosPrecosPericles).length} preços de ValorFinal`,
          motivo: "Propagação de Bases/Fontes: Margens e descontos",
        });
      }
    }
    if (!gravar.length) return resumo;
    const linhasEstado = gravar.flatMap((g) => [
      ...(g.margem !== undefined ? [{ domain: `margin:${g.codigo}`, payload: { margin: g.margem }, updated_by: userId }] : []),
      ...(g.teto !== undefined ? [{ domain: `discount:${g.codigo}`, payload: { cap: g.teto }, updated_by: userId }] : []),
    ]);
    const dominios = linhasEstado.map((l) => l.domain);
    revisaoLocal.current += 1;
    dominios.forEach((d) => dominiosEmGravacao.current.add(d));
    setGravacao({ estado: "salvando" });
    try {
      const { error } = await supabase.from("system_state").upsert(linhasEstado);
      if (error) throw error;
      const lidas: { domain: string; payload: unknown }[] = [];
      for (let i = 0; i < dominios.length; i += 100) {
        const { data, error: leituraErro } = await supabase.from("system_state").select("domain,payload").in("domain", dominios.slice(i, i + 100));
        if (leituraErro) throw leituraErro;
        lidas.push(...(data ?? []));
      }
      const margensLidas = lerMargens(lidas);
      const tetosLidos = lerTetos(lidas);
      if (gravar.some((g) => (g.margem !== undefined && margensLidas[g.codigo] !== g.margem) || (g.teto !== undefined && tetosLidos[g.codigo] !== g.teto))) throw new Error("Leitura de conferência diferente do que foi gravado.");
      setMargens((prev) => ({ ...prev, ...margensLidas }));
      setTetos((prev) => ({ ...prev, ...tetosLidos }));
      const nomeDe = new Map(catalogo.map((p) => [p.codigo, p.full]));
      const pct = (v: number) => `${Math.round(v * 1e4) / 100}%`;
      const logs = gravar.flatMap((g) => {
        const registro = nomeDe.get(g.codigo) ?? g.codigo;
        return [
          ...(g.margem !== undefined ? [{ modulo: "Precificação", registro, campo: "Margem de lucro", valorAnterior: pct(margemProduto(registro)), valorNovo: pct(g.margem), motivo: `Propagação de Bases/Fontes: ${arquivo}` }] : []),
          ...(g.teto !== undefined ? [{ modulo: "Precificação", registro, campo: "Teto de desconto", valorAnterior: pct(tetoDoProduto(registro, tetos)), valorNovo: pct(g.teto), motivo: `Propagação de Bases/Fontes: ${arquivo}` }] : []),
        ];
      });
      const agora = new Date().toISOString();
      setAuditoria((prev) => [...logs.map((l) => ({ id: crypto.randomUUID(), data: agora, usuario, origem: "Sistema compartilhado" as const, ...l })), ...prev]);
      await supabase.from("audit_log").insert(logs.map((l) => ({ user_id: userId, user_email: usuario, module: l.modulo, record_label: l.registro, field_name: l.campo, previous_value: l.valorAnterior, new_value: l.valorNovo, reason: l.motivo })));
      setGravacao({ estado: "salvo", em: new Date().toISOString() });
      return resumo;
    } catch {
      const mensagem = "Não foi possível gravar as margens e tetos. Verifique sua conexão e seu acesso de gerente ou administrador.";
      setGravacao({ estado: "erro", mensagem });
      throw new Error(mensagem);
    } finally {
      dominios.forEach((d) => dominiosEmGravacao.current.delete(d));
    }
  }, [userId, usuario, catalogo, margens, tetos, precosPericles, margemProduto, premissas, bases, gravarConferido, registrarAuditoria]);
  const setoresCalculadosVigentes = useMemo(() => setoresVigentes(baseIndustrial), [baseIndustrial]);

  const salvarBom = useCallback((produto: string, itens: ItemAdicionado[], campo: string) => {
    const state = { ...bomEditado, [produto]: itens };
    setBomEditado(state);
    void persistir("bom", state);
    registrarAuditoria({ modulo: "Estruturas / BOM", registro: produto, campo, valorAnterior: "Estrutura anterior", valorNovo: `${itens.length} componentes`, motivo: "Manutenção da estrutura" });
  }, [bomEditado, persistir, registrarAuditoria]);

  const adicionarItemBom = useCallback((produto: string, item: ItemAdicionado) => salvarBom(produto, [...itensBom(produto).map(normalizeItem), item], `Novo componente — ${item.item}`), [itensBom, salvarBom]);
  const salvarItemBom = useCallback((produto: string, indice: number, item: ItemAdicionado) => {
    const itens = itensBom(produto).map(normalizeItem);
    if (!itens[indice]) return;
    itens[indice] = item;
    salvarBom(produto, itens, `Componente editado — ${item.item}`);
  }, [itensBom, salvarBom]);
  const removerItemBom = useCallback((produto: string, indice: number) => {
    const itens = itensBom(produto).map(normalizeItem);
    if (!itens[indice]) return;
    itens.splice(indice, 1);
    salvarBom(produto, itens, "Componente removido");
  }, [itensBom, salvarBom]);
  const removerItemAdicionado = useCallback((produto: string, item: string) => {
    const indice = itensBom(produto).findIndex((i) => i.item === item);
    if (indice >= 0) removerItemBom(produto, indice);
  }, [itensBom, removerItemBom]);

  const persistirCustos = useCallback((cc: CentroCustosEditavel, guia: GuiaCdc) => {
    void persistir("costCenters", { ...cc, guia });
  }, [persistir]);
  const atualizarSetor = useCallback((indice: number, setor: Setor) => {
    const setores = centroCustos.setores.map((s, i) => i === indice ? setor : s);
    const novo = { ...centroCustos, setores };
    setCentroCustos(novo); persistirCustos(novo, guiaCdc);
    registrarAuditoria({ modulo: "Centro de Custos", registro: setor.nome, campo: "Custo por setor", valorAnterior: "Valor anterior", valorNovo: "Atualizado", motivo: "Manutenção industrial" });
  }, [centroCustos, guiaCdc, persistirCustos, registrarAuditoria]);
  const atualizarRoteiro = useCallback((indice: number, roteiro: RoteiroLinha) => {
    const novo = { ...centroCustos, roteiro: centroCustos.roteiro.map((r, i) => i === indice ? roteiro : r) };
    setCentroCustos(novo); persistirCustos(novo, guiaCdc);
    registrarAuditoria({ modulo: "Centro de Custos", registro: roteiro.produto, campo: "Roteiro", valorAnterior: "Valor anterior", valorNovo: "Atualizado", motivo: "Manutenção industrial" });
  }, [centroCustos, guiaCdc, persistirCustos, registrarAuditoria]);
  const atualizarMaoDeObra = useCallback((linha: number, setor: string, valor: number) => {
    const novo = structuredClone(guiaCdc);
    const alvo = novo.maoDeObra[linha]; if (!alvo) return;
    const antes = alvo.valores[setor];
    alvo.valores[setor] = valor; setGuiaCdc(novo); persistirCustos(centroCustos, novo);
    registrarAuditoria({ modulo: "Centro de Custos", registro: `${alvo.funcao} — ${setor}`, campo: "Rateio de mão de obra", valorAnterior: String(antes ?? "—"), valorNovo: String(valor), motivo: "Manutenção industrial" });
  }, [guiaCdc, centroCustos, persistirCustos, registrarAuditoria]);

  const registrarVersao = useCallback((v: Omit<VersaoPreco, "id" | "data" | "origem">) => {
    if (!userId) return;
    const local: VersaoPreco = { ...v, id: crypto.randomUUID(), data: new Date().toISOString(), origem: "Sistema compartilhado" };
    setHistorico((prev) => [local, ...prev]);
    void supabase.from("price_simulations").insert({ user_id: userId, product: v.produto, scenario: v.cenario, cost: v.custo, margin: v.margem, price: v.preco, calculation: { source: "pricing-cockpit", ...(v.desconto !== undefined ? { discount: v.desconto, basePrice: v.precoOriginal, quantity: v.quantidade } : {}) }, status: v.status });
  }, [userId]);

  const value = useMemo<Ctx>(() => ({
    planilhaDespesas, propagarPlanilhaDespesas,
    tetoDescontoProduto, salvarTetoDesconto, margemProduto, salvarMargemProduto, premissas, premissasProduto, cenarioProduto, salvarPremissas, demonstrativo, importarDemonstrativo, atualizarDespesa,
    metodoDespesas, definirMetodoDespesas, despesasPercentual, comparativoDespesas,
    listaInsumos, salvarInsumo, importarInsumos, itensBom, itensBomExplodidos, adicionarItemBom,
    salvarItemBom, removerItemBom, removerItemAdicionado, centroCustos, guiaCdc,
    baseIndustrial, setoresCalculados: setoresCalculadosVigentes, atualizarSetor, atualizarRoteiro, atualizarMaoDeObra,
    auditoria, registrarAuditoria, historico, registrarVersao, usuario,
    autenticado: userId !== null, sincronizando, gravacao, recarregar, bases, propagarBase, propagarEstruturas, propagarInsumos, propagarMargensDescontos, replicarMargemFamilia, replicarDescontoFamilia, linhasBom, catalogo, precosPericles,
  }), [planilhaDespesas, propagarPlanilhaDespesas, replicarMargemFamilia, replicarDescontoFamilia, tetoDescontoProduto, salvarTetoDesconto, margemProduto, salvarMargemProduto, premissas, premissasProduto, cenarioProduto, salvarPremissas, demonstrativo, importarDemonstrativo, atualizarDespesa, metodoDespesas, definirMetodoDespesas, despesasPercentual, comparativoDespesas, listaInsumos, salvarInsumo, importarInsumos, itensBom, itensBomExplodidos, adicionarItemBom, salvarItemBom, removerItemBom, removerItemAdicionado, centroCustos, guiaCdc, baseIndustrial, setoresCalculadosVigentes, atualizarSetor, atualizarRoteiro, atualizarMaoDeObra, auditoria, registrarAuditoria, historico, registrarVersao, usuario, userId, sincronizando, gravacao, recarregar, bases, propagarBase, propagarEstruturas, propagarInsumos, propagarMargensDescontos, linhasBom, catalogo, precosPericles]);

  return <PrototypeContext.Provider value={value}>{children}</PrototypeContext.Provider>;
}

export function usePrototype(): Ctx {
  const ctx = useContext(PrototypeContext);
  if (!ctx) throw new Error("usePrototype precisa estar dentro de PrototypeProvider");
  return ctx;
}
