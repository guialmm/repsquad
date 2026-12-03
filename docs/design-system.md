# Sistema de design "Anilha"

O RepSquad é usado no meio do treino, com pressa e às vezes com a mão suada. Por isso a interface é quieta e a cor só aparece quando quer dizer alguma coisa, como as anilhas olímpicas da academia: cada cor tem um significado. Decisão e motivos: [ADR 0021](adr/0021-identidade-visual-anilha.md).

## Cores (`src/theme-colors.ts`)

| Papel | Claro | Escuro | Quando usar |
|---|---|---|---|
| `background` | `#F2F3F5` giz | `#0E0F12` | Fundo das telas |
| `surface` | `#FFFFFF` | `#17191E` | Blocos (exercício, ficha, cartão de treino) |
| `surfaceAlt` | `#E9EBEF` | `#22252C` | Campos, botões secundários, linhas alternadas |
| `controlBorder` | `#7D8390` | `#6B7180` | Borda de campos editáveis (contraste 3:1 para o campo vazio aparecer) |
| `text` / `textMuted` | `#14161B` / `#5B616E` | `#F2F3F5` / `#A0A5B1` | Texto principal e de apoio |
| `primary` | ferro `#14161B` | giz `#F2F3F5` | Ação principal da tela. Uma por tela, de preferência |
| `accent` | azul `#2747CC` | `#8AA2FF` | Links, nome do exercício, progresso, aba ativa |
| `success` / `successSoft` | verde | verde | Série feita: botão ✓ e fundo da linha |
| `record` | amarelo `#F6C21C` | igual | Recorde (troféu) |
| `danger` | vermelho | vermelho claro | Excluir, descartar, erros |

`plates` (vermelho, azul, amarelo) é só para a marca: logo e ícone. Não use essas cores em botões.

Toda cor de texto passa no contraste AA, e `controlBorder` passa nos 3:1 de componentes. Ao mudar uma cor, rode `npm test -- theme-contrast`.

## Tipografia

Uma família só: **Inter** (`@expo-google-fonts/inter`).

| Uso | Tamanho | Peso |
|---|---|---|
| Título da aba (`ScreenHeader`) | 28 | 700, espaçamento -0,6 |
| Título interno (`ScreenHeader compact`) | 22 | 700 |
| Título de bloco (`RoutineText heading`) | 18 | 700 |
| Corpo | 15–16 | 400–500 |
| Apoio e rótulos | 12–14 | 400–500 |
| Números (timer, volume, séries) | 20–26 | 700, `tabular-nums` |

Sem rótulos em caixa alta. Importe `Text` de `@/components/text`: ele troca o `fontWeight` pelo arquivo certo da Inter.

Enquanto a Inter carrega (ou se falhar), o app usa a fonte do sistema com o mesmo peso. Fora do `Text`, como em `TextInput` e cabeçalhos, use `fontFor(peso, useFontsReady())` em vez de escrever `fontFamily: "Inter_..."`.

## Forma e espaço

- Espaços: 4, 8, 16, 24, 32 (`spacing`).
- Raio por hierarquia (`radius`): bloco 22, botão 14, campo e botão pequeno 10, pílula 9999.
- Bordas finas (`StyleSheet.hairlineWidth`) em vez de sombras.

## Componentes

| Componente | Arquivo | Notas |
|---|---|---|
| `ScreenHeader` | `components/screen-header.tsx` | Título grande no topo de cada aba; `compact` em telas internas |
| `PlateMark` / `BrandMark` | `components/screen-header.tsx` | Logo desenhado em código, igual ao ícone do app |
| `RoutineButton` | `routines/ui.tsx` | `primary`, `selected`, `quiet`, `danger`, `compact`, `icon` |
| `RoutineCard` | `routines/ui.tsx` | Bloco branco; `flush` tira o padding para tabelas e listas |
| `FilterChips` | `components/filter-chips.tsx` | Pílulas; a escolhida fica em ferro |
| Linha de série | `workouts/live-sets.tsx` | Série · Anterior · kg · Reps · ✓. Tocar no número abre tipo, RPE e salvar |
| Barra de descanso | `workouts/rest-timer.tsx` | Fixa embaixo da tela, com progresso em azul |

## Ícone

Gerado em código: a ponta de uma barra com três anilhas (vermelha, azul, amarela) sobre fundo ferro `#14161B`. Arquivos em `apps/mobile/assets/images/` (`icon.png`, `android-icon-*.png`, `splash-icon.png`, `favicon.png`).
