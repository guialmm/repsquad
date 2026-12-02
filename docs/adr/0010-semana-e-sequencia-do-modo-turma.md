# 0010. Semana, meta coletiva e sequência do modo turma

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
- **Meta:** um número de treinos do grupo todo na semana. Qualquer membro pode mudá-la.
- **Sequência:** semanas seguidas em que o grupo bateu a meta, contando para trás. A
  semana atual só entra depois de bater a meta. Enquanto não bate, ela está "em andamento"
  e não zera a sequência; a contagem começa na semana passada.
- A sequência é calculada na hora, a partir dos treinos. Nada fica guardado.

## Consequências

- Não existe tabela nova nem tarefa agendada: mudar a regra é só mudar o código.
- Mudar a meta muda também a sequência das semanas passadas, porque a meta atual vale
  para todas. Para três amigos isso é aceitável; guardar a meta de cada semana seria
  uma tabela a mais.
- Quem entra num grupo leva junto os treinos antigos, o que pode "criar" uma sequência
  na hora. Também é aceitável para um grupo pequeno.
- A consulta lê todos os treinos dos membros. Com muitos anos de treino, dá para limitar
  às últimas N semanas.
