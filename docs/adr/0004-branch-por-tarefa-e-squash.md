# 0004. Uma branch por tarefa e merge por squash

- **Data:** 2026-11-24
- **Status:** aceito
- **Fonte:** documento de design, seções 4 e 5

## Contexto

O objetivo principal do projeto é praticar o fluxo de um time de verdade. Com IAs
escrevendo o código, o risco é ter PRs gigantes que ninguém revisa de verdade, ou commits
caindo na branch errada.

Opção descartada: uma branch fixa por pessoa ou área (`api`, `mobile`). É fácil de
entender, mas gera PRs enormes, conflitos acumulados e tarefas que cruzam API e app
ficam partidas.

## Decisão

- **Uma branch curta por tarefa**, sempre saindo da `main` atualizada:
  `feat/...`, `fix/...`, `docs/...`, `chore/...`, `test/...`, `ci/...`.
- `main` protegida: só entra por PR, com **1 aprovação** e **CI verde**.
- Merge por **squash**: cada PR vira um commit só na `main`, com mensagem no padrão
  Conventional Commits. A branch é apagada depois do merge.
- Meta de até cerca de 300 linhas por PR, sem contar arquivos gerados.

## Consequências

- PRs pequenos e revisáveis, inclusive pelo iniciante, e poucos conflitos.
- O histórico da `main` fica limpo: um commit por PR. Commits `wip:` na branch somem no
  squash.
- Toda tarefa exige o ritual `git switch main`, `git pull`, `git switch -c ...`. As
  regras de branch do `AGENTS.md` fazem a IA cumprir isso e avisar em qual branch está.
- Tarefa grande precisa ser dividida em mais de um PR (`Refs #N` nos primeiros,
  `Closes #N` no último).
