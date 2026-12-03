# 0020. Aviso local do descanso no treino

- **Data:** 2026-12-03
- **Status:** proposto
- **Issue:** [#12](https://github.com/guialmm/repsquad/issues/12)

## Contexto

O descanso precisa continuar enquanto o app está em segundo plano. O intervalo do JavaScript pode parar nessa situação. O time testa pelo Expo Go.

## Decisão

Guardar o instante em que o descanso termina durante a sessão e recalcular a contagem a partir do relógio do aparelho. Agendar um único aviso local com `expo-notifications`, compatível com [Expo Go no SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/). Cada ajuste substitui o aviso anterior. Ao pular ou descartar o treino, o app cancela o aviso.

## Consequências

A contagem continua disponível com a permissão de notificação desativada. A entrega em segundo plano depende das permissões e da política de bateria do aparelho. O relógio do treino é a referência para o tempo restante.
