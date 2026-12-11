import { describe, expect, it } from "vitest";
import { podeEditar, podeVer } from "./acesso";

describe("permissões por função", () => {
  it("visualizar não depende da permissão de editar", () => {
    const visualizar = new Set(["/premissas"]);
    expect(podeVer("vendedor", visualizar, "/premissas")).toBe(true);
    expect(podeEditar("vendedor", new Set(), "/premissas")).toBe(false);
  });

  it("editar exige uma permissão explícita na função", () => {
    expect(podeEditar("gerente", new Set(["/premissas"]), "/premissas")).toBe(true);
    expect(podeEditar("gerente", new Set(["/premissas"]), "/bom")).toBe(false);
    expect(podeEditar(null, new Set(["/premissas"]), "/premissas")).toBe(false);
  });

  it("administrador nunca perde o acesso à configuração de níveis", () => {
    expect(podeVer("admin", new Set(), "/acessos")).toBe(true);
    expect(podeEditar("admin", new Set(), "/acessos")).toBe(true);
    expect(podeEditar("gerente", new Set(), "/acessos")).toBe(false);
  });
});
