# Registro de decisões de arquitetura (ADRs)

Um ADR é um arquivo curto que explica **uma** decisão: o contexto, o que foi decidido e as
consequências. Serve para daqui a um mês alguém (ou uma IA) entender por que o projeto é
como é, sem precisar perguntar.

## Como escrever um

1. Copie o [`0000-modelo.md`](0000-modelo.md) com o próximo número: `0009-titulo-curto.md`.
2. Escreva em português simples, como a descrição de um PR.
3. Mande no **mesmo PR** da mudança que ele explica (regra do `AGENTS.md`).
4. Decisão mudou? Não apague o ADR antigo: escreva um novo e marque o antigo como
   "substituído pelo NNNN".

## Decisões

| Nº | Decisão | Status |
|---|---|---|
| [0001](0001-expo-e-expo-router.md) | App em React Native com Expo e Expo Router | aceito |
| [0002](0002-fastapi.md) | API em Python com FastAPI | aceito |
| [0003](0003-postgres-neon-e-render.md) | Postgres no Neon e API no Render | aceito |
| [0004](0004-branch-por-tarefa-e-squash.md) | Uma branch por tarefa e merge por squash | aceito |
| [0005](0005-tabela-app-user.md) | Tabela de usuários chamada `app_user` | aceito |
| [0006](0006-argon2-e-jwt.md) | Senha com Argon2 e login com JWT | aceito |
| [0007](0007-testes-no-postgres-de-verdade.md) | Testes de integração no Postgres de verdade | aceito |
| [0008](0008-offline-com-fila.md) | Treino sem internet com fila de envio | aceito |
| [0009](0009-modelo-do-modo-turma.md) | Tabelas do modo turma: `app_group` e `group_member` | aceito |
| [0010](0010-apk-com-eas-build.md) | APK do Android com EAS Build e um perfil por API | aceito |
| [0011](0011-semana-e-sequencia-do-modo-turma.md) | Semana, meta coletiva e sequência do modo turma | aceito |
| [0012](0012-sentry-e-logs-em-json.md) | Erros no Sentry e logs da API em JSON, sem dados pessoais | aceito |
| [0013](0013-backup-semanal-criptografado.md) | Backup semanal criptografado no GitHub Actions | aceito |
| [0014](0014-ranking-do-modo-turma.md) | Ranking do modo turma calculado a partir das séries | aceito |
| [0015](0015-recuperacao-de-senha.md) | Recuperação de senha por código enviado por e-mail | aceito |
| [0016](0016-teste-de-contrato-com-schemathesis.md) | Teste de contrato da API com Schemathesis | aceito |
| [0017](0017-teste-de-mutacao-com-mutmut.md) | Teste de mutação nos cálculos com mutmut | aceito |
| [0018](0018-versao-minima-do-app.md) | Versão mínima do app com o cabeçalho X-App-Version e o 426 | aceito |
| [0019](0019-identidade-do-rascunho-de-treino.md) | Identidade do rascunho de treino | proposto |
| [0020](0020-aviso-local-do-descanso.md) | Aviso local do descanso no treino | proposto |
| [0021](0021-identidade-visual-anilha.md) | Identidade visual "Anilha" e fonte Inter | proposto |
| [0022](0022-custo-do-argon2.md) | Custo do Argon2 no mínimo recomendado pela OWASP | aceito |
| [0023](0023-dois-workers-na-api.md) | Dois processos (workers) na API | proposto |
| [0024](0024-renovar-o-login.md) | Renovar o login trocando o token por um novo | proposto |
| [0025](0025-exclusao-definitiva-da-conta.md) | Exclusão definitiva da conta e dos dados associados | proposto |
| [0026](0026-desbloqueio-local-por-biometria.md) | Desbloqueio local por biometria | proposto |
| [0027](0027-catalogo-de-exercicios-repsquad.md) | Exercícios do RepSquad na biblioteca pública | proposto |
| [0028](0028-busca-de-exercicios-tolerante.md) | Busca de exercícios: palavras soltas, erro de digitação e populares primeiro | proposto |
| [0029](0029-retorno-tatil-no-treino.md) | Retorno tátil no treino com Expo Haptics | proposto |
| [0031](0031-contagem-ao-vivo-na-notificacao-do-android.md) | Contagem ao vivo na notificação do Android | proposto |
