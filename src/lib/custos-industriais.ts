/**
 * Cadeia de custo industrial recalculada a partir dos dados editáveis
 * (mesma lógica das abas "Guia - CDC" e "Centro de Custos" da planilha):
 *
 *   Mão de obra do setor  = colaboradores rateados no setor × salário médio MOD
 *   $ Mês                 = Mão de obra
 *   $/Hora ideal          = ($ Mês + Acabamento + Transporte interno + $/Hora ponte) ÷ Horas disponíveis
 *   $/Hora real           = $/Hora ideal ÷ Eficiência
 *   $/Hora do produto     = setor "Chão" → média de Tampa, Anéis e Galerias; demais → $/Hora real do setor
 */
import type { GuiaCdc, RoteiroLinha, Setor } from "@/data";
import { basesVivas } from "@/data/bases-vivas";
import { isNum } from "./format";
import { r2 } from "./arredondar";

export type BaseIndustrial = {
  setores: Setor[];
  roteiro: RoteiroLinha[];
  guia: GuiaCdc;
  /** Custo de produção da pintura por peça pintada (Premissas Precificação); ausente ou zero mantém 0,16 h × $/h da Pintura. */
  custoPintura?: number;
};

/** Salário médio da MOD na base de Salários em vigor. */
export const salarioMedioMod = (): number =>
  basesVivas().salarios.categorias.find((c) => c.categoria === "MOD")?.salarioMedio ?? 0;

/** Coluna do rateio de mão de obra que alimenta cada setor do Centro de Custos. */
const COLUNA_MAO_DE_OBRA: Record<string, string | null> = {
  Central: "Mistura",
  Pintura: null, // a coluna Pintura não faz parte do rateio importado; mantém o valor do setor
  Robô: "Robô",
  Manual: "Galeria/Gradil",
};

/**
 * Manutenção de máquinas não é mais rateada por setor: entra apenas no % de
 * despesas (conta real do DRE), para não contar o mesmo custo duas vezes.
 */
const SETORES_CHAO = ["Tampa", "Anéis", "Galerias"];
const num = (v: unknown) => (isNum(v) ? v : 0);

export function colaboradoresPorSetor(guia: GuiaCdc): Record<string, number> {
  const total: Record<string, number> = {};
  for (const f of guia.maoDeObra) {
    if (f.funcao.trim().toLowerCase().startsWith("total")) continue;
    for (const [setor, v] of Object.entries(f.valores)) total[setor] = (total[setor] ?? 0) + num(v);
  }
  return total;
}


export function setoresCalculados(base: BaseIndustrial, salario = salarioMedioMod()): Setor[] {
  const pessoas = colaboradoresPorSetor(base.guia);
  return base.setores.map((s) => {
    const coluna = s.nome in COLUNA_MAO_DE_OBRA ? COLUNA_MAO_DE_OBRA[s.nome] : s.nome;
    const maoDeObra =
      coluna && pessoas[coluna] !== undefined ? r2(r2(pessoas[coluna]) * r2(salario)) : s.maoDeObra;
    // Manutenção de máquinas entra apenas no % de despesas (número real do DRE).
    const manutencao = 0;
    const valido = isNum(maoDeObra);
    const mesTotal = valido ? num(maoDeObra) : "#REF!";
    const horas = num(s.horasDisponiveis);
    const eficiencia = num(s.eficienciaPerdida);
    const numerador = valido
      ? num(mesTotal) + num(s.acabamento) + num(s.transporteInterno) + num(s.horaPonte)
      : null;
    // Cada etapa em duas casas (regra do dono).
    const horaIdeal = numerador !== null && horas > 0 ? r2(r2(numerador) / r2(horas)) : "#REF!";
    const horaReal = isNum(horaIdeal) && eficiencia > 0 ? r2(horaIdeal / r2(eficiencia)) : "#REF!";
    return { ...s, maoDeObra, manutencao, mesTotal, horaIdeal, horaReal } as Setor;
  });
}

export function taxaHora(setores: Setor[], nome: string): number | null {
  const s = setores.find((x) => x.nome === nome);
  return s && isNum(s.horaReal) ? r2(s.horaReal) : null;
}

/** $/Hora usada pelo roteiro do produto. */
export function taxaDoSetor(setores: Setor[], setor: string | null): number | null {
  if (!setor) return null;
  if (setor === "Chão") {
    const taxas = SETORES_CHAO.map((n) => taxaHora(setores, n));
    if (taxas.some((t) => t === null)) return null;
    return r2((taxas as number[]).reduce((a, b) => a + b, 0) / taxas.length);
  }
  return taxaHora(setores, setor);
}

/** Central: (kg ÷ 15 kg/s ÷ 3600) × $/Hora real da Central. */
export function custoCentral(kg: number | null, setores: Setor[]): number | null {
  const taxa = taxaHora(setores, "Central");
  if (!isNum(kg) || taxa === null) return null;
  return r2((r2(kg) / 15 / 3600) * taxa);
}

/** Pintura: 0,16 h × $/Hora real da Pintura, para produtos impermeabilizados. */
export const HORAS_PINTURA = 0.16;
