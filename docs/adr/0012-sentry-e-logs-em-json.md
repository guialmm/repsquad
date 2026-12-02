# 0012. Erros no Sentry e logs da API em JSON, sem dados pessoais

- **Data:** 2026-12-02
- **Status:** aceito
- **PR:** #133 (API), #137 (app) e o PR deste arquivo

## Contexto

Se a API dava erro 500 no Render ou o app travava no celular de alguém, ninguém ficava
sabendo (issue #56). O log da API era o texto padrão do uvicorn: uma linha por requisição,
com o IP e a query string (onde pode estar o que a pessoa digitou na busca), e sem como
ligar uma linha de log a um erro.

Restrições: custo zero, o app precisa rodar no **Expo Go** e a
[política de privacidade](../privacidade.md) promete que o relatório de erros nunca leva
senha, token nem e-mail.

Opções consideradas para os erros:

- **Sentry (plano grátis):** tem SDK pronto para FastAPI e para React Native, separa por
  ambiente (`dev` e `production`), manda e-mail quando aparece um erro novo e tem o filtro
  `before_send` para limpar o evento antes de ele sair.
- **Só os logs do Render:** grátis e já existe, mas ninguém é avisado e o app fica de fora.
- **Outros serviços (Bugsnag, Rollbar, Datadog):** planos grátis menores ou sem SDK que
  rode no Expo Go.

## Decisão

Usar o **Sentry** na API (`sentry-sdk`) e no app (`@sentry/react-native`), cada um num
projeto próprio, e passar a API para **logs em JSON** com um id por requisição.

- **Só liga com DSN.** Sem `SENTRY_DSN` (API) ou `EXPO_PUBLIC_SENTRY_DSN` (app), nada é
  inicializado nem enviado. É o normal na máquina de cada um e nos testes.
- **Ambiente separado:** `SENTRY_ENVIRONMENT` / `EXPO_PUBLIC_SENTRY_ENVIRONMENT`
  (`dev` ou `production`). Vazio, vem do `ENVIRONMENT` da API ou de o app ser Expo Go ou APK.
- **Filtro de dados pessoais em duas barreiras:**
  1. o SDK é configurado para não coletar: usuário, IP, cookies, cabeçalhos e corpo das
     requisições, query string, os valores das consultas ao banco (o `sentry-sdk` 3 grava as consultas
     SQL como rastros, e no cadastro o `name` iria junto) e variáveis locais (na API), e
     print e árvore de telas (no app);
  2. o `before_send` (`scrub_event` na API, `scrubEvent` no app, com as mesmas regras)
     troca por `[removido]` todo campo cujo nome tem `password`, `senha`, `token`, `jwt`,
     `secret`, `authorization`, `cookie`, `email`, `api_key` ou `query` (a query string);
     tira a query string de todo campo terminado em `url` (inclusive das chamadas à API
     que o app registra antes do erro); apaga e-mails e `Bearer <token>` no meio de textos;
     apaga o corpo, os cookies e os cabeçalhos da requisição, e no app também os
     cabeçalhos guardados nos rastros das chamadas à API (um cabeçalho de nome qualquer
     pode levar texto livre); e apaga o usuário inteiro, inclusive o id interno.
     Nenhum dos dois lados manda usuário de propósito (a API desliga a coleta com
     `user_info: False` e o app não chama `Sentry.setUser`); o filtro garante isso mesmo
     se alguém mudar o código.
     No app, o filtro também descarta os **rastros do console**: `console.log("treino
     da", nome)` leva texto livre, sem rótulo que o filtro reconheça. Isso é feito no
     `beforeBreadcrumb` (o rastro nem é gravado) e de novo no envio. Os outros rastros
     (chamadas à API) são limpos assim que são gravados.
     A query string sai porque, na busca de exercícios, ela leva o texto digitado (`q`).
     Na API, o filtro também troca o caminho da URL pelo **padrão da rota** que o Sentry
     reconheceu (`/exercises/{exercise_id}`), ou por `(rota não encontrada)`, porque o
     caminho enviado pode ter texto digitado. E os erros do banco (módulos `sqlalchemy`,
     `psycopg` e `sqlite3`) vão só com o tipo e a pilha: a mensagem deles pode trazer os
     parâmetros da consulta e valores de linhas. A engine do SQLAlchemy também é criada
     com `hide_parameters=True`, para a mensagem já nascer sem os valores.
  A segunda barreira existe porque a primeira depende das opções do SDK, que mudam entre
  versões. Um teste da API força um erro e confere que o evento "enviado" (para um
  transporte de mentira) não tem e-mail, senha, token, o termo da busca, o texto posto
  no caminho nem o nome usado numa consulta SQL, inclusive quando é a própria consulta
  que falha.
- **Só erros:** sem medição de desempenho (`traces_sample_rate = 0`), para caber folgado
  no plano grátis.
- **Logs da API em JSON:** uma linha por requisição com `time`, `level`, `request_id`,
  `method`, `path` (o padrão da rota, como `/exercises/{exercise_id}`, ou
  `(rota não encontrada)`), `status` e `duration_ms`. Sem IP, sem query string, sem
  headers e sem corpo. Quando há exceção, o log leva o tipo e a pilha; a mensagem passa
  pelo filtro, e a dos erros do banco não vai. O log de acesso padrão do uvicorn foi
  desligado. O `request_id` volta no header `X-Request-ID` de toda resposta, inclusive no
  500 inesperado (um tratador de `Exception` monta essa resposta com o id e deixa o erro
  seguir para o uvicorn e o Sentry), e vai como tag para o Sentry: do erro no Sentry dá
  para achar a linha no log do Render.
- **No Expo Go, só erros de JavaScript.** O código do `@sentry/react-native` detecta o Expo
  Go e desliga sozinho o que é nativo (travamentos nativos e guardar o envio para depois,
  sem internet). É o que a issue pede.

## Consequências

- O time recebe e-mail quando aparece um erro novo, separado por ambiente, e consegue ligar
  o erro à requisição pelo `request_id`.
- O plano grátis tem um usuário só e não tem integrações (Discord, Slack, GitHub). O
  aviso chega ao e-mail pessoal do Gui, dono da conta, e um filtro no e-mail dele
  encaminha só os alertas dos dois projetos para um grupo com os quatro (passo a passo
  no `docs/monitoramento.md`). O grupo **não** é cadastrado na conta do Sentry, nem como
  e-mail secundário: o e-mail da conta recebe a recuperação de senha, que tem de chegar
  só ao Gui. Contas separadas pedem o plano Team.
- O Sentry é um serviço a mais nos Estados Unidos que recebe dados do app (mensagem e
  pilha do erro, modelo e sistema do celular, versão do app, padrão da rota chamada). Isso entrou
  na [política de privacidade](../privacidade.md).
- O filtro trabalha por **nome de campo**. Um dado pessoal num campo de nome inocente (por
  exemplo, `{"nome": "Ana"}`) passa. Ao criar campo novo com dado pessoal, confira se o
  nome cai no filtro ou acrescente o pedaço em `SENSITIVE_KEY_PARTS` (na API e no app).
- O plano grátis tem limite de eventos por mês. Um erro repetido em massa pode gastar a
  cota; se acontecer, ajuste os alertas ou o `sample_rate`.
- **APK (#20):** o config plugin `@sentry/react-native` ficou de fora do `app.json`. Ele
  serve para enviar os source maps na build nativa e precisa de um token do Sentry no EAS;
  sem o token, a build falha. Quem fizer o APK decide se liga (com o token) ou se vive com
  pilhas de erro do app sem os nomes originais das funções.
- Os logs em JSON ficam mais difíceis de ler a olho no terminal, em troca de serem fáceis
  de filtrar no painel do Render (por `status`, `path` ou `request_id`).
