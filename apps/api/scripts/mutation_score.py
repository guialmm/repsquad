"""Nota do teste de mutação (#54): lê a saída do `mutmut results --all true`.

Uso: uv run mutmut results --all true | uv run python scripts/mutation_score.py
Escreve uma tabela em Markdown (o CI joga no resumo da execução) e sai com erro se a
nota ficar abaixo do mínimo.
"""

import sys
from collections import Counter
from collections.abc import Iterable

MINIMUM = 85.0

# killed: algum teste pegou a mudança. survived: nenhum teste pegou (é o que falta testar).
# Os outros (timeout, suspicious...) não contam a favor nem contra.
KILLED, SURVIVED = "killed", "survived"


def count(lines: Iterable[str]) -> Counter[str]:
    statuses: Counter[str] = Counter()
    for line in lines:
        name, separator, status = line.strip().rpartition(": ")
        if separator and name:
            statuses[status] += 1
    return statuses


def score(statuses: Counter[str]) -> float:
    judged = statuses[KILLED] + statuses[SURVIVED]
    return 100.0 * statuses[KILLED] / judged if judged else 0.0


def summary(statuses: Counter[str]) -> str:
    rows = "\n".join(f"| {status} | {total} |" for status, total in sorted(statuses.items()))
    return (
        f"### Teste de mutação: nota {score(statuses):.1f}% (mínimo {MINIMUM:.0f}%)\n\n"
        f"| Resultado | Mutantes |\n|---|---|\n{rows}\n"
    )


def main() -> int:
    statuses = count(sys.stdin)
    print(summary(statuses))
    return 0 if score(statuses) >= MINIMUM else 1


if __name__ == "__main__":
    sys.exit(main())
