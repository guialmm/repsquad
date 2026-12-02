# 0008. Treino sem internet com fila de envio

- **Data:** 2026-11-24
- **Status:** aceito (implementação na #12)
- **Fonte:** documento de design, seções 2 e 5 ("Treino sem internet")

## Contexto

Na academia o sinal costuma ser ruim, e a API no plano grátis do Render pode estar
dormindo (cerca de 1 minuto para acordar). Um dos anti-objetivos do projeto é **perder
dados de um treino em andamento**, seja porque o app fechou, o sinal caiu ou a bateria
acabou.

Sincronização offline completa entre dispositivos ficou fora da v1: é complexa demais
para o tamanho do time.

## Decisão

- O treino em andamento é salvo **continuamente no celular** (`expo-sqlite`) e sobrevive
  ao app ser fechado.
- O app guarda no celular as rotinas, a biblioteca de exercícios e os valores
  "anterior" da última sincronização, então dá para começar e terminar um treino sem
  sinal.
- Ao finalizar, o treino vai para uma **fila local (outbox)**, reenviada sozinha quando a
  conexão volta.
- Cada treino na fila tem um id próprio. Reenviar o mesmo treino **não duplica** nada no
  servidor.

## Consequências

- O resumo de volume e séries é calculado no próprio celular; os **recordes só aparecem
  quando o servidor confirmar** o envio.
- A API precisa aceitar reenvio do mesmo treino sem duplicar (teste exigido na #14).
- O app tem estado local para manter e testar: rascunho, cache e fila. A estratégia de
  testes inclui testes "offline" com modo avião.
- Sem sincronização entre aparelhos: o rascunho vive só no celular onde o treino começou.

## Como foi implementado (issue #13)

Detalhes que não mudam a decisão, registrados para quem for mexer depois:

- O rascunho e a fila ficam no `expo-sqlite` (`expo-sqlite/kv-store`, um banco
  "chave → texto"), separados por conta.
- O reenvio sozinho usa o `expo-network`, que vem no Expo Go: a fila é enviada quando o
  app abre ou alguém entra, quando o app volta para a tela (`AppState`) e quando a
  internet volta. Dois avisos ao mesmo tempo viram um envio só.
- Sem tarefa em segundo plano (`expo-background-task`): com o app fechado nada é enviado,
  e a fila sai na próxima vez que o app abrir. É mais simples e funciona no Expo Go.
