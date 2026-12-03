# 0018. Versão mínima do app com o cabeçalho X-App-Version e o 426

- **Data:** 2026-12-02
- **Status:** aceito
- **PR:** #142

## Contexto

Com o APK instalado no Android (ADR 0010), alguém pode ficar meses com uma versão velha
do app. Se a API mudar de um jeito que o app antigo não entende, ele quebra sem dizer
por quê. Precisávamos de um jeito de a API avisar "este app está velho demais".

Opções consideradas:

- **Prefixo de versão na URL (`/v1/...`, `/v2/...`):** manteria as duas versões da API
  no ar ao mesmo tempo. É trabalho demais para três pessoas e um serviço grátis.
- **O app perguntar a versão mínima ao abrir (ex.: no `/health`):** só confere na
  abertura. Um app aberto há dias nunca descobriria.
- **O app mandar a versão em todo pedido e a API recusar as velhas:** confere sempre, num
  lugar só da API, sem mexer em nenhuma rota.

## Decisão

O app manda a própria versão (a do `app.json`) no cabeçalho `X-App-Version` em todo
pedido. A API lê a variável `MIN_APP_VERSION` (formato `1.2.0`). Se a versão do app for
menor, um middleware responde **426 Upgrade Required** antes de qualquer rota, com
`{"detail": "...", "min_version": "1.2.0"}`. O app mostra então a tela "Atualize o app".

Detalhes:

- **Sem cabeçalho, ou com um valor que não dá para ler, a API atende normalmente.** Assim
  o curl, os testes e os apps de antes desta regra continuam funcionando. Quem quiser
  bloquear essas versões antigas precisa esperar todo mundo ter um app que manda o
  cabeçalho.
- **`/health` e `/ready` nunca dão 426**: o Render e o "a API está no ar?" do app usam.
- **`MIN_APP_VERSION` vazio desliga a trava.** Um valor mal escrito (ex.: `1.2`) impede a
  API de subir, para um erro de digitação não desligar a trava sem ninguém ver.
- A versão é comparada como números (`1.10.0` é maior que `1.9.0`), sem pré-release.
  Cada parte tem no máximo 9 dígitos; um número maior é tratado como ilegível.

## Consequências

- Uma mudança que quebra o app antigo agora tem um caminho: sobe `MIN_APP_VERSION` no
  painel do Render, nos dois serviços, e entra no changelog (regra no `AGENTS.md`).
- Quem estiver com o app velho fica parado até instalar o APK novo. Por isso só subimos
  a versão mínima quando o app antigo realmente quebraria, nunca "por garantia".
- O 426 sai de um middleware, que o FastAPI não põe no OpenAPI sozinho. O
  `app/app_version.py` acrescenta o 426 (corpo `UpdateRequired`) em toda rota, menos
  `/health` e `/ready`, para os tipos gerados do app conhecerem a resposta.
