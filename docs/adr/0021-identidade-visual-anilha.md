# 0021. Identidade visual "Anilha" e fonte Inter

- **Data:** 2026-12-03
- **Status:** proposto
- **Substitui:** o visual "xerocado" (cartaz fotocopiado, fonte Barlow Semi Condensed)

## Contexto

O visual anterior imitava um cartaz xerocado: títulos inclinados em caixa alta, colagem de fotos e laranja forte. Ficou pesado para usar no meio do treino e difícil de ler com pressa. O time quer um app minimalista e fácil de usar, que funcione como o Hevy (inspiração de funcionamento, sem copiar marca, ícones, textos nem telas).

Opções de fonte consideradas: a fonte do sistema (sem dependência, mas diferente no iPhone, no Android e na web), uma fonte larga de display (testada e recusada pelo time: chamativa demais) e a Inter.

## Decisão

Adotar o sistema visual "Anilha", documentado em [`docs/design-system.md`](../design-system.md), com a fonte **Inter** via `@expo-google-fonts/inter`. O pacote só traz arquivos de fonte carregados pelo `expo-font`, então roda no Expo Go.

- Base neutra (giz e ferro). A cor só aparece com significado, como nas anilhas olímpicas: verde para série feita, amarelo para recorde, azul para links e foco.
- Ícone novo: a ponta de uma barra com três anilhas (vermelha, azul e amarela), uma por amigo do time.
- Todo texto passa por `src/components/text.tsx`, que escolhe o arquivo da Inter pelo `fontWeight`.

## Consequências

- O app fica igual no iPhone, no Android e na web, e as telas ganham hierarquia mais clara.
- A abertura espera as fontes carregarem (alguns milissegundos). Se falharem, o app segue com a fonte do sistema.
- Quem criar tela nova importa `Text` de `@/components/text`, e não do `react-native`. Senão o texto sai na fonte do sistema.
- As cores novas passam no teste de contraste AA (`tests/theme-contrast.test.ts`) nos dois temas.
