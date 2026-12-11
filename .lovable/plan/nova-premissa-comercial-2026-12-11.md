# Nova premissa comercial

- Adicionar **Faturamento Tonial — últimos 12 meses**, em reais, ao quadro de premissas comerciais.
- Começar em zero, permitir edição e salvar no mesmo domínio compartilhado das demais premissas.
- Registrar cada alteração em Logs e Controle.
- Manter o valor apenas informativo, sem alterar preços (escolha confirmada pelo usuário).
- Adicionar testes de leitura, validação e registro; conferir o preenchimento e o salvamento na tela.

## Detalhes técnicos

Alterar `src/lib/premissas.ts`, `src/routes/premissas.tsx` e a validação em `src/state/prototype.tsx`, sem migração de banco porque o domínio `assumptions` já armazena o objeto completo.