# RepSquad

App mobile para registrar treinos de musculação: fichas e rotinas, séries com carga e repetições, cronômetro de descanso, histórico, recordes e um modo turma para treinar junto com os amigos.

Feito por três amigos (dois intermediários e um iniciante) para aprender a trabalhar como um time de verdade: issues, branches, pull requests, code review e CI. O código é escrito com IAs (vibecoding); as pessoas decidem o que fazer, revisam e testam.

> **Primeira vez aqui?** Siga o **[guia de preparação do ambiente](docs/SETUP-IA.md)**. Ele foi feito para você entregar à sua IA (Antigravity/Claude) e ela preparar o seu computador.

## Stack

| Parte | Tecnologia |
|---|---|
| App | React Native + Expo (Expo Router, TypeScript) |
| API | Python 3.12 + FastAPI + SQLAlchemy + Alembic |
| Banco | PostgreSQL (Docker localmente; Neon em produção) |
| Hospedagem da API | Render (plano grátis) |
| Qualidade | GitHub Actions: ruff + pytest na API, ESLint + tsc no app |
| Distribuição | APK no Android; Expo Go durante o desenvolvimento |

## Como trabalhamos

1. Toda tarefa é uma **issue** no GitHub, com critérios de aceite e labels (`api`, `mobile`, `iniciante`, `semana-N`).
2. Para cada issue, crie uma **branch curta** a partir da `main` atualizada:
   ```powershell
   git switch main
   git pull
   git switch -c feat/nome-da-tarefa
   ```
3. Faça commits no padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br/) (`feat: ...`, `fix: ...`).
4. Abra um **PR pequeno** (até cerca de 300 linhas), preenchendo o template, com `Closes #N`.
5. **Outra pessoa revisa e aprova**. O iniciante também revisa os PRs dos outros.
6. Com o CI verde e 1 aprovação, faça o **squash merge**. A branch é apagada automaticamente.

A `main` é protegida: ninguém faz push direto nela.

## Regras para as IAs

As regras completas estão no [`AGENTS.md`](AGENTS.md), que o Antigravity e o Claude Code leem sozinhos. O resumo:

- **A IA sempre diz em qual branch está** antes de alterar qualquer coisa, e de novo antes de cada commit e push.
- **Nunca commita na `main`.**
- **Pedido fora do escopo da branch atual:** a IA salva o trabalho em andamento (commit ou stash), cria ou troca para a branch certa sozinha e **avisa** onde o trabalho anterior ficou. Ela nunca descarta alterações.
- Roda lint, tipos e testes antes de dizer que terminou, e escreve a descrição do PR em português simples.
- **A IA nunca se coloca como autora ou coautora**: nada de `Co-Authored-By: Claude`, "Generated with ..." ou assinatura de IA em commits e PRs. Os commits são de quem está usando a IA.

## Documentos

- [Design do app](docs/superpowers/specs/2026-11-24-app-treinos-design.md): o que é, escopo da v1, decisões e por quê
- [Backlog](docs/BACKLOG.md): as tarefas das 6 semanas
- [Guia de setup](docs/SETUP-IA.md)
- [Regras para IAs](AGENTS.md)

## Rodando rapidamente (para quem já tem tudo instalado)

```powershell
docker compose up -d db
cd apps/api; uv sync; uv run alembic upgrade head; uv run fastapi dev app/main.py --host 0.0.0.0
```

Em outro terminal:

```powershell
cd apps/mobile; npm install; npx expo start
```

## Deploy

A API roda no [Render](https://render.com) e o banco no [Neon](https://neon.com), os dois no plano grátis.

| Ambiente | API | Banco | Quando sobe |
|---|---|---|---|
| **dev** | `repsquad-api-dev` | branch `dev` do Neon | sozinho, depois de cada CI verde na `main` |
| **produção** | `repsquad-api` | branch `production` do Neon | na mão: **Actions → Deploy → Run workflow → `production`** |

O endereço de cada API aparece no painel do Render (algo como `https://repsquad-api-dev.onrender.com`). Para o app falar com a API de dev sem Docker, coloque esse endereço no `apps/mobile/.env` (veja o `.env.example`).

O plano grátis **dorme** depois de 15 minutos sem uso e leva cerca de 1 minuto para acordar. O app chama o `/health` ao abrir para acordar a API.

### Como um deploy funciona

O workflow `.github/workflows/deploy.yml`:

1. confere o commit: só sobe a `main`, só com o CI verde, e só a ponta dela (um CI antigo que termina depois de um novo é pulado, para a dev nunca voltar no tempo);
2. roda as migrações (`alembic upgrade head`) e o seed da biblioteca de exercícios no Neon. **Se a migração falhar, para aqui** e a versão antiga continua no ar;
3. chama o Render (deploy hook) com esse commit;
4. espera o `/ready` responder com esse commit (até 10 minutos). Se não responder, o workflow fica vermelho.

**Migração precisa funcionar com a versão anterior.** A migração roda antes de a versão nova subir, então por alguns minutos a versão **antiga** roda com o banco **novo**. Apagar ou renomear uma coluna que o código ainda usa derruba a API nesse intervalo. Nesse caso, faça em dois PRs: primeiro o código para de usar a coluna (e sobe), depois a migração apaga.

`/health` e `/ready`: o `/health` é leve e não toca no banco (o app chama ao abrir, para acordar a API). O `/ready` só responde "ok" se o banco também responde; é ele que o Render e o deploy conferem, para um `DATABASE_URL` errado não passar despercebido. O monitor que avisa o time quando a produção cai também chama o `/ready`, a cada 60 minutos para não manter a API acordada: veja `docs/monitoramento.md`.

Os serviços e as variáveis do Render estão no `render.yaml`. O deploy automático do Render fica desligado de propósito: quem decide é o workflow.

### Configuração (uma vez só, feita pelo guialmm)

Logins e senhas são sempre da própria pessoa: nenhuma IA cria conta nem cola segredo.

1. **Neon:** crie um projeto na região **AWS us-east-1**. Ele já vem com a branch `production`; crie também a branch `dev`. De cada branch, guarde duas URLs: a **pooled** (com `-pooler` no endereço, para a API) e a **direta** (sem `-pooler`, para as migrações).
2. **Render:** **New → Blueprint**, escolha este repositório. Ele lê o `render.yaml` e cria os dois serviços. Quando pedir o `DATABASE_URL`, cole a URL **pooled** da branch certa (`dev` no `repsquad-api-dev`, `production` no `repsquad-api`). O `JWT_SECRET` é gerado pelo próprio Render.
3. **Deploy hook:** em cada serviço do Render, **Settings → Deploy Hook**, copie a URL.
4. **GitHub:** em **Settings → Environments**, crie `dev` e `production`. Em cada um:
   - secret `DATABASE_URL_DIRECT`: a URL **direta** do Neon daquele ambiente;
   - secret `RENDER_DEPLOY_HOOK`: o deploy hook daquele serviço;
   - variable `API_URL`: o endereço da API daquele ambiente, sem `/` no final;
   - em **Deployment branches and tags**, escolha **Selected branches** e deixe só a `main`. Assim, os segredos nunca são liberados para outra branch.

   Em `production`, dá para marcar **Required reviewers**, para alguém aprovar antes de subir.
5. Rode **Actions → Deploy → Run workflow → `dev`** e depois `production`. Os dois devem terminar verdes.
6. Nos primeiros dias, confira que os dois serviços **dormem** quando ninguém usa (no Render, o serviço aparece como suspenso e o primeiro acesso demora ~1 min) e acompanhe o consumo de horas no Render e de computação no Neon. As horas grátis do Render (750 h/mês) são somadas entre os dois serviços, e o Neon também tem um limite mensal de computação.
7. Confira que a API enxerga o **IP real** de quem acessa (o limite de tentativas de login usa o IP): erre a senha 2 vezes em dois celulares diferentes, em redes diferentes, e confira na tabela `login_attempt` que apareceram **duas** chaves `ip:` diferentes.

### Se algo der errado

- **Workflow vermelho na migração:** nada subiu. Veja o log do passo "Migrações", corrija num PR e faça o merge.
- **Workflow vermelho no `/ready`:** o Render não subiu a versão nova, ou ela não alcança o banco (confira o `DATABASE_URL` do serviço). Veja os logs do deploy no painel do Render.
- **Workflow vermelho em "Qual commit sobe":** alguém rodou o deploy a partir de outra branch, ou o CI da `main` ainda não terminou ou falhou.
- **Dados apagados ou estragados no banco:** veja `docs/operacao.md` (restauração do Neon para as últimas 6 horas e backup semanal criptografado para até 90 dias).
- **Voltar para a versão anterior:** no Render, **Events → Rollback** (o plano grátis guarda os dois últimos deploys). Uma migração já aplicada **não** volta sozinha.

## App no Android (APK)

**Baixar o APK:** na [página das releases](https://github.com/guialmm/repsquad/releases), pegue o `.apk` da release `mobile-v…` mais nova, em **Assets**. A primeira é a [mobile-v1.0.0](https://github.com/guialmm/repsquad/releases/tag/mobile-v1.0.0). As releases `api-v…` são da API e não têm APK.

Quem usa iPhone continua no **Expo Go**. Quem usa Android pode instalar o app de verdade, com um APK gerado pelo [EAS Build](https://docs.expo.dev/build/introduction/) no plano grátis. A configuração está em `apps/mobile/eas.json`, e o porquê de cada perfil, no [ADR 0010](docs/adr/0010-apk-com-eas-build.md).

| Perfil | O que gera | Fala com |
|---|---|---|
| `preview` | APK para instalar no celular (**é este que os amigos usam**) | API de produção |
| `development` | APK **RepSquad (dev)**, para testar um build contra a dev antes de soltar para todo mundo. Tem outro pacote (`com.guialmm.repsquad.dev`): instala ao lado do app normal, sem misturar login nem treinos | API de dev |
| `production` | AAB, para uma loja no futuro (ainda não usamos) | API de produção |

### Gerar o APK (feito pelo guialmm)

Precisa de uma conta grátis em [expo.dev](https://expo.dev). O login é sempre da própria pessoa. Dentro de `apps/mobile`:

```bash
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest build -p android --profile preview
```

- O `init` só é preciso na primeira vez: ele cria o projeto na Expo e grava o `extra.eas.projectId` no `app.json`. Commite essa mudança num PR.
- Na primeira build, o EAS pergunta se pode **gerar a chave de assinatura do Android**: responda que sim. Ela fica guardada na Expo; não perca a conta, porque um APK assinado com outra chave não instala por cima do antigo.
- O build roda nos servidores da Expo (no plano grátis pode ficar alguns minutos na fila). No fim aparece um **link** e um QR code da build. O mesmo link fica em expo.dev, na página do projeto, em **Builds**.
- **Antes de cada build**, confira se toda variável `EXPO_PUBLIC_*` que o app lê (por exemplo, o DSN do Sentry, quando ele entrar) está no `env` do perfil, no `apps/mobile/eas.json`. O `.env` do seu computador **não** vai para o APK: o que faltar no `eas.json` fica vazio no app, sem nenhum aviso.
- O número da versão que aparece para a pessoa (`1.2.0`) vem do `app.json` e é atualizado pelo Release Please. O número interno do Android (`versionCode`) fica guardado na Expo e sobe sozinho a cada build.

### Instalar no Android

1. Abra no celular a [página das releases](https://github.com/guialmm/repsquad/releases), baixe o `.apk` da versão mais nova e toque nele para instalar.
2. O Android avisa que o arquivo vem de **fonte desconhecida**. Toque em **Configurações** e ative **Permitir desta fonte** para o navegador (ou o app de arquivos) que está abrindo o APK. Depois volte e toque em **Instalar**.
3. Se o Play Protect avisar que não conhece o app, toque em **Mais detalhes → Instalar mesmo assim**. É esperado: o app não está na Play Store.
4. Abra o RepSquad. A primeira chamada pode levar ~1 minuto, porque a API grátis dorme.

**Versão nova:** abra o link da build nova e instale por cima. Os dados ficam, porque o APK é assinado com a mesma chave. Não desinstale antes: desinstalar apaga treinos que ainda não foram enviados.
