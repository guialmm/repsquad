# 0003. Postgres no Neon e API no Render

- **Data:** 2026-11-24
- **Status:** aceito
- **Fonte:** documento de design, seções 3 e 5

## Contexto

Custo zero é obrigatório. Precisamos de um banco relacional (treinos, séries e recordes
são muito ligados entre si) e de um lugar para a API ficar no ar e ser usada na academia.

O Railway foi considerado para a API, mas não tem mais plano grátis de verdade.

## Decisão

- **Banco:** PostgreSQL. Na máquina de cada um, pelo Docker Compose
  (`docker compose up -d db`); em produção, no **Neon** (plano grátis).
- **API:** no **Render** (plano grátis).

## Consequências

- O mesmo Postgres em todo lugar: o que passa nos testes vale em produção (ver o
  [0007](0007-testes-no-postgres-de-verdade.md)).
- O plano grátis do Render **dorme** sem uso e leva cerca de 1 minuto para acordar. Por
  isso o app chama a API ao abrir, para acordá-la, e guarda dados no celular para o
  treino não travar enquanto isso (ver o [0008](0008-offline-com-fila.md)).
- Segredos (JWT, banco, Render) ficam nos secrets do GitHub e do Render, nunca no código.
- Quem não pode usar Docker pode apontar o `DATABASE_URL` para um banco grátis no Neon.
