/**
 * Traço de concreto das tampas, em kg por m³ de concreto.
 * As quantidades da estrutura saem do volume calculado pelas dimensões do nome do produto.
 */
export const TRACO_TAMPA = [
  { item: "9900454 - AREIA RG.12463/15-10/302.26603", grupo: "AREIA", kgPorM3: 1030 },
  { item: "9900460 - BRITA ZERO - 26604", grupo: "BRITA ZERO", kgPorM3: 320 },
  { item: "9900458 - BRITA 01 - 26605", grupo: "BRITA 01", kgPorM3: 650 },
  { item: "9902291 - CIMENTO CP5.46.02.26606", grupo: "CIMENTO", kgPorM3: 330 },
] as const;

export const KG_CONCRETO_POR_M3 = TRACO_TAMPA.reduce((a, t) => a + t.kgPorM3, 0);

const mm = (v: string | undefined) => Number(v ?? 0) / 1000;

/** Volume de concreto (m³) pelas dimensões em mm do nome; desconta furos com medida informada. */
export function volumeTampa(produto: string): number | null {
  let desc = (produto.split(" - ").slice(1).join(" - ") || produto).toUpperCase();
  let furo = 0;
  let areaFuro = 0;
  const retangular = /FURO\s+(\d+)\s*X\s*(\d+)(\s*MM)?/.exec(desc);
  if (retangular) {
    areaFuro = mm(retangular[1]) * mm(retangular[2]);
    desc = desc.replace(retangular[0], "");
  }
  const circular = /DN\s*(\d+)/.exec(desc.replace(/^.*?\d+\s*X\s*\d+/, ""));
  if (circular) {
    areaFuro += Math.PI * (mm(circular[1]) / 2) ** 2;
    desc = desc.replace(circular[0], "");
  }
  const n = desc.match(/\d+/g) ?? [];
  let area: number;
  let espessura: number;
  if (desc.includes("CIRCULAR")) {
    if (n.length < 2) return null;
    area = Math.PI * (mm(n[0]) / 2) ** 2;
    espessura = mm(n[1]);
  } else {
    if (n.length < 3) return null;
    area = mm(n[0]) * mm(n[1]);
    espessura = mm(n[2]);
  }
  furo = areaFuro * espessura;
  const volume = area * espessura - furo;
  return volume > 0 ? volume : null;
}

/** Quantidade (kg) de cada material do traço para um volume de concreto. */
export function quantidadesTraco(volumeM3: number) {
  return TRACO_TAMPA.map((t) => ({ ...t, quantidade: Math.round(t.kgPorM3 * volumeM3 * 100) / 100 }));
}

/** Tampas cuja estrutura segue o traço (cadastradas pela planilha pivot_43). */
export const TAMPAS_PELO_TRACO = new Set([
  "TAMP031", "TAMP032", "TAMP038", "TAMP040", "TAMP041", "TAMP042", "TAMP043", "TAMP044",
  "TAMP045", "TAMP046", "TAMP047", "TAMP048", "TAMP049", "TAMP051", "TAMP052", "TAMP054",
  "TAMP055", "TAMP056", "TAMP057", "TAMP060", "TAMP061", "TAMP062", "TAMP065",
]);
