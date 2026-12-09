/**
 * Bases de Logística, Salários e Impostos em vigor. Começam com os valores
 * embarcados e são trocadas quando uma base é propagada em Bases/Fontes
 * (domínios `logistics`, `salaries` e `taxes` do estado compartilhado).
 *
 * Só o PrototypeProvider chama `definirBasesVivas`, no navegador; o motor de
 * preço lê sempre por `basesVivas()`, nunca pelos JSON diretamente.
 */
import { impostos, logistica, salarios, type Impostos, type Logistica, type Salarios } from "./index";
import tipoVenda from "./tipo-venda.json";
import type { Cenario } from "@/lib/pricing";

/** `tiposVenda`: tipo de venda de cada produto, por código (domínio `saleTypes`). */
export type BasesVivas = { logistica: Logistica; salarios: Salarios; impostos: Impostos; tiposVenda: Record<string, Cenario> };

const iniciais: BasesVivas = { logistica, salarios, impostos, tiposVenda: tipoVenda as Record<string, Cenario> };
let atual: BasesVivas = iniciais;

export const basesVivas = (): BasesVivas => atual;
export const basesIniciais = (): BasesVivas => iniciais;

export function definirBasesVivas(parcial: Partial<BasesVivas>): BasesVivas {
  atual = { ...atual, ...parcial };
  return atual;
}
