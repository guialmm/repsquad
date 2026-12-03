# 0023. Dois processos (workers) na API

- **Data:** 2026-12-03
- **Status:** proposto
- **PR:** a preencher
- **Issue:** [#170](https://github.com/guialmm/repsquad/issues/170)

## Contexto

A meta da #33 é ter pelo menos 95% das respostas abaixo de 300 ms com 30 sessões
autenticadas. A #170 mediu 93,78%, e as rotas mais lentas foram `POST /workouts`,
`GET /exercises` e `GET /routines`.

A API rodava num processo Python só (`fastapi run` sem `--workers`). Durante a carga,
esse processo ficava perto de 100% de um núcleo da CPU. Os pedidos esperavam numa fila
enquanto o banco estava quase parado: na medição, o tempo somado das consultas foi
cerca de 20 s contra 310 s de tempo de resposta. Python roda um pedido de cada vez por
processo (por causa do GIL), então mais threads não resolvem.

Os PRs #182 e #183 cortaram consultas da busca de exercícios e do salvar treino. Cada
rota ficou uns 15% mais rápida, mas a carga completa continuou abaixo da meta (91% e
87% nas duas rodadas).

Opções consideradas:

- **Continuar cortando trabalho por pedido:** ajuda, mas o ganho de cada corte é pequeno
  perto da fila no processo único.
- **Plano pago no Render, com mais CPU:** custa dinheiro, e o projeto usa só o plano
  grátis.
- **Mais de um processo na mesma máquina:** o `fastapi run` já tem a opção `--workers`.
  Cada processo atende pedidos ao mesmo tempo que os outros. O custo é a memória de
  cada processo.

## Decisão

Subir a API com 2 processos: `fastapi run ... --workers ${WEB_CONCURRENCY:-2}` no
`render.yaml`, nos dois serviços (dev e produção). O número pode mudar pela variável
`WEB_CONCURRENCY` no painel do Render, sem PR.

Nada na API guarda estado na memória do processo. O limite de tentativas de login fica
no banco, e o `/ready` tem uma trava por processo, que continua funcionando com dois.

## Consequências

- **Velocidade:** na carga local com 30 sessões, alternando as versões, os 2 processos
  deram 97,79% e 99,11% das respostas abaixo de 300 ms (p95 de 190 ms e 150 ms). Com 1
  processo, as mesmas rodadas deram 65,34% e 98,37%: o processo único varia muito
  conforme a máquina, e com 2 a folga fica maior.
- **Memória:** cada processo usou cerca de 100 a 160 MB, e o processo que vigia os dois
  cerca de 30 MB. São perto de 300 MB, dentro dos 512 MB do plano grátis do Render, mas
  com menos sobra. Se aparecer falta de memória no Render (o serviço reinicia sozinho),
  ponha `WEB_CONCURRENCY=1` no painel e volte a discutir.
- **Conexões com o banco:** cada processo tem o próprio pool de conexões, então o
  máximo de conexões dobra. A URL "pooled" do Neon aguenta isso com folga.
- **CPU do Render:** o plano grátis divide uma fração de CPU. Na máquina de
  desenvolvimento os dois processos rodam em núcleos diferentes; no Render o ganho pode
  ser menor. Vale medir de novo depois do deploy, com a carga apontando para a API de dev.
- **Subida:** cada processo carrega o app, então a subida depois de dormir fica um
  pouco mais lenta.
