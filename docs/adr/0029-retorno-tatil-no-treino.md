# 0029. Retorno tátil no treino

- **Data:** 2026-12-11
- **Status:** proposto
- **Issue:** #49

## Contexto

Durante o treino, um toque leve permite confirmar que a série foi registrada ou
que o descanso acabou sem precisar olhar para o celular. O recurso precisa
funcionar no Expo Go em Android e iPhone.

## Decisão

Usar `expo-haptics` para a confirmação de série e o fim do descanso com o app
em primeiro plano. O Expo Go do SDK 58 inclui o módulo. Para o aviso em segundo
plano, manter a notificação de descanso que o app já agenda.

## Consequências

O feedback tátil depende do aparelho e de suas configurações. O app continua
mostrando a confirmação e o cronômetro quando a vibração está indisponível.
A validação do toque em Android e iPhone é feita no Expo Go.
