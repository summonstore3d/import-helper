/**
 * Pendências do Auditor: pontos a conferir por uma pessoa, guardados no domínio
 * `auditor:pendencias`. Não entram no relatório nem no status — são lembretes.
 */
export type Pendencia = {
  id: string;
  titulo: string;
  detalhe: string;
  criadaEm: string;
  criadaPor: string;
  resolvidaEm?: string;
  resolvidaPor?: string;
  /** Códigos de insumos cujo custo fica travado no Propagar enquanto a pendência está aberta. */
  insumos?: string[];
};

export const DOMINIO_PENDENCIAS = "auditor:pendencias";
export const aberta = (p: Pendencia) => !p.resolvidaEm;

const texto = (v: unknown) => (typeof v === "string" ? v : "");

export function lerPendencias(payload: unknown): Pendencia[] {
  if (!Array.isArray(payload)) return [];
  const lista: Pendencia[] = [];
  for (const bruto of payload) {
    if (!bruto || typeof bruto !== "object") continue;
    const b = bruto as Record<string, unknown>;
    if (!texto(b["id"]) || !texto(b["titulo"])) continue;
    const p: Pendencia = { id: texto(b["id"]), titulo: texto(b["titulo"]), detalhe: texto(b["detalhe"]), criadaEm: texto(b["criadaEm"]), criadaPor: texto(b["criadaPor"]) };
    if (texto(b["resolvidaEm"])) { p.resolvidaEm = texto(b["resolvidaEm"]); p.resolvidaPor = texto(b["resolvidaPor"]); }
    const insumos = Array.isArray(b["insumos"]) ? b["insumos"].filter((c): c is string => typeof c === "string" && !!c) : [];
    if (insumos.length) p.insumos = insumos;
    lista.push(p);
  }
  return lista;
}

/** Abertas primeiro (mais novas no topo), depois as resolvidas. */
export function ordenarPendencias(lista: Pendencia[]): Pendencia[] {
  return [...lista].sort((a, b) => Number(!aberta(a)) - Number(!aberta(b)) || b.criadaEm.localeCompare(a.criadaEm));
}

export function alternarPendencia(lista: Pendencia[], id: string, por: string, em: string): Pendencia[] {
  return lista.map((p) => {
    if (p.id !== id) return p;
    if (aberta(p)) return { ...p, resolvidaEm: em, resolvidaPor: por };
    const { resolvidaEm: _e, resolvidaPor: _p, ...reaberta } = p;
    return reaberta;
  });
}

/** Códigos de insumos (maiúsculos) com pendência aberta: o Propagar não troca o custo deles. */
export function insumosTravados(lista: Pendencia[]): Set<string> {
  return new Set(lista.filter(aberta).flatMap((p) => p.insumos ?? []).map((c) => c.toUpperCase()));
}
