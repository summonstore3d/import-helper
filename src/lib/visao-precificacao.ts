import type { Nivel } from "@/lib/acesso";

export function mostraDetalhesPrecificacao(nivel: Nivel | null, visaoVendedor: boolean) {
  return nivel === "gerente" || (nivel === "admin" && !visaoVendedor);
}

/** A composição sem custos fica visível na visão do vendedor, inclusive na simulação pelo admin. */
export function mostraMateriaisVendedor(nivel: Nivel | null, visaoVendedor: boolean) {
  return !mostraDetalhesPrecificacao(nivel, visaoVendedor);
}