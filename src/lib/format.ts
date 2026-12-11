const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
});

const brlPreciso = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

export const REF_INCONSISTENTE = "Referência inconsistente";

export function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

export function money(v: unknown): string {
  return isNum(v) ? brl.format(v) : REF_INCONSISTENTE;
}

/** Mantido por compatibilidade: também limitado a duas casas. */
export function moneyPreciso(v: unknown): string {
  return isNum(v) ? brlPreciso.format(v) : REF_INCONSISTENTE;
}

/** Percentual com no máximo duas casas (regra do dono), mesmo que o chamador peça mais. */
export function pct(v: unknown, casas = 2): string {
  if (!isNum(v)) return REF_INCONSISTENTE;
  const dec = Math.min(2, Math.max(0, casas));
  return `${new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  }).format(v * 100)}%`;
}

export function qtd(v: unknown): string {
  return isNum(v) ? numero.format(v) : REF_INCONSISTENTE;
}

export function dataBR(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR");
}

export function dataHoraBR(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}
