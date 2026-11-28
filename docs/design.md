# Identidade visual do RepSquad

A marca usa um **R** inclinado e uma perna laranja. O nome exibido no app e na tela inicial do celular é **RepSquad**.

| Uso | Claro | Escuro |
| --- | --- | --- |
| Fundo da tela | `#F8F6F1` | `#141416` |
| Superfície | `#FFFFFF` | `#1E1E22` |
| Superfície alternativa | `#EEEAE2` | `#2B2A2F` |
| Texto principal | `#1B1B1D` | `#FBF8F1` |
| Texto secundário | `#595956` | `#B9B2A8` |
| Borda | `#D6D0C5` | `#49474C` |
| Ação principal | `#AA3F13` | `#FF9A61` |
| Texto sobre ação principal | `#FFFFFF` | `#21120E` |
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

## Como conferir

- Em `apps/mobile`, rode `npm run test:theme` para conferir o mínimo de 4,5:1 nos pares de texto usados em cada tema.
- Abra o app no Expo Go e alterne o tema do celular. Confira os títulos, os botões e o carregamento com a marca. O layout mostra o mesmo monograma usado na splash nativa.
- Em Android e iPhone com a versão instalada do RepSquad, confira o ícone do sistema e abra o app a frio em cada tema. A splash nativa é aplicada à versão distribuída pela configuração do app. [Ícones e splash no Expo](https://docs.expo.dev/develop/user-interface/splash-screen-and-app-icon/)
