/**
 * Volume aproximado de concreto de um produto, a partir da estrutura explodida:
 * massa do concreto = agregados + cimento + água (fator água/cimento × cimento);
 * volume = massa ÷ densidade do concreto adensado. Aço, anéis e espaçadores não entram.
 */
import { r2 } from "./arredondar";

type Linha = { item: string; quantidade: number | null; unidade?: string | null | undefined };

const norm = (t: string) => t.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const ehCimento = (item: string) => norm(item).includes("CIMENTO");
const ehAgregado = (item: string) => /AREIA|BRITA|PEDRISCO|PO DE PEDRA/.test(norm(item));

export type VolumeConcreto = { cimentoKg: number; agregadosKg: number; aguaKg: number; massaKg: number; volumeM3: number };

/** Devolve null quando falta premissa (fator ou densidade em zero) ou a estrutura não tem cimento em kg. */
export function volumeConcreto(linhas: Linha[], fatorAguaCimento: number, densidadeConcreto: number): VolumeConcreto | null {
  if (!(fatorAguaCimento > 0) || !(densidadeConcreto > 0)) return null;
  let cimentoKg = 0;
  let agregadosKg = 0;
  for (const l of linhas) {
    if (norm(l.unidade ?? "") !== "KG" || l.quantidade === null || !Number.isFinite(l.quantidade)) continue;
    if (ehCimento(l.item)) cimentoKg += r2(l.quantidade);
    else if (ehAgregado(l.item)) agregadosKg += r2(l.quantidade);
  }
  if (!(cimentoKg > 0)) return null;
  cimentoKg = r2(cimentoKg);
  agregadosKg = r2(agregadosKg);
  // Cada parcela em duas casas antes da etapa seguinte (regra do dono).
  const aguaKg = r2(cimentoKg * r2(fatorAguaCimento));
  const massaKg = r2(cimentoKg + agregadosKg + aguaKg);
  return { cimentoKg, agregadosKg, aguaKg, massaKg, volumeM3: r2(massaKg / r2(densidadeConcreto)) };
}
