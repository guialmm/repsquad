# 0009. Tabelas do modo turma: `app_group` e `group_member`

- **Data:** 2026-12-02
- **Status:** aceito
- **PR:** migração do modo turma (#19)

## Contexto

O modo turma (#19) precisa guardar grupos privados, com código de convite e meta semanal
coletiva, e quem está em cada grupo. A issue fala em tabelas `group` e `group_member`, mas
`group` é palavra reservada no Postgres (`SELECT * FROM group` dá erro de sintaxe). O ADR
[0005](0005-tabela-app-user.md) já tinha avisado disso.

Também era preciso decidir o que acontece quando alguém sai e volta, e se o código de
convite pode mudar ou ser reaproveitado.

## Decisão

- O grupo fica na tabela **`app_group`** (model `Group`), pelo mesmo motivo do `app_user`.
  A tabela de membros continua `group_member`.
- **Código de convite único para sempre** (`UNIQUE`), com até 12 caracteres. Um grupo
  apagado não libera o código, para ninguém cair num grupo diferente com um código antigo.
- **Uma linha por pessoa e grupo** (`UNIQUE(group_id, user_id)`). Sair preenche
  `deleted_at`; voltar pelo código limpa o `deleted_at` da mesma linha. Assim "entrar duas
  vezes" nunca duplica, nem com dois toques ao mesmo tempo: o banco barra.
- A **meta semanal** é um número de treinos do grupo todo na semana, entre 1 e 100 (`CHECK`).
- `created_by_id` guarda quem criou. Não dá poder extra: qualquer membro tem os mesmos direitos.

## Consequências

- SQL escrito à mão funciona sem aspas.
- Quem olha o banco precisa lembrar que o model `Group` está em `app_group`.
- O `created_at` do membro é a primeira entrada, não a última: quem sai e volta mantém a
  data antiga. Se um dia isso importar, dá para criar uma coluna `joined_at`.
- Códigos nunca são reaproveitados; com 8 caracteres sorteados, isso não vai faltar.
