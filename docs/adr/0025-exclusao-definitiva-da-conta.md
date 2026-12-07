# 0025. Exclusão definitiva da conta e dos dados associados

- **Data:** 2026-12-04
- **Status:** proposto
- **Issue:** #59

## Contexto

A #59 exige excluir fisicamente a conta e os dados pessoais da base ativa.
Os recursos do app normalmente usam exclusão lógica com `deleted_at`.

## Decisão

`DELETE /me` exige sessão válida e confirmação da senha. As tentativas incorretas
têm limites por conta e IP, em contadores separados dos de login.

Uma transação trava a conta e remove seus treinos, rotinas, exercícios
personalizados, recordes e participações, incluindo registros antes excluídos
logicamente. Também remove a conta, os códigos de recuperação e os contadores
ligados ao e-mail. Os contadores de IP compartilhados continuam sujeitos à
janela de segurança. As referências são removidas antes da conta, e o banco
apaga o código de recuperação pela chave estrangeira em cascata.

Se a conta criou um grupo com outros membros ativos, o grupo passa ao membro
ativo que entrou primeiro, com desempate pelo ID da participação. Um grupo
criado pela conta e sem participantes ativos é removido. Quando a conta era
a última integrante de um grupo de outra pessoa, o grupo é fechado.

## Consequências

O usuário deixa de aparecer nos rankings, e tokens emitidos para a conta
deixam de ser aceitos. A exclusão é uma exceção à regra de `deleted_at` no banco
ativo. Backups existentes seguem o prazo descrito na
[política de privacidade](../privacidade.md).
