/**
 * Propagação de Bases/Fontes: lê a planilha enviada e devolve os dados que
 * substituem a base correspondente. Tudo aqui é puro (matrizes de células);
 * a gravação fica no PrototypeProvider e a tela em src/routes/fontes.tsx.
 */
import type { Impostos, Insumo, Logistica, Produto, RoteiroLinha, Salarios } from "@/data";
import type { LinhaBom } from "./explosao-bom";

export type Planilha = { nome: string; linhas: unknown[][] };

const norm = (v: unknown): string =>
  typeof v === "string"
    ? v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "")
    : "";
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const texto = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

/** Primeiro número da linha depois da coluna indicada. */
function numeroApos(linha: unknown[], coluna: number): number | null {
  for (let c = coluna + 1; c < linha.length; c += 1) {
    const n = num(linha[c]);
    if (n !== null) return n;
  }
  return null;
}

function achar(linhas: unknown[][], teste: (n: string) => boolean): { l: number; c: number } | null {
  for (let l = 0; l < linhas.length; l += 1) {
    const linha = linhas[l] ?? [];
    for (let c = 0; c < linha.length; c += 1) if (teste(norm(linha[c]))) return { l, c };
  }
  return null;
}

/* ------------------------- Produtos e Estruturas ------------------------- */

export type EstruturaArquivo = {
  codigo: string;
  descricao: string;
  itens: { item: string; unidade: string | null; quantidade: number | null }[];
};

/** Exportação "Estrutura dos Produtos" do ERP: uma linha por item da estrutura. */
export function lerEstruturas(planilhas: Planilha[]): EstruturaArquivo[] | null {
  for (const { linhas } of planilhas) {
    const cab = linhas.findIndex((l) => {
      const n = l.map(norm);
      return n.includes("CODIGODOPRODUTO") && n.some((x) => x.startsWith("DESCRICAODOITEM")) && n.includes("QUANTIDADEDOITEM");
    });
    if (cab < 0) continue;
    const n = (linhas[cab] ?? []).map(norm);
    const cCod = n.indexOf("CODIGODOPRODUTO");
    const cDesc = n.indexOf("DESCRICAODOPRODUTO");
    const cItem = n.findIndex((x) => x.startsWith("DESCRICAODOITEM"));
    const cUn = n.indexOf("UNIDADEDOITEM");
    const cQtd = n.indexOf("QUANTIDADEDOITEM");
    const mapa = new Map<string, EstruturaArquivo>();
    for (const l of linhas.slice(cab + 1)) {
      const codigo = texto(l[cCod]);
      const item = texto(l[cItem]);
      if (!codigo || !item) continue;
      const p = mapa.get(codigo) ?? { codigo, descricao: cDesc >= 0 ? texto(l[cDesc]) : "", itens: [] };
      p.itens.push({ item, unidade: cUn >= 0 ? texto(l[cUn]) || null : null, quantidade: num(l[cQtd]) });
      mapa.set(codigo, p);
    }
    if (mapa.size) return [...mapa.values()];
  }
  return null;
}

const codigoDe = (rotulo: string) => (rotulo.split(" - ")[0] ?? "").trim();
const ehAnelBorracha = (item: string) => /ANEL DE BORRACHA/i.test(item);
const ehEspacador = (item: string) => /ESPACADOR/i.test(item);
const ehArmacao = (p: { codigo: string; descricao: string }) => /^ARMA[CÇ][AÃ]O/i.test(p.descricao.trim()) || /^ARM\d/i.test(p.codigo);

export type ResumoEstruturas = {
  /** Produtos do catálogo que receberam a estrutura do arquivo. */
  atualizadas: number;
  /** Produtos do arquivo que não existiam no catálogo e foram cadastrados. */
  novos: number;
  /** Itens do arquivo fora do catálogo, guardados só para servir de componente. */
  componentes: number;
  /** Itens do arquivo fora do catálogo e sem uso como componente: não entram. */
  foraDoCatalogo: number;
  /** Tampas cuja estrutura segue o traço e por isso não foram trocadas. */
  mantidasPeloTraco: number;
  /** Produtos cuja descrição no arquivo difere da cadastrada (a cadastrada fica). */
  descricoesDiferentes: number;
  /** Materiais do arquivo sem cadastro em Insumos. */
  semCadastro: string[];
};

/**
 * Monta as estruturas a gravar. O arquivo manda nas quantidades, com três
 * regras do sistema preservadas: o anel de borracha da junta elástica, o
 * espaçador já lançado quando o arquivo não traz nenhum, e as tampas pelo traço.
 */
export function montarEstruturas(entrada: {
  arquivo: EstruturaArquivo[];
  catalogo: Produto[];
  insumos: Insumo[];
  /** Linhas diretas em vigor do produto (rótulo completo). */
  atual: (produto: string) => LinhaBom[];
  tampasPeloTraco: Set<string>;
}): { bom: Record<string, LinhaBom[]>; resumo: ResumoEstruturas; novos: Produto[] } {
  const catalogo = new Map(entrada.catalogo.map((p) => [p.codigo.toUpperCase(), p]));
  // Produto do arquivo que ainda não existe entra no catálogo; armação é só componente.
  const novos: Produto[] = [];
  for (const p of entrada.arquivo) {
    const cod = p.codigo.toUpperCase();
    if (catalogo.has(cod) || !p.descricao || ehArmacao(p)) continue;
    const novo = { codigo: p.codigo, descricao: p.descricao, full: `${p.codigo} - ${p.descricao}` };
    catalogo.set(cod, novo);
    novos.push(novo);
  }
  const eraNovo = new Set(novos.map((p) => p.codigo.toUpperCase()));
  const noArquivo = new Map(entrada.arquivo.map((p) => [p.codigo.toUpperCase(), p]));
  const insumos = new Map(entrada.insumos.map((i) => [i.codigo.toUpperCase(), i]));
  const rotulo = (codigo: string, descricao: string) =>
    catalogo.get(codigo.toUpperCase())?.full ?? `${codigo} - ${descricao}`;

  const bom: Record<string, LinhaBom[]> = {};
  const semCadastro = new Set<string>();
  const resumo: ResumoEstruturas = { atualizadas: 0, novos: novos.length, componentes: 0, foraDoCatalogo: 0, mantidasPeloTraco: 0, descricoesDiferentes: 0, semCadastro: [] };

  // Fora do catálogo só interessa o que é usado como componente, direta ou indiretamente.
  const usados = new Set<string>();
  const marcar = (p: EstruturaArquivo) => {
    for (const i of p.itens) {
      const cod = codigoDe(i.item).toUpperCase();
      const filho = noArquivo.get(cod);
      if (!filho || usados.has(cod)) continue;
      usados.add(cod);
      marcar(filho);
    }
  };
  for (const p of entrada.arquivo) if (catalogo.has(p.codigo.toUpperCase())) marcar(p);

  for (const p of entrada.arquivo) {
    const cadastrado = catalogo.get(p.codigo.toUpperCase());
    if (!cadastrado && !usados.has(p.codigo.toUpperCase())) {
      resumo.foraDoCatalogo += 1;
      continue;
    }
    if (cadastrado && entrada.tampasPeloTraco.has(cadastrado.codigo)) {
      resumo.mantidasPeloTraco += 1;
      continue;
    }
    const chave = rotulo(p.codigo, p.descricao);
    const linhas: LinhaBom[] = p.itens.map((i) => {
      const cod = codigoDe(i.item).toUpperCase();
      const comoProduto = catalogo.get(cod) ?? noArquivo.get(cod);
      const insumo = insumos.get(cod);
      let item = i.item;
      let tipo = "Matéria Prima";
      if (comoProduto && cod !== p.codigo.toUpperCase()) {
        item = rotulo(comoProduto.codigo, comoProduto.descricao);
        tipo = "Produto Acabado";
      } else if (insumo) item = insumo.full;
      else semCadastro.add(i.item);
      return { item, tipo, quantidade: i.quantidade, unidade: i.unidade, custoUnitario: null, custoTotal: null };
    });
    if (cadastrado && eraNovo.has(cadastrado.codigo.toUpperCase())) {
      // Produto novo: a estrutura vem inteira do arquivo.
    } else if (cadastrado) {
      const anterior = entrada.atual(chave);
      const trazAnel = linhas.some((l) => ehAnelBorracha(l.item));
      const trazEspacador = linhas.some((l) => ehEspacador(l.item));
      for (const l of anterior) {
        if ((ehAnelBorracha(l.item) && !trazAnel) || (ehEspacador(l.item) && !trazEspacador)) {
          linhas.push({ item: l.item, tipo: l.tipo, quantidade: l.quantidade, unidade: l.unidade, custoUnitario: l.custoUnitario, custoTotal: null });
        }
      }
      resumo.atualizadas += 1;
      if (p.descricao && p.descricao !== cadastrado.descricao) resumo.descricoesDiferentes += 1;
    } else resumo.componentes += 1;
    bom[chave] = linhas;
  }
  resumo.semCadastro = [...semCadastro];
  return { bom, resumo, novos };
}

/**
 * Linha de roteiro para cada produto novo que ainda não tem uma: o setor é o mais
 * comum entre os produtos com o mesmo prefixo de código; as horas ficam em branco.
 */
export function roteiroDosNovos(novos: Produto[], roteiro: RoteiroLinha[]): RoteiroLinha[] {
  const prefixo = (rotulo: string) => (/^[A-Za-z]+/.exec(rotulo)?.[0] ?? "").toUpperCase();
  const contagem = new Map<string, Map<string, number>>();
  for (const r of roteiro) {
    if (!r.setor) continue;
    const m = contagem.get(prefixo(r.produto)) ?? new Map<string, number>();
    m.set(r.setor, (m.get(r.setor) ?? 0) + 1);
    contagem.set(prefixo(r.produto), m);
  }
  const existentes = new Set(roteiro.map((r) => r.produto));
  return novos.filter((p) => !existentes.has(p.full)).map((p) => {
    const setor = [...(contagem.get(prefixo(p.codigo)) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    return { produto: p.full, setor, horaSetor: null, horaProduto: null, central: null, horaArmacao: null, custoArmacao: null, pintura: null, custoProducao: null, kgPorProduto: null };
  });
}

export function resumoEstruturasTexto(r: ResumoEstruturas): string {
  const partes = [`${r.atualizadas} estruturas atualizadas`];
  if (r.novos) partes.push(`${r.novos} produtos novos cadastrados (sem horas de produção)`);
  if (r.componentes) partes.push(`${r.componentes} itens fora do catálogo guardados só como componente`);
  if (r.foraDoCatalogo) partes.push(`${r.foraDoCatalogo} itens fora do catálogo não cadastrados`);
  if (r.mantidasPeloTraco) partes.push(`${r.mantidasPeloTraco} tampas mantidas pelo traço`);
  if (r.descricoesDiferentes) partes.push(`${r.descricoesDiferentes} descrições diferentes do cadastro (mantida a cadastrada)`);
  if (r.semCadastro.length) partes.push(`${r.semCadastro.length} materiais sem cadastro em Insumos`);
  return `${partes.join("; ")}.`;
}

/* -------------------------------- Logística -------------------------------- */

/** Aba "Logística": blocos Fixos e Variáveis lado a lado e o km rodado no mês. */
export function lerLogistica(planilhas: Planilha[]): Logistica | null {
  for (const { linhas } of planilhas) {
    const fixo = achar(linhas, (n) => n === "FIXOS");
    const km = achar(linhas, (n) => n.startsWith("KMRODADOS"));
    if (!fixo || !km) continue;
    const cVar = (linhas[fixo.l] ?? []).findIndex((c) => norm(c) === "VARIAVEIS");
    const bloco = (coluna: number) => {
      const itens: { item: string; valor: number }[] = [];
      for (let l = fixo.l + 1; l < linhas.length; l += 1) {
        const item = texto(linhas[l]?.[coluna]);
        if (norm(item) === "TOTAL" || norm(item).startsWith("KMRODADOS")) break;
        const valor = num(linhas[l]?.[coluna + 1]);
        if (item && valor !== null) itens.push({ item, valor });
      }
      return itens;
    };
    const fixos = bloco(fixo.c);
    const variaveis = cVar >= 0 ? bloco(cVar) : [];
    const kmRodadosMes = numeroApos(linhas[km.l] ?? [], km.c);
    if (!fixos.length || !variaveis.length || kmRodadosMes === null || kmRodadosMes <= 0) continue;
    const v = (prefixo: string) => variaveis.find((x) => norm(x.item).startsWith(prefixo))?.valor ?? null;
    const diesel = v("VALORDIESEL");
    const consumo = v("CONSUMODIESEL");
    const manutencao = v("MANUTENCAO");
    if (diesel === null || consumo === null || consumo <= 0 || manutencao === null) continue;
    const totalFixos = fixos.reduce((s, f) => s + f.valor, 0);
    const totalVariaveisPorKm = diesel / consumo + manutencao / kmRodadosMes;
    return { fixos, variaveis, totalFixos, totalVariaveisPorKm, kmRodadosMes, custoTotalPorKm: totalVariaveisPorKm + totalFixos / kmRodadosMes };
  }
  return null;
}

/* -------------------------------- Salários -------------------------------- */

/** Aba "Salários": tabela Categoria / Salário Total / Colaboradores. */
export function lerSalarios(planilhas: Planilha[], observacoes: string[]): Salarios | null {
  for (const { linhas } of planilhas) {
    const cab = linhas.findIndex((l) => {
      const n = l.map(norm);
      return n.includes("CATEGORIA") && n.includes("SALARIOTOTAL") && n.includes("COLABORADORES");
    });
    if (cab < 0) continue;
    const n = (linhas[cab] ?? []).map(norm);
    const cCat = n.indexOf("CATEGORIA");
    const cTot = n.indexOf("SALARIOTOTAL");
    const cCol = n.indexOf("COLABORADORES");
    const categorias: Salarios["categorias"] = [];
    for (const l of linhas.slice(cab + 1)) {
      const categoria = texto(l[cCat]);
      const salarioTotal = num(l[cTot]);
      const colaboradores = num(l[cCol]);
      if (!categoria || salarioTotal === null || colaboradores === null) {
        if (categorias.length) break;
        continue;
      }
      categorias.push({ categoria, salarioTotal, colaboradores, salarioMedio: colaboradores > 0 ? salarioTotal / colaboradores : null });
    }
    const mod = categorias.find((c) => c.categoria.toUpperCase() === "MOD");
    if (!mod || !mod.salarioMedio || mod.salarioMedio <= 0) continue;
    return { categorias, observacoes };
  }
  return null;
}

/* -------------------------------- Impostos -------------------------------- */

const TITULOS_CENARIO: Record<string, string> = {
  VENDANORMAL: "VENDA NORMAL",
  VENDACOMBASEREDUZIDA: "VENDA COM BASE REDUZIDA",
};

/** Aba "Impostos": tabelas por tipo de venda e, quando presente, o quadro da Tonial. */
export function lerImpostos(planilhas: Planilha[], tonialAtual: Impostos["tonial"]): Impostos | null {
  for (const { linhas } of planilhas) {
    const cenarios: Impostos["cenarios"] = [];
    let atual: Impostos["cenarios"][number] | null = null;
    let colunas: { p: number; icms: number; pis: number; cofins: number; irpj: number; csll: number } | null = null;
    for (const l of linhas) {
      const n = l.map(norm);
      const titulo = n.map((x) => TITULOS_CENARIO[x]).find(Boolean);
      if (titulo) {
        atual = { nome: titulo, itens: [] };
        cenarios.push(atual);
        colunas = null;
        continue;
      }
      if (n.some((x) => x.startsWith("VENDACOMMATERIALVIATONIAL"))) {
        atual = null;
        continue;
      }
      if (!atual) continue;
      if (n.includes("ICMS") && n.includes("COFINS")) {
        colunas = { p: n.findIndex((x) => x.startsWith("PRODUTO")), icms: n.indexOf("ICMS"), pis: n.indexOf("PIS"), cofins: n.indexOf("COFINS"), irpj: n.indexOf("IRPJ"), csll: n.indexOf("CSLL") };
        continue;
      }
      if (!colunas || colunas.p < 0) continue;
      const produto = texto(l[colunas.p]).toUpperCase();
      const icms = num(l[colunas.icms]);
      if (!produto || icms === null) continue;
      const pis = num(l[colunas.pis]);
      const cofins = num(l[colunas.cofins]);
      const irpj = num(l[colunas.irpj]);
      const csll = num(l[colunas.csll]);
      const total = Math.round((icms + (pis ?? 0) + (cofins ?? 0) + (irpj ?? 0) + (csll ?? 0)) * 1e8) / 1e8;
      if (!(total >= 0 && total < 1)) return null;
      atual.itens.push({ produto, icms, pis, cofins, irpj, csll, total });
    }
    const validos = cenarios.filter((c) => c.itens.length);
    if (!validos.length) continue;

    const tonial = structuredClone(tonialAtual);
    const rotulo = (prefixo: string) => {
      const pos = achar(linhas, (x) => x.startsWith(prefixo));
      return pos ? numeroApos(linhas[pos.l] ?? [], pos.c) : null;
    };
    const fat12 = rotulo("FATURAMENTOBRUTODOSULTIMOS12MESES");
    if (fat12 !== null) {
      tonial.faturamento12m = fat12;
      tonial.faturamentoMes = rotulo("FATURAMENTODOMESATUAL") ?? tonial.faturamentoMes;
      tonial.aliquota = rotulo("ALIQUOTAREFERENTE") ?? tonial.aliquota;
      tonial.valorDeduzir = rotulo("VALORADEDUZIRREFERENTE") ?? tonial.valorDeduzir;
      tonial.tributoMes = rotulo("VALORDOTRIBUTONOMES") ?? tonial.tributoMes;
    }
    const cabFaixa = linhas.findIndex((l) => { const n = l.map(norm); return n.includes("ALIQUOTA") && n.includes("VALORADEDUZIR"); });
    if (cabFaixa >= 0) {
      const n = (linhas[cabFaixa] ?? []).map(norm);
      const cA = n.indexOf("ALIQUOTA");
      const cD = n.indexOf("VALORADEDUZIR");
      const faixas: Impostos["tonial"]["faixas"] = [];
      for (const l of linhas.slice(cabFaixa + 1)) {
        const de = num(l[cA - 2]);
        const ate = num(l[cA - 1]);
        const aliquota = num(l[cA]);
        const deduzir = num(l[cD]);
        if (de === null || ate === null || aliquota === null) {
          if (faixas.length) break;
          continue;
        }
        faixas.push({ de, ate, aliquota, deduzir: deduzir ?? 0 });
      }
      if (faixas.length) tonial.faixas = faixas;
    }
    return { cenarios: validos, tonial };
  }
  return null;
}
