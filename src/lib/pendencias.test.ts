import { describe, expect, it } from "vitest";
import { alternarPendencia, insumosTravados, lerPendencias, ordenarPendencias, type Pendencia } from "./pendencias";

const base: Pendencia[] = [
  { id: "a", titulo: "Conferir tela Q61", detalhe: "", criadaEm: "2026-12-09T10:00:00Z", criadaPor: "x", insumos: ["999966"] },
  { id: "b", titulo: "Antiga", detalhe: "", criadaEm: "2026-12-01T10:00:00Z", criadaPor: "x", resolvidaEm: "2026-12-02T10:00:00Z", resolvidaPor: "y", insumos: ["991223"] },
];

describe("pendências do Auditor", () => {
  it("trava no Propagar só os insumos de pendências abertas", () => {
    expect([...insumosTravados(base)]).toEqual(["999966"]);
    const resolvida = alternarPendencia(base, "a", "y", "2026-12-10T00:00:00Z");
    expect(insumosTravados(resolvida).size).toBe(0);
  });

  it("resolver e reabrir alterna o estado", () => {
    const resolvida = alternarPendencia(base, "a", "y", "2026-12-10T00:00:00Z");
    expect(resolvida[0]).toMatchObject({ resolvidaEm: "2026-12-10T00:00:00Z", resolvidaPor: "y" });
    const reaberta = alternarPendencia(resolvida, "a", "y", "2026-12-11T00:00:00Z");
    expect(reaberta[0]).toEqual(base[0]);
  });

  it("lista abertas antes das resolvidas e ignora registros inválidos", () => {
    expect(ordenarPendencias([...base].reverse()).map((p) => p.id)).toEqual(["a", "b"]);
    expect(lerPendencias([{ id: "", titulo: "x" }, null, { id: "c", titulo: "Ok" }])).toEqual([{ id: "c", titulo: "Ok", detalhe: "", criadaEm: "", criadaPor: "" }]);
  });
});
