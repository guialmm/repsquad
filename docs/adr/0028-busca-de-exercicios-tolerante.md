# 0028. Busca de exercícios: palavras soltas, erro de digitação e populares primeiro

- **Data:** 2026-12-10
- **Status:** proposto

## Contexto

A busca exigia o texto inteiro dentro de um único nome ou sinônimo: "supino halter"
não achava "Supino reto com halteres", e uma letra errada ("supinno") não achava nada.
Além disso, a lista seguia só a ordem alfabética, então o supino reto com barra ficava
atrás de "Supino afundo" e de variações pouco usadas.

## Decisão

- **Palavras soltas:** a busca separa o texto em palavras, tira as que não ajudam
  ("com", "de", "na"), põe no singular ("halteres" → "halter") e exige que **cada**
  palavra apareça no nome, na tradução ou em um sinônimo, em qualquer ordem.
- **Erro de digitação:** só quando nada é achado, cada palavra que a biblioteca não conhece
  é trocada pela mais parecida (`difflib`, limiar 0,75, palavras com 4 letras ou mais) e a
  busca roda de novo. Sem extensão do Postgres e sem migração.
- **Nome exato primeiro:** se o texto digitado é, por inteiro, o nome ou um sinônimo, esse exercício vem antes dos populares ("tríceps testa com barra" não perde para a variante "com barra W").
- **Populares primeiro:** `app/exercises/popular.py` guarda uma lista ordenada de `source_id`.
  Entre os resultados, quem está na lista sobe, na ordem dela; o resto segue em ordem
  alfabética. Não há aba nem seção separada. Os exercícios próprios da pessoa e os sem
  tradução mantêm o lugar de antes.

## Consequências

- Sem migração e sem dependência nova. A lista de populares é um chute do time: para
  mudar, basta editar o arquivo.
- A correção carrega as palavras de todos os nomes visíveis, mas só nas buscas que não
  acharam nada. Se o custo pesar, dá para guardar o vocabulário em cache ou trocar por
  `pg_trgm` (aí sim com migração própria).
- A correção pode trocar uma palavra rara por outra parecida; como só entra quando a busca
  original veio vazia, o pior caso é mostrar um resultado próximo em vez de nenhum.
