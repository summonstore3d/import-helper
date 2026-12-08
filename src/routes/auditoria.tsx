import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { dataHoraBR } from "@/lib/format";
import { usePrototype } from "@/state/prototype";
import { KPI, PageHeader, Panel, Td, Th } from "@/components/ui-kit";

export const Route = createFileRoute("/auditoria")({
  head: () => ({
    meta: [
      { title: "Auditoria — Rastro de Alterações" },
      {
        name: "description",
        content:
          "Registro de quem alterou o quê na precificação: módulo, campo, valor anterior, valor novo, motivo e data.",
      },
      { property: "og:title", content: "Auditoria — Rastro de Alterações" },
      {
        property: "og:description",
        content: "Governança sobre custos e preços: nada muda sem deixar rastro.",
      },
    ],
  }),
  component: Auditoria,
});

function Auditoria() {
  const { auditoria } = usePrototype();
  const [modulo, setModulo] = useState("TODOS");
  const modulos = Array.from(new Set(auditoria.map((a) => a.modulo)));
  const linhas = auditoria.filter((a) => modulo === "TODOS" || a.modulo === modulo);
  const usuarios = new Set(auditoria.map((a) => a.usuario)).size;

  return (
    <>
      <PageHeader
        titulo="Auditoria" fonte="Registros gravados automaticamente pelo sistema a cada alteração de cadastro, parâmetro ou usuário."
        descricao="Toda alteração de custo, estrutura ou parâmetro fica registrada com autor, data e motivo. É o controle que uma planilha compartilhada não consegue oferecer."
        acoes={
          <select
            value={modulo}
            onChange={(e) => setModulo(e.target.value)}
            className="h-9 rounded-sm border border-input bg-background px-2 text-sm outline-none focus:border-ring"
          >
            <option value="TODOS">Todos os módulos</option>
            {modulos.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KPI rotulo="Eventos registrados" fonte="Total de registros da trilha de auditoria." valor={String(auditoria.length)} />
        <KPI rotulo="Módulos monitorados" fonte="Telas diferentes que aparecem nos registros." valor={String(modulos.length)} />
        <KPI
          rotulo="Usuários com alterações" fonte="Pessoas diferentes que aparecem como autoras nos registros."
          valor={String(usuarios)}
          detalhe="Registros persistidos no sistema"
          destaque
        />
      </div>

      <Panel className="mt-4" titulo="Trilha de auditoria" fonte="Uma linha por alteração, gravada no momento em que ela foi salva." bodyClassName="p-0">
        <div className="max-h-[60vh] overflow-auto">
          <table className="w-full">
            <thead>
              <tr>
                <Th fonte="Momento da gravação.">Data / hora</Th>
                <Th fonte="Conta que estava conectada ao fazer a alteração.">Usuário</Th>
                <Th>Módulo</Th>
                <Th>Registro</Th>
                <Th>Campo</Th>
                <Th fonte="Valor antes da alteração.">De</Th>
                <Th fonte="Valor depois da alteração.">Para</Th>
                <Th>Motivo</Th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((a) => (
                <tr key={a.id} className="odd:bg-secondary/30">
                  <Td className="whitespace-nowrap text-xs">{dataHoraBR(a.data)}</Td>
                  <Td className="text-xs font-semibold">{a.usuario}</Td>
                  <Td className="text-xs">{a.modulo}</Td>
                  <Td className="max-w-[16rem] truncate text-xs">{a.registro}</Td>
                  <Td className="max-w-[16rem] truncate text-xs">{a.campo}</Td>
                  <Td className="text-xs text-muted-foreground">{a.valorAnterior}</Td>
                  <Td className="text-xs font-semibold">{a.valorNovo}</Td>
                  <Td className="max-w-[14rem] truncate text-xs">
                    {a.motivo}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel className="mt-4" titulo="Controles de governança previstos">
        <ul className="grid gap-2 md:grid-cols-2">
          {[
            "Perfis de acesso por módulo: engenharia altera estrutura, controladoria altera custo, comercial só consulta preço.",
            "Aprovação obrigatória para alteração de margem, comissão e inadimplência.",
            "Bloqueio de precificação quando o produto tem pendência crítica de dados.",
            "Registro imutável de cada versão de preço enviada ao comercial.",
            "Alerta automático quando um insumo relevante varia acima de um limite definido.",
            "Exportação da memória de cálculo em PDF para defesa comercial e fiscal.",
          ].map((t) => (
            <li
              key={t}
              className="rounded-md border-l-4 border-l-green border-border bg-secondary/40 px-3 py-2 text-sm"
            >
              {t}
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
