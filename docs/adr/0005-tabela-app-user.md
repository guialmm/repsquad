# 0005. Tabela de usuários chamada `app_user`

- **Data:** 2026-11-24 (tabela criada no #38)
- **Status:** aceito
- **Fonte:** `apps/api/app/models/user.py`

## Contexto

O nome natural da tabela seria `user`, mas `user` é **palavra reservada no Postgres**:
`SELECT * FROM user` dá erro de sintaxe, e `SELECT user` devolve o usuário conectado ao
banco, não um dado da tabela. Daria para usar aspas (`"user"`) em toda consulta, mas é
fácil esquecer, e o erro confunde quem está começando.

## Decisão

A tabela se chama **`app_user`**. No código Python, o model continua se chamando `User`.

## Consequências

- Nenhuma consulta precisa de aspas, e o SQL escrito à mão funciona do jeito esperado.
- Chaves estrangeiras apontam para `app_user.id` (ex.: `routine.owner_id`).
- Quem olhar o banco direto precisa lembrar do nome diferente do model.
- Vale o mesmo cuidado para tabelas futuras: evitar nomes reservados do Postgres
  (`group`, por exemplo, também é reservado; o modo turma vai precisar de outro nome).
