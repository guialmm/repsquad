"""Nota do teste de mutação (#54): lê a saída do `mutmut results --all true`.

Uso: uv run mutmut results --all true | uv run python scripts/mutation_score.py
Escreve uma tabela em Markdown (o CI joga no resumo da execução) e sai com erro se a
nota de algum módulo ficar abaixo do mínimo ou se algum módulo vier sem mutantes avaliados.
"""

import sys
import tomllib
from collections import Counter
from collections.abc import Iterable
from pathlib import Path

MINIMUM = 85.0
PYPROJECT = Path(__file__).resolve().parent.parent / "pyproject.toml"

# killed: algum teste pegou a mudança. survived: nenhum teste pegou (é o que falta testar).
# Os outros (timeout, suspicious...) não contam a favor nem contra.
KILLED, SURVIVED = "killed", "survived"


def expected_modules(pyproject: Path = PYPROJECT) -> tuple[str, ...]:
    """Os módulos do `only_mutate`: `app/workouts/records.py` vira `app.workouts.records`."""
    config = tomllib.loads(pyproject.read_text(encoding="utf-8"))["tool"]["mutmut"]
    return tuple(path.removesuffix(".py").replace("/", ".") for path in config["only_mutate"])


def count(lines: Iterable[str]) -> dict[str, Counter[str]]:
    """Conta os resultados por módulo. `app.a.b.x_f__mutmut_1: killed` é do módulo `app.a.b`."""
    modules: dict[str, Counter[str]] = {}
    for line in lines:
        name, separator, status = line.strip().rpartition(": ")
        module = name.rpartition(".")[0]
        if separator and module:
            modules.setdefault(module, Counter())[status] += 1
    return modules


def score(statuses: Counter[str]) -> float:
    judged = statuses[KILLED] + statuses[SURVIVED]
    return 100.0 * statuses[KILLED] / judged if judged else 0.0


def judged(statuses: Counter[str]) -> int:
    return statuses[KILLED] + statuses[SURVIVED]


def passed(modules: dict[str, Counter[str]], expected: Iterable[str]) -> bool:
    return all(
        judged(statuses := modules.get(module, Counter())) and score(statuses) >= MINIMUM
        for module in expected
    )


def summary(modules: dict[str, Counter[str]], expected: Iterable[str]) -> str:
    rows = []
    for module in sorted({*expected, *modules}):
        statuses = modules.get(module, Counter())
        ok = judged(statuses) and score(statuses) >= MINIMUM
        nota = f"{score(statuses):.1f}%" if judged(statuses) else "sem resultados"
        others = sum(statuses.values()) - judged(statuses)
        rows.append(
            f"| {module} | {nota} | {statuses[KILLED]} | {statuses[SURVIVED]} | {others} "
            f"| {'ok' if ok else 'abaixo'} |"
        )
    total = sum(modules.values(), Counter())
    return (
        f"### Teste de mutação: mínimo de {MINIMUM:.0f}% em cada módulo "
        f"(geral {score(total):.1f}%)\n\n"
        "| Módulo | Nota | Mortos | Sobreviventes | Outros | Situação |\n"
        "|---|---|---|---|---|---|\n" + "\n".join(rows) + "\n"
    )


def main() -> int:
    modules = count(sys.stdin)
    expected = expected_modules()
    print(summary(modules, expected))
    return 0 if passed(modules, expected) else 1


if __name__ == "__main__":
    sys.exit(main())
