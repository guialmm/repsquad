# 0027. Exercícios do RepSquad na biblioteca pública

- **Data:** 2026-12-09
- **Status:** proposto
- **Issue:** [#200](https://github.com/guialmm/repsquad/issues/200)

## Contexto

A biblioteca usa uma versão fixa da free-exercise-db. Ela não inclui todas as
máquinas usadas em academias brasileiras. O catálogo precisa cobrir essas lacunas
sem vincular as entradas a contas de usuários ou alterar os IDs da fonte externa.

## Decisão

Versionar as entradas próprias em `apps/api/data/exercises_repsquad.json`.
Cada entrada tem um `source_id` estável com prefixo `repsquad:` e
`owner_id` nulo. Os primeiros exemplos são o agachamento pendular e o
agachamento com cinto na máquina, ausentes da versão fixa da base.
As descrições dos aparelhos ajudaram a confirmar as variantes e os grupos musculares.
[Agachamento pendular](https://www.panattasport.com/en/freeweight-one/pendulum-squat/)
e [agachamento com cinto](https://panattasport.com/en/free-weight-special/belt-squat).

O seed padrão usa o mesmo caminho de criação e atualização por `source_id` para
as duas fontes. O nome e os sinônimos próprios são gravados como pt-BR para
participar da busca e da ordenação. A execução com uma fonte de teste explícita
continua usando apenas os dados dessa fonte.

## Consequências

Não há migração. Rodar o seed novamente atualiza as entradas sem alterar seus IDs
no banco. Os exercícios do RepSquad podem aparecer sem imagem ou instruções até
que o projeto inclua material próprio. O prefixo permanece reservado para o
catálogo local. Se uma atualização da fonte passar a incluir o mesmo movimento,
avalie a duplicidade antes de trocar a versão fixada, preservando as referências
das rotinas e treinos existentes.
