# 0007. Testes de integração no Postgres de verdade

- **Data:** 2026-11-24 (infraestrutura na #28)
- **Status:** aceito
- **Fonte:** `docs/TESTES.md`; `apps/api/tests/conftest.py`

## Contexto

Seria mais rápido testar a API com SQLite em memória ou com o banco "de mentira" (mocks).
Mas a API usa coisas que só o Postgres tem ou que se comportam diferente nele:

- restrições `CHECK` e chaves estrangeiras (ex.: carga e reps não negativas);
- a busca sem acento usa a função `translate` do Postgres;
- as rotinas usam `SELECT ... FOR UPDATE` para dois pedidos não bagunçarem a ordem;
- as próprias migrações do Alembic precisam subir e descer.

Um teste que passa no SQLite e quebra no Postgres não serve para nada.

## Decisão

Testes de integração rodam no **Postgres de verdade**: o do Docker Compose ou, sem
Docker, o banco apontado pelo `TEST_DATABASE_URL`. Detalhes no
[guia de testes](../TESTES.md).

- o banco de teste é **apagado e recriado do zero** e migrado com o Alembic a cada
  execução. Por isso ele precisa ter `test` no nome (senão os testes se recusam a rodar),
  e o `TEST_DATABASE_URL` deve apontar para um banco **dedicado e descartável**, também
  no Neon, nunca para o banco de desenvolvimento ou de produção;
- cada teste roda dentro de uma transação desfeita no final, então um nunca enxerga o
  que o outro gravou;
- regras de negócio puras (1RM, parser de ficha) têm testes unitários, sem banco.

## Consequências

- O que passa no CI vale em produção, que também é Postgres (ver o [0003](0003-postgres-neon-e-render.md)).
- Para rodar todos os testes é preciso subir o banco (`docker compose up -d db`). Sem
  ele, os de integração são pulados com aviso, e dá para rodar só os rápidos com
  `uv run pytest -m "not integration"`.
- A suíte é mais lenta que com SQLite, mas continua na casa de segundos.
