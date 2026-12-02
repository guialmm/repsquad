# 0011. Semana, meta coletiva e sequência do modo turma

- **Data:** 2026-12-02
- **Status:** aceito
- **PR:** meta semanal e sequência do modo turma (#19)

## Contexto

O modo turma (#19) mostra a meta semanal coletiva de treinos e a sequência de semanas
treinando. Era preciso decidir quando a semana começa e termina, quais treinos contam e o
que é uma "semana treinando". O design já fixava a semana de segunda a domingo no fuso
`America/Sao_Paulo`. O Brasil teve horário de verão até 2019, então a regra precisa
funcionar em semanas de 167 e de 169 horas.

## Decisão

- **Semana:** de segunda 00:00 a domingo 23:59 em Brasília. A segunda-feira vem do mesmo
  `week_start` das estatísticas (`app/workouts/stats.py`). Os limites são calculados em
  Brasília e convertidos para UTC antes de comparar (`app/groups/week.py`).
- **O que conta:** cada treino de quem está no grupo **agora**, pela hora de início,
  inclusive os de antes de entrar. Treino apagado não conta. Quem saiu deixa de contar.
  Treino que ainda não terminou (`end_time` depois de agora) também não conta, para uma
  data no futuro não adiantar a meta nem a sequência.
- **Meta:** um número de treinos do grupo todo na semana. Qualquer membro pode mudá-la.
- **Sequência:** semanas seguidas em que o grupo bateu a meta, contando para trás. A
  semana atual só entra depois de bater a meta. Enquanto não bate, ela está "em andamento"
  e não zera a sequência; a contagem começa na semana passada.
- A sequência é calculada na hora, a partir dos treinos. Nada fica guardado.
- **Teto de 52 semanas:** a consulta lê só as últimas 52 semanas (contando a atual), então
  a sequência vai no máximo até 52.
- Quem apagou a conta sai da lista e deixa de contar, como diz a política de privacidade.

## Consequências

- Não existe tabela nova nem tarefa agendada: mudar a regra é só mudar o código.
- Mudar a meta muda também a sequência das semanas passadas, porque a meta atual vale
  para todas. Para três amigos isso é aceitável; guardar a meta de cada semana seria
  uma tabela a mais.
- Quem entra num grupo leva junto os treinos antigos, o que pode "criar" uma sequência
  na hora. Também é aceitável para um grupo pequeno.
- A consulta não cresce com o histórico: no máximo 52 semanas de treinos dos membros
  (até 50 pessoas por grupo). O lado ruim é que um grupo com mais de um ano de sequência
  vê "52", e não o número real.
