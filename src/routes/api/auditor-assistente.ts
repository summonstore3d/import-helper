import { createFileRoute } from "@tanstack/react-router";
import { pedidoSchema } from "@/lib/auditor-assistente";
import { autorizado, nivelDoPedido, responder } from "@/lib/auditor-assistente.server";

/** Perguntas ao assistente do Auditor. Só Administrador e Gerente, com login conferido aqui. */
export const Route = createFileRoute("/api/auditor-assistente")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const nivel = await nivelDoPedido(request);
        if (!nivel) return Response.json({ erro: "Entre no sistema para usar o assistente." }, { status: 401 });
        if (!autorizado(nivel)) return Response.json({ erro: "O assistente do Auditor é só para Administrador e Gerente." }, { status: 403 });

        let corpo: unknown;
        try {
          corpo = await request.json();
        } catch {
          return Response.json({ erro: "Pedido inválido." }, { status: 400 });
        }
        const pedido = pedidoSchema.safeParse(corpo);
        if (!pedido.success) return Response.json({ erro: "Pergunta vazia ou conversa longa demais. Recomece a conversa e tente de novo." }, { status: 400 });
        if (pedido.data.mensagens.at(-1)?.papel !== "usuario") return Response.json({ erro: "Pedido inválido." }, { status: 400 });

        return responder(pedido.data, request.signal);
      },
    },
  },
});
