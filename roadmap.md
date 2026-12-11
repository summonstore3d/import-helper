# Roadmap

- [x] Acrescentar Despesa média 4 Sigma e custo por m³ (despesa utilizada no rateio ÷ capacidade fabril) às premissas fabris, com testes e conferência.

- [x] Substituir a taxa ponderada pela média dos percentuais mensais dentro de média ±2 desvios-padrão e conferir Despesas e Precificação.

- [x] Separar R$ 36.000 mensais da MOI em linha MOI logística excluída e amarela, incluindo futuras importações sem dedução duplicada.
- [x] Atualizar dados compartilhados, testar totais e conferir a nova taxa em Despesas e Precificação.

- [x] Definir teto individual inicial de desconto de 10% e permitir sua edição por gerente/administrador.
- [x] Aplicar desconto iniciado em 0% ao preço final, cotação, total e simulação, sem superar o teto.
- [x] Testar limites, persistência e fluxo de desconto na Precificação.

- [x] Inicializar todos os produtos com margem de 25% e permitir salvar margens individuais na Precificação.
- [x] Usar a margem individual em Produtos e Dashboard e verificar persistência e isolamento entre produtos.

- [x] Ativar o Lovable Cloud e autenticação por e-mail/Google.
- [x] Criar armazenamento compartilhado, auditoria e histórico de simulações com permissões.
- [x] Migrar a base oficial ajustada, aplicando despesas de 22,8948% sem dupla contagem do frete.
- [x] Substituir o estado temporário por dados compartilhados e identidade real.
- [x] Completar edição persistente de Insumos, BOM, Centro de Custos e Guia CDC.
- [x] Permitir adicionar novo mês vazio e editar o demonstrativo de Despesas.
- [x] Redesenhar Precificação como cockpit minimalista, mantendo memória, comparação e Excel.
- [x] Verificar cálculos, permissões, importações, histórico, auditoria, desktop e celular.

- [x] Reorganizar a Precificação para o fluxo comercial da referência, preservando detalhes técnicos por perfil futuro.
- [x] Deixar claro quando a edição exige login (aviso nas telas, botão Entrar, cadastro, formulário de novo mês e aviso de gravação).
- [x] Teste completo com conta real (conta administradora disponível e conferida no preview).
- [x] Garantir atualização da taxa ponderada entre telas e sessões, testar edição real e explicar a variação após importar o DRE.
- [x] Mostrar carregamento D'AGOSTINI em cada importação e confirmar despesas sincronizadas após salvar e conferir os dados.
- [x] Remover o rateio de manutenção do custo por setor: manutenção de máquinas conta só no % de despesas, pelo valor real do DRE.

- [x] Dar mais destaque ao produto selecionado na Precificação (nome maior que o código) e encolher o controle de tipo de venda.
- [x] Permitir excluir usuário pela tela de níveis de acesso, com confirmação e registro em auditoria.

- [x] Incluir 1 anel de borracha do mesmo DN na estrutura dos tubos e anéis PBJE EA2 (DN 300, 400, 500, 600, 800, 1000, 1200, 1500; 16 mm nos DN 800 e 1000).
- [x] Anel de borracha do DN maior nas peças concêntricas/excêntricas PBJE EA2 (TBCN003, TBEX001, TBEX003).

- [x] Aba Auditor: critérios de consistência por categoria, parâmetros editáveis, relatório e status recalculados a cada alteração.
- [ ] Aprovar a primeira referência do Auditor (botão na aba) para que as variações acima de 5% comecem a ser medidas — depende de um Administrador ou Gerente conferir os números atuais.

- [x] Auditor: corrigir o peso do roteiro que estava uma linha abaixo em 100 produtos (TAMP001 a TC005).
- [x] Auditor: AN059 fica com uma única linha de ferro CA60 (4,5 kg); a linha repetida foi excluída.
- [x] Auditor: mês vazio OUTUBRO/2026 excluído de Despesas a pedido.
- [x] Auditor: produto "Cópia de GALERIA 2500 X 2500 X 150 x 10..." excluído do cadastro e das estruturas a pedido.
- [x] Auditor: TB100 excluído do cadastro, das estruturas e do roteiro a pedido.
- [ ] Auditor: regra de imposto para boca de lobo, grelha, laje, tampa e outros — depende das alíquotas reais.

- [x] Explodir produtos usados como componentes da BOM em Precificação, Estruturas, Produtos, Dashboard e Auditor.
- [x] Preservar anel de junta e espaçador herdados do produto base, sem somar horas de produção ou armação do componente.
- [x] Conferir os roteiros AN001/AN002 e validar quantidades, consolidação de materiais e referências circulares.

- [x] Bases/Fontes: o envio de um arquivo atualiza a aba da base (Produtos e Estruturas, Despesas, Logística, Salários, Impostos) e mostra a etiqueta "Propagada".
- [x] Cadastrar no catálogo as 134 galerias novas do arquivo de estruturas (as demais novidades ficam só como componentes).
- [ ] Roteiro de produção (horas) das 134 galerias novas — depende das horas reais; sem elas ficam sem preço.
- [ ] Propagar o arquivo "Estrutura de Produtos - 08-12-2026.xlsx" já guardado (botão Propagar) — decisão do usuário, pois altera as estruturas de 244 produtos.

- [x] Copiar todas as abas do arquivo de Despesas para uma seção de consulta, com gravação e leitura de conferência; Propagar testado com arquivo e gravações isolados, sem alterar dados reais.

- [x] Nova fórmula do preço: (custo MP + gasto total) ÷ (1 − margem − impostos − comissão − inadimplência); custo de produção e % de despesas saíram do preço.
- [ ] AN070 fica sem preço na nova fórmula (estrutura sem cimento, sem volume em m³) — depende de o usuário corrigir a estrutura ou definir o gasto dessa peça.
- [x] Acrescentar Faturamento Tonial — últimos 12 meses às premissas comerciais, apenas informativo, com persistência, log, testes e conferência na tela (salvamento simulado, sem gravar valores fictícios).
- [x] Ligar o Faturamento 12 meses exibido em Impostos à premissa comercial e conferir na tela.
- [ ] Definir se a premissa também recalcula a alíquota efetiva do Simples e os preços — aguarda resposta do usuário.
- [x] Separar Visualizar e Editar por nível e função; validar as gravações, desabilitar edição em modo consulta e conferir persistência e bloqueio real com a permissão original restaurada (172 testes passaram).
- [x] Limitar todos os números a duas casas decimais e arredondar cada etapa das contas (179 testes passaram).
