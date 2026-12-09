# Monitoramento da API (saber quando ela sai do ar)

Objetivo: o time recebe um e-mail quando a API de **produção** para de funcionar, sem que
o monitor deixe a API acordada o tempo todo e gaste as horas grátis do Render.

## O que o monitor chama: `/ready`

A API tem dois endpoints de saúde (ver a seção "Deploy" do `README.md`):

| Endpoint | Olha o banco? | Quem usa |
|---|---|---|
| `/health` | não (é leve) | o app, ao abrir, para acordar a API |
| `/ready` | **sim**: responde 503 se o banco não responde em 3 s | o Render, o deploy e **o monitor** |

O monitor chama o **`/ready` de produção** (`https://repsquad-api.onrender.com/ready`). Assim ele
avisa tanto se a API cair quanto se ela perder o banco (por exemplo, um `DATABASE_URL`
errado). O `/health` responderia "ok" nesse segundo caso.

A API de **dev** não é monitorada: ela muda a cada merge e pode ficar fora do ar sem
afetar quem usa o app na academia.

## De quanto em quanto tempo: **a cada 60 minutos**

O plano grátis do Render **dorme depois de 15 minutos sem uso** e leva cerca de 1 minuto
para acordar. Toda chamada do monitor acorda a API, e ela fica acordada por mais 15 minutos.
As **750 h grátis por mês são somadas entre dev e produção**.

| Intervalo | O que acontece com a produção | Horas por mês (só o monitor) |
|---|---|---|
| a cada 5 ou 10 min | **nunca dorme** | ~730 h: quase todo o limite, e não sobra para a dev |
| a cada 15 min | quase nunca dorme | ~730 h |
| **a cada 60 min** | acorda ~16 min por hora e dorme o resto | **~195 h** |
| a cada 6 h | quase sempre dormindo | ~32 h, mas um problema pode levar 6 h para ser visto |

**Escolha: 60 minutos.** Um problema é percebido em até 1 hora, e sobram mais de 500 h
para a dev e para o uso de verdade. O mesmo vale para o banco: o `/ready` faz uma consulta
no Neon, então intervalos curtos também manteriam o banco acordado e gastariam a cota
mensal de computação do Neon.

Se o time quiser saber mais rápido, a troca é direta: menos minutos entre as checagens,
mais horas gastas. Mude esta tabela junto, para a decisão ficar registrada.

## Cuidado com o "acordar"

Como a API costuma estar dormindo quando o monitor chama, a primeira resposta pode levar
cerca de 1 minuto. Para não receber alarme falso:

- use o **maior tempo limite** que o serviço de monitor permitir;
- se ele for menor que ~1 minuto, configure para **só avisar depois de 2 checagens seguidas
  com falha**, se o serviço tiver essa opção;
- nos primeiros dias, confira se chegou algum alarme falso logo depois de a API acordar.

## Como configurar (uma vez, feito por uma pessoa do time)

Criar conta e cadastrar e-mails é sempre feito pela própria pessoa, nunca por uma IA.

1. Crie uma conta num monitor grátis (por exemplo, o UptimeRobot).
2. Crie um monitor do tipo **HTTP(s)** com:
   - URL: `https://repsquad-api.onrender.com/ready`;
   - intervalo: **60 minutos**;
   - tempo limite e alertas como na seção acima.
3. Em **contatos de alerta**, cadastre o e-mail de cada pessoa do time que quer receber o
   aviso (cada um confirma o próprio e-mail).
4. Para testar o aviso: no painel do monitor, mude a URL para `https://repsquad-api.onrender.com/nao-existe`
   (dá 404) e espere o e-mail chegar. Depois volte para o `/ready`.
5. Anote aqui embaixo, em "Situação atual", que o monitor está ligado e quem recebe os avisos.

## Situação atual

- [x] Monitor criado no UptimeRobot (plano grátis, conta do Pedro), chamando o `/ready` de
  produção a cada 60 minutos, com tempo limite de 60 s (o maior do plano grátis)
- [x] Aviso testado em 02/12/2026: com a URL trocada para `/nao-existe`, o monitor marcou
  "Down" e abriu um incidente; de volta no `/ready`, voltou para "Up"
- [x] O aviso chega ao time pelo grupo `repsquad-alertas@googlegroups.com` (#57). No plano
  grátis, o UptimeRobot só avisa o e-mail do dono da conta (o Pedro): avisar outras
  pessoas exige convidá-las para o time da conta, recurso dos planos pagos. Por isso o
  Gmail do Pedro tem um filtro com **De:** `alert@uptimerobot.com` e **Assunto:**
  `repsquad-api` que **encaminha para** o grupo. Só os avisos de queda e volta dos
  monitores são encaminhados; e-mails da conta (recuperação de senha, novidades) vêm de
  outros remetentes ou não têm o nome do monitor no assunto, e ficam só com o Pedro
- O grupo foi criado pelo Pedro no Google Groups, com "Quem pode postar" em "Qualquer
  pessoa na Web": o encaminhamento mantém o remetente original, e com "só participantes"
  os avisos seriam barrados. É o mesmo grupo dos alertas do Sentry (passo 8 abaixo).
  Quem entra no time precisa ser adicionado ao grupo (**Participantes → Adicionar
  participantes**, feito pelo Pedro)

# Erros da API e do app (Sentry)

O monitor acima só diz se a API está no ar. Para saber **qual erro** aconteceu (um 500 na
API ou um erro no app), a API e o app mandam os erros para o [Sentry](https://sentry.io),
no plano grátis. Por que o Sentry e o que é filtrado antes do envio:
[ADR 0012](adr/0012-sentry-e-logs-em-json.md).

Sem a chave do Sentry (o **DSN**), nada é enviado: a API e o app funcionam normalmente.

## Como configurar (uma vez, feito pelo Gui)

Criar conta, convidar pessoas e mexer nos painéis do Render e do GitHub é sempre feito pela
própria pessoa, nunca por uma IA.

1. **Conta:** crie uma conta grátis em [sentry.io](https://sentry.io) (plano Developer)
   e uma organização, por exemplo `repsquad`. O plano grátis tem **um usuário só**: a
   conta é do Gui, **com o e-mail pessoal dele**, e o resto do time recebe os alertas por
   um grupo de e-mail (passo 8), sem precisar de vaga. Na hora de escolher onde os dados ficam,
   escolha **Estados Unidos** (é o que a política de privacidade diz).
2. **Dois projetos**, um para cada lado:
   - **`repsquad-api`**, plataforma **FastAPI**;
   - **`repsquad-app`**, plataforma **React Native**.
   Pule as telas de "instalar o SDK": o código já está pronto.
3. **Pegue os DSNs:** em cada projeto, **Settings → Client Keys (DSN)**. Copie o DSN, que
   tem a cara de `https://abc123@o123.ingest.us.sentry.io/456`. O DSN não é senha (o do
   app vai dentro do APK), mas não precisa ficar no GitHub.
4. **Render (API):** no painel do Render, em cada serviço, **Environment**:
   - `repsquad-api-dev`: `SENTRY_DSN` = DSN do projeto `repsquad-api`;
   - `repsquad-api`: `SENTRY_DSN` = o mesmo DSN.
   O `SENTRY_ENVIRONMENT` (`dev` e `production`) já vem do `render.yaml`; se o Blueprint
   não o criou, acrescente à mão. Salve: o Render reinicia a API. O mesmo projeto recebe
   os dois ambientes, e o painel do Sentry separa por **Environment**.
5. **App (`.env` de quem quiser ver os erros do Expo Go):** em `apps/mobile/.env`,
   `EXPO_PUBLIC_SENTRY_DSN` = DSN do projeto `repsquad-app`. Reinicie o `npx expo start`.
   Sem essa linha, os erros do seu celular não vão para o Sentry (o normal para testar).
6. **API na sua máquina:** deixe `SENTRY_DSN` vazio no `apps/api/.env`. Só preencha para
   testar o envio, e com `SENTRY_ENVIRONMENT=local`, para não misturar com o `dev`.
7. **GitHub:** hoje não precisa de nada: o CI roda sem DSN e não envia nada. Quando o APK
   (#20) for ligado ao Sentry, o `EXPO_PUBLIC_SENTRY_DSN` entra no `env` de cada perfil
   do `apps/mobile/eas.json`, como a URL da API (o `.env` não vai para o APK; ver o
   [ADR 0010](adr/0010-apk-com-eas-build.md)). A integração do GitHub no Sentry (ligar
   cada erro a um commit) não entra no plano grátis.
8. **Alertas por e-mail para o time (sem vaga a mais):** o plano grátis não deixa
   convidar ninguém nem mandar alerta para Discord ou Slack (as integrações são de plano
   pago). O jeito grátis é **encaminhar só os e-mails de alerta** do Gui para um grupo
   de e-mail do time.

   **O grupo nunca entra na conta do Sentry**, nem como e-mail principal nem como
   secundário: o e-mail da conta recebe a recuperação de senha, e ela não pode chegar
   ao time inteiro. A conta fica só com o e-mail pessoal do Gui. O Sentry tem uma opção
   "Email Routing" nas notificações, mas a documentação não diz se ela manda os avisos de
   um projeto para outro endereço, e ela exigiria confirmar o grupo na conta. Por isso
   o guia não usa essa opção.
   1. crie um grupo, por exemplo no [Google Groups](https://groups.google.com)
      (`repsquad-alertas@googlegroups.com`), e adicione os e-mails dos quatro;
   2. em cada projeto do Sentry, **Alerts**: confira que existe uma regra para "**A new issue is
      created**" que avisa por e-mail (se não existir, crie uma com essa condição e a
      ação de notificar por e-mail). O aviso chega no e-mail pessoal do Gui;
   3. force um erro (passo 9) e abra o e-mail de alerta que chegou. Anote o **remetente**
      e confira que o **assunto** traz o nome do projeto (`repsquad-api` ou
      `repsquad-app`);
   4. no Gmail do Gui, **Configurações → Encaminhamento e POP/IMAP → Adicionar um
      endereço de encaminhamento**, com o e-mail do grupo. O código de confirmação chega
      no grupo; quem receber passa o código para o Gui;
   5. crie um filtro (**Pesquisar e-mails → Mostrar opções de pesquisa**) com
      **De:** o remetente anotado e **Assunto:** `repsquad-api OR repsquad-app`, e escolha
      **Encaminhar para** o e-mail do grupo. Só os alertas dos dois projetos são
      encaminhados; e-mails da conta (recuperação de senha, confirmação de e-mail,
      cobrança) não têm o nome dos projetos no assunto e ficam só com o Gui. Se algum
      e-mail da conta tiver esse nome no assunto, acrescente ao filtro, em **Não contém**,
      as palavras dele (por exemplo, `senha password recovery`).
   Se o time quiser contas separadas (cada um com o seu login e a sua configuração de
   avisos), o mais barato é o plano **Team** (US$ 29 por mês em dez/2026, usuários
   ilimitados). Aí sim: **Settings → Members** e convide LGvinagre, MarcosBertamini e
   PedroSouza347.
9. **Teste:** com o DSN no `apps/mobile/.env`, faça o app dar um erro de JavaScript e
   confira que ele aparece no projeto `repsquad-app`, com ambiente `dev`, **sem** e-mail,
   senha ou token, e que o e-mail de alerta chegou para **as quatro pessoas** pelo grupo
   (cada uma confirma). Peça também uma recuperação de senha de teste no Sentry e
   confira que ela chegou **só** ao Gui, não ao grupo. Para a API, espere o primeiro 500 de
   verdade ou rode o teste `uv run pytest tests/test_observability.py` (ele usa um envio
   de mentira, não manda nada).
10. Marque em "Situação do Sentry" abaixo.

## Logs da API

Cada requisição vira uma linha JSON no log do Render (**Logs** no painel do serviço):

```json
{"time": "2026-12-02T04:16:24+00:00", "level": "info", "logger": "app.requests", "message": "requisição", "request_id": "f43b294f...", "method": "GET", "path": "/health", "status": 200, "duration_ms": 6.9}
```

O `path` é o padrão da rota (`/exercises/{exercise_id}`, não `/exercises/42`), ou
`(rota não encontrada)` num 404 de endereço que não existe. Sem IP, sem query string, sem
headers e sem corpo. Erros do banco aparecem só com o tipo e a pilha. Para achar a
requisição de um erro do Sentry, copie a tag `request_id` do erro e busque no log do
Render. O app também recebe o id no header `X-Request-ID` de toda resposta, inclusive no
erro 500 inesperado.

## Situação do Sentry

- [ ] Conta e os dois projetos criados
- [ ] `SENTRY_DSN` configurado nos dois serviços do Render
- [ ] Grupo de e-mail do time recebendo os alertas e alerta de erro novo testado
