# 0017. Teste de mutação nos cálculos com mutmut

- **Data:** 2026-12-03
- **Status:** aceito
- **PR:** #152 (issue #54)

## Contexto

Os cálculos da API (recordes, séries por grupo muscular e parser da ficha) têm cobertura perto de 100%. Mas cobertura só diz que a linha rodou, não que algum teste conferiu o resultado. Um erro como trocar `>` por `>=` no "bateu o recorde?" pode passar por todos os testes.

O teste de mutação responde a essa pergunta: ele muda o código de propósito e vê se algum teste falha.
- **mutmut:** a ferramenta mais usada em Python. Roda com o `pytest` que já temos e, na versão atual (3.10), também no Windows, que é onde o time programa.
- **cosmic-ray:** é mais configurável, mas pede um banco de sessão e mais passos para rodar.

## Decisão

Usar o **mutmut** (só como dependência de desenvolvimento) nos três módulos de cálculo, com nota mínima de **85% em cada módulo**. Ele roda toda semana e sob demanda no GitHub Actions, com a nota no resumo da execução.

- **Módulos e testes:** ficam no `[tool.mutmut]` do `pyproject.toml`. Só entram os testes unitários e de propriedades desses módulos, sem banco, para a rodada caber em poucos minutos.
- **A nota:** é `mortos / (mortos + sobreviventes)`. Mutantes "suspeitos" ou que estouram o tempo não contam a favor nem contra. A nota é calculada por módulo, e todos precisam passar do mínimo (um módulo sem resultado avaliado também falha). Quem calcula é o `scripts/mutation_score.py`.

## Consequências

- A primeira rodada deu 93% (364 de 391). Os sobreviventes mostraram lacunas reais, que viraram testes:
  - a carga zero no 1RM;
  - o arredondamento "meio grama para cima";
  - a mensagem de erro;
  - um item desconhecido escondendo os seguintes no parser.

  Com esses testes, a nota foi para 99% (380 de 384). Os 4 sobreviventes não mudam o comportamento, por exemplo um `count=1` num regex que só pode casar no começo da linha.
- É lento (uns 10 minutos), então não roda a cada PR. Um teste fraco pode levar até uma semana para aparecer na nota.
- Módulo de cálculo novo precisa entrar na lista do `pyproject.toml`, senão fica de fora.
- Alguns mutantes não mudam o comportamento e nunca morrem. A nota mínima de 85%, e não 100%, deixa espaço para eles.
