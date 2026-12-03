# 0019. Identidade do rascunho de treino

- **Data:** 2026-12-03
- **Status:** proposto
- **Issue:** [#11](https://github.com/guialmm/repsquad/issues/11)

## Contexto

O treino pode começar offline. O contrato usa um UUID criado no celular para que a fila possa reenviar o mesmo treino sem duplicá-lo. O armazenamento local por conta já foi definido no [ADR 0008](0008-offline-com-fila.md).

## Decisão

Gerar o UUID com `expo-crypto` ao iniciar e gravá-lo no SQLite junto com o horário de início em ISO 8601 (UTC) e os dados do rascunho. O módulo é compatível com o [Expo Go no SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/crypto/).

## Consequências

O treino conserva o identificador e o horário quando o app é reaberto. Ao finalizar, o envio usa o mesmo UUID. A dependência acompanha a versão indicada pelo SDK do Expo.
