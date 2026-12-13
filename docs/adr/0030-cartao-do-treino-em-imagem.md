# 0030. Cartão do treino em imagem

- **Data:** 2026-12-12
- **Status:** proposto
- **PR:** #238

## Contexto

Queremos compartilhar o resultado do treino como imagem (cartão com fundo escolhido ou foto
do usuário), para postar em redes sociais. Restrição do projeto: só bibliotecas que rodam no
Expo Go. Alternativas: gerar a imagem no servidor (custo e latência, e a foto teria de subir),
ou desenhar em canvas nativo (mais código).

## Decisão

Três bibliotecas oficiais do Expo/Software Mansion, todas compatíveis com o Expo Go:

- `react-native-view-shot`: transforma a view do cartão em PNG, no próprio aparelho;
- `expo-sharing`: abre a folha de compartilhar do sistema com o arquivo;
- `expo-image-picker`: escolhe a foto de fundo na galeria.

Tudo acontece no aparelho. A foto escolhida não é enviada para a API nem guardada.

## Consequências

- Nenhuma mudança na API nem no banco.
- O app ganha três dependências para manter atualizadas junto com o SDK do Expo.
- "Salvar na galeria" não foi incluído: pede `expo-media-library` e permissões extras. Dá para
  salvar pela própria folha de compartilhar do sistema.
