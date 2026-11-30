# Identidade visual do RepSquad

O **RepSquad** usa a linguagem de um cartaz xerocado de academia. A marca combina um **R** de tinta gasta, retícula nas bordas, tipografia condensada e laranja vivo. O ícone e a abertura usam recortes da prancha aprovada. A abertura usa a arte escura com colagem, escudo e nome em recortes nos dois temas. Para ícones pequenos e na versão monocromática, o contorno do R tem prioridade sobre a textura.

| Uso | Claro | Escuro |
| --- | --- | --- |
| Fundo da tela | `#F3F1EB` | `#171717` |
| Superfície | `#FFFCF7` | `#202020` |
| Superfície alternativa | `#E8E5DD` | `#2B2B2B` |
| Texto principal | `#171717` | `#FBF8F1` |
| Texto secundário | `#595956` | `#B9B2A8` |
| Borda | `#D6D0C5` | `#49474C` |
| Ação principal | `#A63412` | `#FF682E` |
| Texto sobre ação principal | `#FFFFFF` | `#171717` |
| Acento da marca | `#FF682E` | `#FF682E` |
| Texto sobre o acento | `#171717` | `#171717` |
| Sucesso | `#17643D` | `#79D7A1` |
| Aviso | `#865000` | `#FFC36F` |
| Erro | `#A32C39` | `#FFA6AE` |

Os cabeçalhos de navegação e os títulos em destaque usam **Barlow Semi Condensed Bold**, carregada pelo `expo-font`. Se o carregamento falhar, os títulos usam a fonte do sistema em negrito. Textos corridos e controles também usam a fonte do sistema. [Licença SIL OFL 1.1](../apps/mobile/assets/fonts/OFL.txt)

| Tamanho | Exemplo |
| --- | --- |
| 28 | Título de login ou cadastro |
| 24 | Título do perfil ou de um exercício |
| 20 | Título de seção |
| 16 | Texto corrido ou botão principal |
| 14 | Rótulo, instrução ou texto secundário |
| 12 | Legenda ou mensagem de validação abaixo de um campo |

No botão **Entrar**, use a cor de ação como fundo e sua cor de texto correspondente. Em um card, use a superfície com texto principal para o título e texto secundário para informações complementares. Os avisos combinam cor com texto ou ícone.

## Exemplo de registro de treino

Na prancha de referência, **Supino reto** tem **110 kg** e **4 × 8** (séries × repetições) em números grandes sobre papel claro. O cronômetro aparece logo abaixo, com **Descanso** em grafite e **01:30** em laranja. O selo **Novo recorde** usa o mesmo acento. A textura fica nas bordas e no selo, com fundos lisos atrás dos dados.

O detalhe no Histórico usa essa composição com as cargas e repetições disponíveis. Quando elas variam, o cartão mostra um intervalo. O selo indica séries marcadas como recorde e o campo de descanso mostra um traço quando o dado não existe no histórico.

## Como conferir

- Rode também `npm run test:workout-card` para conferir o resumo de carga, séries e repetições.

- Em `apps/mobile`, rode `npm run test:theme` para conferir o mínimo de 4,5:1 nos pares de texto usados em cada tema.
- Abra o app no Expo Go e alterne o tema do celular. Confira os títulos, os botões e o carregamento com a marca. A abertura no Expo Go mostra a colagem completa dentro do app.
- Em Android e iPhone com a versão instalada do RepSquad, confira o ícone do sistema e abra o app a frio. A splash nativa é aplicada à versão distribuída pela configuração do app. [Ícones e splash no Expo](https://docs.expo.dev/develop/user-interface/splash-screen-and-app-icon/)
