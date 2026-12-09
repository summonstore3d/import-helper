/** Bases/Fontes: arquivos de origem guardados por base de dados do sistema. */

export const BUCKET_FONTES = "bases-fontes";

/** Tamanho máximo por arquivo (igual ao limite do armazenamento). */
export const TAMANHO_MAXIMO_FONTE = 50 * 1024 * 1024;

export const CATEGORIAS_FONTE = [
  { id: "produtos", nome: "Produtos", descricao: "Cadastro de produtos, códigos e famílias." },
  { id: "estruturas", nome: "Estruturas", descricao: "Listas de materiais (BOM), armação e roteiros." },
  { id: "insumos", nome: "Matéria-prima e Insumos", descricao: "Custos unitários de matéria-prima e insumos." },
  { id: "despesas", nome: "Despesas", descricao: "DRE mensal e demonstrativos de despesas." },
  { id: "logistica", nome: "Logística", descricao: "Frota, fretes e custos de entrega." },
  { id: "salarios", nome: "Salários", descricao: "Folha de mão de obra direta e indireta." },
  { id: "impostos", nome: "Impostos", descricao: "Alíquotas e regras por tipo de venda." },
  { id: "margens_descontos", nome: "Margens e descontos", descricao: "Planilhas de margens e tetos de desconto por produto." },
] as const;

export type CategoriaFonte = (typeof CATEGORIAS_FONTE)[number]["id"];

/** Agrupamento visual; IDs antigos continuam válidos para preservar o arquivo histórico. */
export const BASES_FONTE = [
  { id: "produtos", nome: "Produtos e Estruturas", descricao: "Base única de produtos e suas listas de materiais (BOM).", categorias: ["produtos", "estruturas"] },
  ...CATEGORIAS_FONTE.filter((c) => c.id !== "produtos" && c.id !== "estruturas" && c.id !== "salarios" && c.id !== "logistica").map((c) => ({ ...c, categorias: [c.id] })),
] satisfies { id: CategoriaFonte; nome: string; descricao: string; categorias: CategoriaFonte[] }[];

/** Nome seguro para o armazenamento: sem acentos, espaços ou símbolos. */
export function nomeSeguro(nome: string): string {
  const limpo = nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[_.]+|_+$/g, "");
  return (limpo || "arquivo").slice(-120);
}

/** Cada envio ganha um caminho próprio, então um arquivo nunca substitui outro. */
export function caminhoFonte(categoria: CategoriaFonte, nome: string, id: string): string {
  return `${categoria}/${id}-${nomeSeguro(nome)}`;
}

/** Devolve a mensagem de erro, ou null quando o arquivo pode ser enviado. */
export function validarFonte(arquivo: { name: string; size: number }): string | null {
  if (arquivo.size <= 0) return `"${arquivo.name}" está vazio.`;
  if (arquivo.size > TAMANHO_MAXIMO_FONTE) return `"${arquivo.name}" passa de 50 MB.`;
  return null;
}

export function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}
