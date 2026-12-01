# 0001. App em React Native com Expo e Expo Router

- **Data:** 2026-11-24
- **Status:** aceito
- **Fonte:** documento de design, seções 3 e 4

## Contexto

O time quer um app de celular de verdade, feito em React, que funcione na academia (onde
o sinal costuma ser ruim). São dois Android e um iPhone, e nada pode ser pago: sem conta
de desenvolvedor da Apple e sem lojas.

Opções consideradas: React Native + Expo, PWA (React web instalável) e React web com
Capacitor. A PWA tem uso offline e notificações limitados, principalmente no iPhone; o
Capacitor dá sensação de site e dá trabalho para empacotar.

## Decisão

App em **React Native com Expo** e TypeScript, com o **Expo Router** para a navegação.

- Android: APK gerado pelo EAS Build no plano grátis.
- iPhone: desenvolvimento e testes pelo **Expo Go**, ligado ao computador de quem testa.

## Consequências

- Os recursos importantes (cronômetro de descanso, treino sem internet, notificações
  locais) funcionam melhor no nativo do que numa PWA.
- **Só bibliotecas compatíveis com o Expo Go** podem entrar, senão o iPhone para de
  conseguir testar. O CI confere isso desde o #102.
- Bibliotecas novas entram com `npx expo install`, que escolhe a versão certa para o SDK.
- Navegação e algumas bibliotecas são diferentes das do React web.
- Usar o app na academia pelo iPhone fica fora da v1.
