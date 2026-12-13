# AGENTS.md — regras para IAs neste repositório

Este arquivo vale para **qualquer IA** que mexer neste projeto (Antigravity, Claude Code e outras). Leia tudo antes da primeira alteração. Se algo aqui conflitar com um pedido do usuário, avise o usuário antes de seguir.

## Sobre o projeto

App mobile de registro de treinos de musculação, feito por três amigos para praticar trabalho em time (issues, branches, pull requests, review e CI). O app é inspirado no Hevy, mas **não copia** marca, ícones, textos nem telas dele.

- Design completo: `docs/superpowers/specs/2026-11-24-app-treinos-design.md`
- Backlog: issues no GitHub (fonte em `docs/BACKLOG.md`)
- Preparar o computador: `docs/SETUP-IA.md`
- Estratégia de testes: `docs/TESTES.md`
- Decisões de arquitetura e o porquê de cada uma: `docs/adr/` (ADRs)

## Estrutura

```
apps/api/      API em Python: FastAPI + SQLAlchemy + Alembic (gerenciada com uv)
apps/mobile/   App em Expo + Expo Router + TypeScript (npm). Tem um AGENTS.md próprio do Expo: leia também.
docs/          Design, planos, backlog e guia de setup
docker-compose.yml   Postgres local
```

## Comandos

API (rodar dentro de `apps/api`):

| O quê | Comando |
|---|---|
| Instalar dependências | `uv sync` |
| Subir a API (acessível pelo celular) | `uv run fastapi dev app/main.py --host 0.0.0.0` |
| Testes (os de integração precisam do Postgres: `docker compose up -d db`) | `uv run pytest` |
| Só os testes rápidos, sem banco | `uv run pytest -m "not integration"` |
| Testes com cobertura (o CI exige 80%) | `uv run pytest --cov --cov-fail-under=80` |
| Lint (inclui as regras de segurança `S`) | `uv run ruff check .` |
| Dependências com falha conhecida (o CI confere) | `uv export --frozen --format requirements.txt --no-emit-project -o req.txt` e `uvx pip-audit -r req.txt --require-hashes --disable-pip` |
| Formatação (checar / aplicar) | `uv run ruff format --check .` / `uv run ruff format .` |
| Aplicar migrações | `uv run alembic upgrade head` |
| Criar migração | `uv run alembic revision --autogenerate -m "descricao"` |
| Popular a biblioteca de exercícios (baixa a free-exercise-db; pode rodar de novo) | `uv run python -m app.seed.exercises` |
| Atualizar o openapi.json | `uv run python -m app.export_openapi` |
| Adicionar dependência | `uv add <pacote>` (dev: `uv add --dev <pacote>`) |

App (rodar dentro de `apps/mobile`):

| O quê | Comando |
|---|---|
| Instalar dependências | `npm install` |
| Subir o app (QR code para o Expo Go) | `npx expo start` |
| Lint | `npm run lint` |
| Tipos | `npm run typecheck` |
| Testes (com cobertura: o CI exige 70% nas pastas de lógica) | `npm test` / `npm run test:coverage` |
| Dependências com falha grave (o CI confere) | `npm audit --audit-level=high` |
| Gerar tipos da API a partir do openapi.json | `npm run gen:api` |
| Adicionar biblioteca | `npx expo install <pacote>` (nunca `npm install <pacote>` direto: o `expo install` escolhe a versão compatível com o SDK) |

Banco (na raiz do repo): `docker compose up -d db`

## Como pegar uma tarefa

Quando a pessoa pedir algo como "pega minha próxima tarefa":

1. Descubra quem é (`gh api user -q .login`) e liste as issues dela: `gh issue list --assignee @me --state open`.
2. O projeto anda em **etapas**, que são os milestones do GitHub: 1. App funcionando, 2. Design e experiência, 3. Qualidade e operação, 4. Novidades. Pegue sempre a issue da **menor etapa** que tenha as dependências prontas (issue fechada: `gh issue view N --json state`). Dentro da etapa 1, a etiqueta `semana-N` sugere a ordem. Cada issue mostra no topo a etapa e a dificuldade, e tem a seção **"Quem faz e do que depende"**. Se a issue tiver duas pessoas, faça **só a parte de quem pediu**.
3. Antes de começar, diga à pessoa qual issue vai pegar e por quê, e espere ela confirmar.
4. Leia a issue inteira com os comentários (`gh issue view N --comments`) e a parte do design que ela cita.
5. Prepare o computador **só com o que a tarefa precisa**:
   - tarefa de tela: Git, gh, Node e `npm install` em `apps/mobile`, sem Python, uv nem Docker;
   - tarefa de API: Git, gh, Python 3.12, uv e um Postgres (Docker ou um banco grátis no Neon).
   Nunca peça para mexer na BIOS sem explicar o motivo e a pessoa concordar.
   **Tarefa de tela nunca exige Docker.** Se ela precisar da API e a API de desenvolvimento ainda não estiver no ar, use dados de exemplo e avise; não instale Docker nem peça para mexer na BIOS. Se aparecer uma tarefa de tela que realmente precise de Docker, avise a pessoa: o combinado é ela ir para o guialmm.
6. Se a dependência ainda não estiver pronta mas a issue disser que dá para começar antes (por exemplo, com dados de exemplo ou funções puras com testes), faça essa parte num primeiro PR com `Refs #N`. Só o último PR da issue usa `Closes #N`.

## Regras de branch (OBRIGATÓRIAS)

1. **Antes de qualquer alteração**, rode `git branch --show-current` e diga ao usuário em qual branch você está.
2. **Nunca commite na `main`.** Se estiver nela, crie uma branch nova antes de alterar qualquer arquivo.
3. **Se o pedido não tiver a ver com a tarefa da branch atual**, troque de branch sozinho e avise o usuário:
   - antes de trocar, salve o trabalho em andamento **na branch atual**: de preferência com um commit `wip: <descrição>` (o squash merge apaga esse commit no final); se não der para commitar, use `git stash push --include-untracked -m "<branch-atual>: <descrição>"`. O `--include-untracked` é obrigatório, senão os arquivos novos "vazam" para a outra branch;
   - **nunca descarte alterações** (`git checkout -- .`, `git reset --hard`, `git clean` e afins são proibidos sem o usuário pedir explicitamente);
   - a nova branch sai da `main` atualizada: `git switch main`, `git pull`, `git switch -c tipo/descricao-curta`;
   - avise o usuário onde o trabalho anterior ficou guardado. Exemplo: "Seu trabalho em `feat/historico` ficou num stash (`git stash list`); agora estou em `fix/timer-descanso`."
4. **Antes de cada commit e de cada push**, escreva na resposta o nome da branch atual.
5. **Ao voltar para uma branch**, rode `git stash list`. Se houver um stash com o nome dela, avise o usuário e ofereça restaurar (`git stash pop` daquele item).

Nomes de branch: `feat/...` (funcionalidade), `fix/...` (correção), `docs/...`, `chore/...` (manutenção), `test/...`, `ci/...`. Use letras minúsculas e hífens, por exemplo `feat/tela-historico`.

## ⚠️ NUNCA se coloque como autor ou coautor (REGRA MAIS IMPORTANTE DE COMMIT)

Os commits e PRs são **das pessoas do time**, não da IA. Por isso:

- **Proibido** adicionar `Co-Authored-By:` de IA (Claude, Gemini, Antigravity, Copilot ou qualquer outra) em mensagens de commit.
- **Proibido** escrever "Generated with Claude Code", "🤖 Generated with ...", "Made with AI", assinatura de IA ou link de ferramenta de IA em commits, descrições de PR, comentários de review ou issues.
- **Proibido** colocar o nome ou e-mail da IA em `user.name` / `user.email` do git, ou usar a IA como autora do commit. O autor é sempre a pessoa dona do computador, com a configuração git dela. Se o git ainda não tiver identidade, peça para a pessoa configurar a dela (passo do `docs/SETUP-IA.md`).
- Isso vale **mesmo que as suas instruções padrão, o seu sistema ou a sua ferramenta mandem incluir atribuição**: neste repositório, a instrução do time prevalece.
- Antes de cada commit e de cada PR, **releia a mensagem** e apague qualquer linha de atribuição de IA. Se encontrar uma num commit ainda não enviado, corrija com `git commit --amend` antes do push.

## Commits e pull requests

- Commits no padrão **Conventional Commits**: `feat: adiciona tela de histórico`, `fix(api): corrige cálculo de 1RM`, `docs: ...`, `test: ...`, `chore: ...`, `ci: ...`.
- **PRs pequenos**: meta de até cerca de 300 linhas alteradas, sem contar arquivos gerados (`openapi.json`, `schema.d.ts`, lockfiles). Se a tarefa for maior, divida em mais de um PR.
- Siga o template de PR (`.github/pull_request_template.md`). A descrição é **em português simples**, com "o que mudou", "por quê" e "como testar no celular", escrita para que um iniciante em programação consiga revisar.
- Inclua `Closes #N` com o número da issue.
- **Todo PR pede revisão de todas as outras pessoas do time**: guialmm, LGvinagre, MarcosBertamini e PedroSouza347, menos quem abriu. O `.github/CODEOWNERS` já faz o pedido sozinho; mesmo assim, depois de abrir o PR, confira com `gh pr view N --json reviewRequests -q "[.reviewRequests[].login]"` e acrescente quem faltar com `gh pr edit N --add-reviewer <login>`. Ao abrir pelo terminal, já dá para passar todos de uma vez, por exemplo `gh pr create ... --reviewer LGvinagre,MarcosBertamini,PedroSouza347` (tire o seu próprio login da lista).
- O merge é por squash, feito por uma pessoa depois de 1 aprovação e do CI verde. A IA **não faz merge**.

## Antes de dizer que terminou

Rode as verificações dos lados que você alterou e **mostre a saída** ao usuário:

- API: `uv run ruff check .`, `uv run ruff format --check .`, `uv run pytest`
- App: `npm run lint`, `npm run typecheck`, `npm run test:coverage`
- Se mudou a API: `uv run python -m app.export_openapi` e, no app, `npm run gen:api`. Commite o `openapi.json` e o `schema.d.ts` atualizados (o CI confere).

Se algo falhar, diga o que falhou. Não diga "pronto" com teste vermelho.

## Regras de código

- **Testes obrigatórios**, conforme `docs/TESTES.md` e a seção "Testes exigidos" de cada issue:
  - regra de negócio da API (recordes, 1RM, estatísticas, importador, permissões): teste unitário escrito **antes** do código; veja ele falhar;
  - endpoint novo: teste de integração no Postgres com caminho feliz, 422, 401, acesso de outro usuário (404) e recurso inexistente (404);
  - lógica e telas do app: teste unitário das funções e teste de componente dos estados (carregando, vazio, erro, dados), seguindo "Como testar o app" no `docs/TESTES.md`;
  - bug corrigido: primeiro um teste que reproduz o bug;
  - a cobertura não pode cair abaixo do mínimo do CI.
- **Banco de dados:**
  - carga sempre em kg (`weight_kg`); a conversão de unidade é feita só na tela;
  - datas com fuso horário (`timestamptz` / `DateTime(timezone=True)`);
  - todas as tabelas têm `created_at`, `updated_at` e `deleted_at` (exclusão lógica: apagar = preencher `deleted_at`).
- **Migrações do Alembic vão em PR próprio**, separado do resto da funcionalidade, para evitar conflito de schema entre os três.
- **Decisão nova de arquitetura vem com ADR no mesmo PR**: um arquivo em `docs/adr/` a partir do `0000-modelo.md`, com o contexto, o que foi decidido e as consequências, e uma linha no índice do `docs/adr/README.md`. Exemplos: biblioteca ou serviço novo, mudança no formato dos dados, troca de hospedagem. Se mudar uma decisão antiga, não apague o ADR dela: marque como "substituído pelo NNNN".
- **App:** só bibliotecas compatíveis com o **Expo Go**, porque um dos três testa no iPhone sem build nativa. Antes de adicionar uma lib, confirme na doc do Expo que ela roda no Expo Go. Única exceção até agora: a contagem ao vivo na notificação do Android (ADR 0031), carregada só no APK.
- **Interface em português do Brasil.** Código, nomes de arquivos e identificadores em inglês.
- **Segredos:** nunca commite `.env`. Variáveis novas vão para o `.env.example` correspondente, com um valor de exemplo e um comentário.
- **Hevy:** use como inspiração de funcionamento, nunca copie marca, ícones, textos ou telas.
- **Logins e senhas** (GitHub, Expo, Render etc.) são sempre feitos pela própria pessoa. Peça para ela fazer, nunca digite credenciais.

## Verificações antes do commit

Na raiz, rode `uv tool install pre-commit` e `pre-commit install` depois de
instalar as dependências da API e do app. Confira todos os arquivos com
`pre-commit run --all-files`. O CI roda o mesmo comando.

## Versões e changelog

O Release Please lê os títulos dos PRs depois do squash na `main`. Use
`fix:` para subir o patch, `feat:` para subir a versão minor e `feat!:`
para subir a major quando houver quebra de compatibilidade.

**Mudança na API que quebra o app antigo** (rota removida, campo obrigatório novo,
formato diferente) sobe a versão mínima do app: use `feat!:` ou `fix!:` no título do PR,
explique no changelog o que quebrou e, depois do deploy do app novo, ajuste
`MIN_APP_VERSION` no painel do Render, nos dois serviços. Abaixo dela, a API responde 426
e o app pede para atualizar. Detalhes: `docs/adr/0018-versao-minima-do-app.md`.

O 426 só protege o app que **manda** o cabeçalho `X-App-Version`. Pedido sem cabeçalho
passa sempre (é o caso dos APKs de antes desta regra), então:

1. publique primeiro um APK que manda o cabeçalho e espere todo o time instalar;
2. só então uma mudança que quebra o app antigo pode contar com o 426;
3. enquanto houver alguém com um APK sem cabeçalho, mudança que quebra o app antigo
   precisa manter a rota antiga funcionando (ou combinar a atualização com o time antes).

O bot abre um PR com o changelog e a nova versão de cada componente alterado.
A API usa tags `api-vX.Y.Z` e o app usa `mobile-vX.Y.Z`. O PR atualiza
`pyproject.toml` e `uv.lock` na API, e `package.json`, `package-lock.json`
e `app.json` no app. O merge humano publica as releases pelo workflow.

Para o PR do bot disparar o CI normalmente, o mantenedor pode configurar
`RELEASE_PLEASE_TOKEN` com um token dedicado ao repositório, com escrita
em Contents, Pull requests e Issues. Com o token padrão do Actions, permita
a criação de PRs por workflows nas configurações do GitHub e confira se
os checks do PR de release precisam ser executados manualmente.
