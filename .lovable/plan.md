# Permissões de visualização e edição

- Em **Níveis de acesso**, dividir cada nível em duas colunas por função: **Editar** e **Visualizar**.
- Preservar o comportamento atual: Administrador e Gerente começam com edição nas funções que já acessam; Vendedor começa somente com visualização.
- Fazer **Editar** exigir **Visualizar**: marcar edição também marca visualização; desmarcar visualização também remove edição.
- Manter Administrador com acesso permanente a **Níveis de acesso**, para não bloquear a administração.
- Carregar as duas permissões no aplicativo: visualização controla menu e abertura da tela; edição controla os campos e botões de salvar da função.
- Validar as permissões também no banco, sem depender apenas da tela, e mostrar um aviso de modo consulta quando a edição não for permitida.
- Testar as combinações das marcações, a preservação dos acessos atuais e o comportamento em uma sessão sem edição.

## Detalhes técnicos

Adicionar `can_edit` a `role_permissions`, preenchendo os registros existentes antes de aplicar as novas validações. `useAcesso()` passa a expor as funções editáveis; `podeVer()` e `podeEditar()` continuam como predicados compartilhados. As gravações de `system_state` e as tabelas relacionadas passam a verificar a função permitida, além do nível global já existente.