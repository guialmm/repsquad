# 0014. Ranking do modo turma calculado a partir das séries

- **Data:** 2026-12-02
- **Status:** aceito
- **PR:** ranking do modo turma (#19)

## Contexto

O ranking do modo turma (#19) compara o melhor 1RM estimado de cada membro num exercício.
A #14 (recordes) vai criar a tabela `personal_record` (PR #128), mas ela ainda não está na
`main`, e os recordes só passam a ser gravados quando o "finalizar treino" calcular cada um.
Treinos salvos antes disso não teriam recorde guardado.

## Decisão

O ranking é calculado **na hora, a partir das séries gravadas** (`workout_set`), com as
mesmas funções dos recordes: `best_by_exercise` e `estimated_1rm` (Epley) de
`app/workouts/records.py`. A ordenação fica em `app/groups/ranking.py`: do maior para o
menor, empate divide a posição (1, 1, 3) e o desempate de exibição é pelo nome.

- Valem as regras dos recordes: aquecimento, carga zero e série sem reps não contam.
- Só contam treinos já terminados (`end_time` até agora), como na meta semanal (ADR 0011):
  uma data no futuro não vale marca.
- A carga é a digitada. Em halteres por lado (`per_side`), é a de um lado só, igual aos
  recordes.
- Contam os membros atuais, e só exercícios que a pessoa enxerga (da biblioteca ou dela).

## Consequências

- Funciona já, sem esperar a #14, e inclui os treinos antigos.
- O ranking e o recorde pessoal usam a mesma fórmula, então os números batem.
- A consulta lê todas as séries do exercício dos membros. Para um grupo de três pessoas
  isso é pouco. Se ficar pesado, dá para trocar pela tabela `personal_record` sem mudar a
  resposta da API.
