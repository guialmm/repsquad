"""Lê o texto de uma ficha de treino colada pela pessoa e monta rotinas, exercícios e séries.

Não usa banco: recebe um índice `nome sem acento → exercício` (feito com `build_name_index`)
e devolve o que reconheceu e o que não reconheceu, para a pessoa revisar antes de salvar.

Exemplo: "A – Peito/Tríceps: Supino reto 4x8-10, Crucifixo 3x12" vira a rotina
"A – Peito/Tríceps" com 4 séries de 8 a 10 no supino e 3 séries de 12 no crucifixo.
"""

import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field

from app.exercises.search import normalize_search_text

MAX_SETS = 20
MAX_REPS = 100
DEFAULT_ROUTINE_NAME = "Treino"

# Os padrões abaixo rodam no texto já normalizado (minúsculo e sem acento: "até" vira "ate").
# Repetições: "10", "8-10", "8 a 10", "12 ate 15". Cada número é lido inteiro (nunca só o
# começo de "1000"), e a expressão inteira é validada em `_build_sets`: se uma parte passar
# do limite, nada é aceito, nem o "4x8" do começo de "4x8-1000".
_NUMBER = r"(?<!\d)\d+(?!\d)"
_MAX_DIGITS = 3
_REPS = rf"{_NUMBER}(?:\s*(?:-|–|ate|a)\s*{_NUMBER})?"
# "4x10", "4 x 8-10", "4×10", "3x12/10/8" (pirâmide), "3x falha", "3x ate a falha"
_SETS_X_RE = re.compile(
    rf"(?P<sets>{_NUMBER})\s*[x×]\s*"
    rf"(?:(?P<failure>(?:ate\s+a\s+)?falha)|(?P<pyramid>{_NUMBER}(?:\s*/\s*{_NUMBER})+)|(?P<reps>{_REPS}))"
)
# "4 series de 10", "3 series de 8 a 12 repeticoes"
_SETS_WORD_RE = re.compile(rf"(?P<sets>{_NUMBER})\s*series?\s*(?:de\s+)?(?P<reps>{_REPS})")

# Marcadores no começo da linha: "-", "*", "•", emoji, "1.", "2)", "3 - "
_BULLET_RE = re.compile(r"^(?:[^\w\s(]+|\d{1,2}\s*[.)](?!\d)|\d{1,2}\s+[-–—]\s+)\s*")
# Cabeçalho de rotina: "Treino A", "Dia 1", "Rotina X", dia da semana (texto normalizado)...
_HEADER_WORD_RE = re.compile(
    r"^(?:treino|dia|rotina|segunda|terca|quarta|quinta|sexta|sabado|domingo)\b"
)
# ... ou uma letra maiúscula sozinha ou seguida de separador: "A", "A - Peito", "B) Costas"
_HEADER_LETTER_RE = re.compile(r"^[A-Z]\s*(?:[-–—:)]|$)")
_PARENTHESES_RE = re.compile(r"\([^)]*\)")
# Ponto e vírgula, ou vírgula que não seja decimal ("22,5 kg"), fora de parênteses:
# "Supino (barra, pegada média) 4x10" é um item só.
_ITEM_SEPARATOR_RE = re.compile(r"(?:;|(?<!\d),|,(?!\d))(?![^()]*\))")
# Anotação, não exercício: "descanso 90s", "cadência 3-1", "30kg", "90s", "1 min"
_NOTE_RE = re.compile(
    r"^(?:(?:descanso|intervalo|pausa|cadencia|obs|carga|tempo)\b"
    r"|\d+(?:[.,]\d+)?\s*(?:kg|lbs?|s|seg|segundos|min|minutos)\b)"
)
_EDGE_PUNCTUATION = " -–—:,.;"


@dataclass(frozen=True)
class SetTarget:
    """Uma série planejada. Faixa de repetições (8 a 10) ou "até a falha" (sem número)."""

    reps_min: int | None
    reps_max: int | None
    to_failure: bool = False


@dataclass(frozen=True)
class ParsedExercise[K]:
    """Exercício reconhecido. `exercise` é a chave que veio do índice (ex.: o id no banco)."""

    exercise: K
    text: str
    sets: tuple[SetTarget, ...] = ()


@dataclass
class ParsedRoutine[K]:
    name: str
    exercises: list[ParsedExercise[K]] = field(default_factory=list)


@dataclass(frozen=True)
class UnrecognizedItem:
    """Trecho que não virou exercício. `routine_index` diz em qual rotina ele estava."""

    text: str
    routine_index: int | None


@dataclass
class ParseResult[K]:
    routines: list[ParsedRoutine[K]] = field(default_factory=list)
    unrecognized: list[UnrecognizedItem] = field(default_factory=list)


def build_name_index[K](names: Mapping[K, Iterable[str]]) -> dict[str, K]:
    """Monta o índice `nome sem acento → exercício`.

    Para cada exercício, o primeiro nome é o principal e os outros são sinônimos. Se um
    sinônimo de um exercício for igual ao nome principal de outro, o nome principal vence.
    """
    index: dict[str, K] = {}
    aliases: list[tuple[str, K]] = []
    for key, key_names in names.items():
        for position, name in enumerate(key_names):
            normalized = normalize_search_text(name)
            if not normalized:
                continue
            if position == 0:
                index.setdefault(normalized, key)
            else:
                aliases.append((normalized, key))
    for normalized, key in aliases:
        index.setdefault(normalized, key)
    return index


def parse_sheet[K](text: str, index: Mapping[str, K]) -> ParseResult[K]:
    """Lê a ficha inteira. Nunca falha: o que não entende vai para `unrecognized`."""
    result: ParseResult[K] = ParseResult()

    def current_index() -> int | None:
        return len(result.routines) - 1 if result.routines else None

    def start_routine(name: str) -> ParsedRoutine[K]:
        routine: ParsedRoutine[K] = ParsedRoutine(name=name)
        result.routines.append(routine)
        return routine

    def add_items(items: list[str]) -> None:
        for item in items:
            exercise = _match_exercise(item, index)
            if exercise is None:
                result.unrecognized.append(UnrecognizedItem(item, current_index()))
                continue
            if not result.routines:
                start_routine(DEFAULT_ROUTINE_NAME)
            result.routines[-1].exercises.append(exercise)

    for raw_line in text.splitlines():
        line = _BULLET_RE.sub("", raw_line.strip(), count=1).strip()
        if not any(char.isalnum() for char in line):
            continue  # linha em branco ou decorativa ("-----", "***")

        head, colon, rest = line.partition(":")
        if colon and _is_header(head.strip()):
            items = _split_items(rest)
            if any(_looks_like_exercise(item, index) for item in items):
                # "A – Peito/Tríceps: Supino reto 4x8-10, Crucifixo 3x12"
                start_routine(head.strip())
                add_items(items)
            else:
                # "Treino B:" ou "Terça: Costas" (o que vem depois é parte do nome)
                start_routine(line.rstrip(_EDGE_PUNCTUATION))
            continue

        if _is_header(line):
            start_routine(line.rstrip(_EDGE_PUNCTUATION))
            continue

        # Vários trechos: "Supino 4x10, Crucifixo 3x12" ou "Supino 4x10, Remada improvisada".
        # Cada trecho vira exercício ou vai para revisão; anotações ("descanso 90s") somem.
        # Com um único trecho que não é anotação, a linha fica inteira:
        # "Supino 4x10, descanso 90s".
        relevant = [item for item in _split_items(line) if not _is_note(item, index)]
        if len(relevant) >= 2 and any(_looks_like_exercise(item, index) for item in relevant):
            add_items(relevant)
        else:
            add_items([line])

    return result


def _is_header(text: str) -> bool:
    if _find_sets(normalize_search_text(text)) is not None:
        return False
    return bool(_HEADER_WORD_RE.match(normalize_search_text(text)) or _HEADER_LETTER_RE.match(text))


def _is_note[K](item: str, index: Mapping[str, K]) -> bool:
    """Anotação ("descanso 90s", "22,5 kg"). Exercício conhecido ou trecho com séries nunca é
    anotação, mesmo que comece igual: "Tempo squat 3x8" vira exercício ou vai para revisão."""
    if _looks_like_exercise(item, index):
        return False
    return _NOTE_RE.match(normalize_search_text(item)) is not None


def _split_items(text: str) -> list[str]:
    stripped = (part.strip() for part in _ITEM_SEPARATOR_RE.split(text))
    return [part for part in stripped if any(char.isalnum() for char in part)]


def _looks_like_exercise[K](item: str, index: Mapping[str, K]) -> bool:
    return (
        _match_exercise(item, index) is not None
        or _find_sets(normalize_search_text(item)) is not None
    )


def _match_exercise[K](item: str, index: Mapping[str, K]) -> ParsedExercise[K] | None:
    normalized = normalize_search_text(item)
    found = _find_sets(normalized)
    if found is None:
        name, sets = normalized, ()
    else:
        start, end, sets = found
        before, after = normalized[:start], normalized[end:]
        # O nome vem antes das séries ("Supino 4x10 30kg") ou, se não tiver nada antes,
        # depois delas ("4x10 Supino").
        name = before if _clean(before) else after

    candidates = (
        name,  # "voador (peck deck)" existe assim na biblioteca
        _PARENTHESES_RE.sub(" ", name),  # "supino reto (pegada media)"
        name.split(" - ")[0],  # "supino reto - cadencia lenta"
    )
    for candidate in candidates:
        key = index.get(_clean(candidate))
        if key is not None:
            return ParsedExercise(exercise=key, text=item, sets=sets)
    return None


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip(_EDGE_PUNCTUATION)


def _find_sets(normalized: str) -> tuple[int, int, tuple[SetTarget, ...]] | None:
    """Acha o primeiro "4x10" (ou parecido) válido. Devolve (início, fim, séries)."""
    matches = [m for regex in (_SETS_X_RE, _SETS_WORD_RE) for m in regex.finditer(normalized)]
    for match in sorted(matches, key=lambda m: m.start()):
        sets = _build_sets(match)
        if sets is not None:
            return match.start(), match.end(), sets
    return None


def _numbers(text: str, maximum: int) -> list[int] | None:
    """Os números do trecho, ou None se algum for 0 ou passar do máximo."""
    digits = re.findall(r"\d+", text)
    if any(len(value) > _MAX_DIGITS for value in digits):
        return None  # evita converter números gigantes
    values = [int(value) for value in digits]
    return values if all(1 <= value <= maximum for value in values) else None


def _build_sets(match: re.Match[str]) -> tuple[SetTarget, ...] | None:
    counts = _numbers(match["sets"], MAX_SETS)
    if counts is None:
        return None
    [count] = counts
    groups = match.groupdict()

    if groups.get("failure"):
        return tuple(SetTarget(None, None, to_failure=True) for _ in range(count))

    if groups.get("pyramid"):
        values = _numbers(groups["pyramid"], MAX_REPS)
        if values is None:
            return None
        # "4x12/10": faltou valor para as últimas séries, repete o último (12, 10, 10, 10).
        per_set = [values[min(i, len(values) - 1)] for i in range(count)]
        return tuple(SetTarget(reps, reps) for reps in per_set)

    numbers = _numbers(groups["reps"], MAX_REPS)
    if numbers is None:
        return None
    low, high = min(numbers), max(numbers)
    return tuple(SetTarget(low, high) for _ in range(count))
