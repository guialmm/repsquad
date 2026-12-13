# 0031. Contagem ao vivo na notificação do Android

- **Data:** 2026-12-12
- **Status:** proposto
- **PR:** a definir

## Contexto

O descanso entre séries precisa aparecer na barra de notificações do Android com a contagem
regressiva rodando e botões para −15 s, +15 s e Pular, mesmo com o app em segundo plano.
O `expo-notifications` (ADR do aviso de descanso) só agenda uma notificação fixa: não tem
cronômetro nem se atualiza sozinho. A regra do projeto é usar só bibliotecas que rodam no
Expo Go; esta funcionalidade não é possível assim.

## Decisão

Usar a `react-native-notify-kit` (continuação mantida do Notifee) **só no Android**, para uma
notificação fixa com cronômetro regressivo (o próprio Android desenha o relógio) e três
botões. O aviso sonoro do fim do descanso continua com o `expo-notifications`.

Esta é uma **exceção à regra do Expo Go**, limitada a este recurso:

- a biblioteca é carregada só no Android e fora do Expo Go; no iPhone e no Expo Go o código
  não faz nada (o resto do app continua igual);
- no Android, o recurso só existe num APK gerado pelo EAS (`preview`/`production`).

## Consequências

- Quem usa Expo Go no Android não vê a contagem ao vivo; o APK do time vê.
- O APK precisa ser refeito para ter o recurso (o Metro/Expo Go não traz código nativo).
- Mais uma dependência nativa para manter junto com as atualizações do SDK do Expo e do
  React Native. A biblioteca declara suporte a RN ≥ 0.73; testamos nesta versão só em build
  local (ver o PR).
- Os botões da notificação funcionam enquanto o app está vivo (a tela do treino ajusta o
  descanso). Se o Android matar o app, a notificação some junto no fim do descanso e os
  botões deixam de ter efeito.
