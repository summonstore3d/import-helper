/**
 * Bases de Logística, Salários e Impostos em vigor. Começam com os valores
 * embarcados e são trocadas quando uma base é propagada em Bases/Fontes
 * (domínios `logistics`, `salaries` e `taxes` do estado compartilhado).
 *
 * Só o PrototypeProvider chama `definirBasesVivas`, no navegador; o motor de
 * preço lê sempre por `basesVivas()`, nunca pelos JSON diretamente.
 */
import { impostos, logistica, salarios, type Impostos, type Logistica, type Salarios } from "./index";

export type BasesVivas = { logistica: Logistica; salarios: Salarios; impostos: Impostos };

const iniciais: BasesVivas = { logistica, salarios, impostos };
let atual: BasesVivas = iniciais;

export const basesVivas = (): BasesVivas => atual;
export const basesIniciais = (): BasesVivas => iniciais;

export function definirBasesVivas(parcial: Partial<BasesVivas>): BasesVivas {
  atual = { ...atual, ...parcial };
  return atual;
}
