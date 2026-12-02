# 0010. APK do Android com EAS Build e um perfil por API

- **Data:** 2026-12-02
- **Status:** aceito
- **PR:** #130 (issue #20)

## Contexto

Dois do time usam Android e querem o app instalado de verdade, sem depender do Expo Go e
de um computador ligado. Restrições: custo zero, ninguém do time tem Android Studio
configurado, e um dos três continua testando no iPhone com o Expo Go.

Opções consideradas:

- **Build local** (`npx expo run:android` ou Gradle): exige Android Studio, JDK e SDK em
  cada máquina. Pesado para um time iniciante.
- **EAS Build no plano grátis:** o build roda nos servidores da Expo, gera um link para
  instalar e guarda a chave de assinatura. Tem fila e limite mensal de builds, suficiente
  para o nosso ritmo.
- **Play Store:** taxa de cadastro e revisão a cada versão. Fora do escopo agora.

A outra escolha é **para qual API** o APK aponta. A produção guarda os treinos de verdade; a
dev recebe cada merge na `main` e pode estar quebrada ou ser zerada.

## Decisão

Usar o **EAS Build**, com três perfis no `apps/mobile/eas.json`:

- `preview`: APK (`android.buildType: "apk"`, `distribution: "internal"`) apontando para a
  **API de produção**. É o APK que os amigos instalam e usam na academia, então os
  treinos precisam ficar no banco de produção.
- `development`: APK igual, mas apontando para a **API de dev**, para testar um build
  antes de soltar para todo mundo. Ele tem `APP_VARIANT=development`, e o `app.config.ts`
  troca o pacote para `com.guialmm.repsquad.dev` e o nome para "RepSquad (dev)". Assim os
  dois APKs ficam instalados lado a lado, e um nunca substitui o outro levando junto o
  login, o rascunho e a fila de treinos da outra API. Não usa `expo-dev-client`: no dia a
  dia, o Expo Go cumpre esse papel, e o app só usa bibliotecas que rodam nele.
- `production`: AAB (o padrão), apontando para a produção, guardado para uma loja no futuro.

A URL vai no campo `env` de cada perfil, como `EXPO_PUBLIC_API_URL`. Toda variável
`EXPO_PUBLIC_*` nova que o app ler (como o DSN do Sentry) também precisa entrar ali. Ela não é segredo
(qualquer um vê dentro do APK), então pode ficar no repositório, e quem revisa vê no PR
para onde cada build aponta. O `.env` local não vai para o build, porque está no
`.gitignore`.

Versões: `cli.appVersionSource: "remote"` e `autoIncrement` no `preview` e no `production`.
O `versionCode` do Android fica guardado na Expo e sobe sozinho a cada build. O nome da
versão (`expo.version`) continua vindo do `app.json`, que o Release Please atualiza.

O pacote do Android é `com.guialmm.repsquad`.

## Consequências

- Gerar um APK é um comando só, sem Android Studio. Só quem tem a conta na Expo (o
  guialmm) gera, até a #77 automatizar isso com um `EXPO_TOKEN` no CI.
- O `app.json` continua sendo a configuração principal; o `app.config.ts` só aplica a
  variante de dev em cima dele. O Release Please segue atualizando a versão no `app.json`.
- O `android.package` **não pode mudar** depois que alguém instalou: com outro pacote, o
  Android trata como outro app e os dados do antigo não passam para o novo.
- A chave de assinatura fica na conta da Expo. Perder a conta significa que os APKs novos
  não instalam por cima dos antigos.
- O `versionCode` não aparece no `app.json`. Para consultar ou corrigir, use
  `npx eas-cli@latest build:version:get` / `build:version:set`.
- Trocar a URL da API exige um APK novo (ou, depois da #63, um EAS Update), porque
  `EXPO_PUBLIC_*` é gravada no JavaScript na hora do build.
- O `runtimeVersion` fica para a #63, junto com o `expo-updates`; a política
  `appVersion` combina com o Release Please, porque cada versão nova vira um runtime novo.
- A #62 (aviso de "atualize o app") pode usar o `expo.version` como a versão mandada à API.
