# Monitoramento da API (saber quando ela sai do ar)

Objetivo: o time recebe um e-mail quando a API de **produção** para de funcionar, sem que
o monitor deixe a API acordada o tempo todo e gaste as horas grátis do Render.

## O que o monitor chama: `/ready`

A API tem dois endpoints de saúde (ver a seção "Deploy" do `README.md`):

| Endpoint | Olha o banco? | Quem usa |
|---|---|---|
| `/health` | não (é leve) | o app, ao abrir, para acordar a API |
| `/ready` | **sim**: responde 503 se o banco não responde em 3 s | o Render, o deploy e **o monitor** |

O monitor chama o **`/ready` de produção** (`https://<api de produção>/ready`). Assim ele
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
Isso depende da URL de produção, que sai da issue #10.

1. Crie uma conta num monitor grátis (por exemplo, o UptimeRobot).
2. Crie um monitor do tipo **HTTP(s)** com:
   - URL: `https://<api de produção>/ready`;
   - intervalo: **60 minutos**;
   - tempo limite e alertas como na seção acima.
3. Em **contatos de alerta**, cadastre o e-mail de cada pessoa do time que quer receber o
   aviso (cada um confirma o próprio e-mail).
4. Para testar o aviso: no painel do monitor, mude a URL para `https://<api de produção>/nao-existe`
   (dá 404) e espere o e-mail chegar. Depois volte para o `/ready`.
5. Anote aqui embaixo, em "Situação atual", que o monitor está ligado e quem recebe os avisos.

## Situação atual

- [ ] Monitor criado, chamando o `/ready` de produção a cada 60 minutos
- [ ] E-mails do time cadastrados e aviso testado
