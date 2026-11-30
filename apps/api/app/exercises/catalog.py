"""Valores aceitos nos filtros da biblioteca, com o rótulo em pt-BR e o grupo da tela.

Os códigos são os da free-exercise-db, como estão no banco. O app não precisa saber
de cor: ele lê esta lista em `GET /exercises/filters` e mostra os rótulos.
"""

from enum import StrEnum

IMAGE_BASE_URL = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/"


class Muscle(StrEnum):
    CHEST = "chest"
    LATS = "lats"
    MIDDLE_BACK = "middle back"
    LOWER_BACK = "lower back"
    TRAPS = "traps"
    SHOULDERS = "shoulders"
    BICEPS = "biceps"
    TRICEPS = "triceps"
    FOREARMS = "forearms"
    ABDOMINALS = "abdominals"
    QUADRICEPS = "quadriceps"
    HAMSTRINGS = "hamstrings"
    GLUTES = "glutes"
    CALVES = "calves"
    ADDUCTORS = "adductors"
    ABDUCTORS = "abductors"
    NECK = "neck"


class Equipment(StrEnum):
    BARBELL = "barbell"
    DUMBBELL = "dumbbell"
    MACHINE = "machine"
    CABLE = "cable"
    BODY_ONLY = "body only"
    KETTLEBELLS = "kettlebells"
    BANDS = "bands"
    EZ_CURL_BAR = "e-z curl bar"
    MEDICINE_BALL = "medicine ball"
    EXERCISE_BALL = "exercise ball"
    FOAM_ROLL = "foam roll"
    OTHER = "other"


# código: (rótulo em pt-BR, grupo da tela). A ordem aqui é a ordem em que o app mostra.
MUSCLE_LABELS: dict[Muscle, tuple[str, str]] = {
    Muscle.CHEST: ("Peitoral", "Peito"),
    Muscle.LATS: ("Dorsais", "Costas"),
    Muscle.MIDDLE_BACK: ("Meio das costas", "Costas"),
    Muscle.LOWER_BACK: ("Lombar", "Costas"),
    Muscle.TRAPS: ("Trapézio", "Costas"),
    Muscle.QUADRICEPS: ("Quadríceps", "Pernas"),
    Muscle.HAMSTRINGS: ("Posterior de coxa", "Pernas"),
    Muscle.GLUTES: ("Glúteos", "Pernas"),
    Muscle.CALVES: ("Panturrilhas", "Pernas"),
    Muscle.ADDUCTORS: ("Adutores", "Pernas"),
    Muscle.ABDUCTORS: ("Abdutores", "Pernas"),
    Muscle.SHOULDERS: ("Ombros", "Ombros"),
    Muscle.BICEPS: ("Bíceps", "Bíceps"),
    Muscle.TRICEPS: ("Tríceps", "Tríceps"),
    Muscle.ABDOMINALS: ("Abdômen", "Core"),
    Muscle.FOREARMS: ("Antebraços", "Outros"),
    Muscle.NECK: ("Pescoço", "Outros"),
}

EQUIPMENT_LABELS: dict[Equipment, tuple[str, str]] = {
    Equipment.BARBELL: ("Barra", "Barra"),
    Equipment.EZ_CURL_BAR: ("Barra W", "Barra"),
    Equipment.DUMBBELL: ("Halter", "Halter"),
    Equipment.MACHINE: ("Máquina", "Máquina"),
    Equipment.CABLE: ("Cabo (polia)", "Cabo"),
    Equipment.BODY_ONLY: ("Peso corporal", "Peso corporal"),
    Equipment.KETTLEBELLS: ("Kettlebell", "Outros"),
    Equipment.BANDS: ("Elástico", "Outros"),
    Equipment.MEDICINE_BALL: ("Medicine ball", "Outros"),
    Equipment.EXERCISE_BALL: ("Bola suíça", "Outros"),
    Equipment.FOAM_ROLL: ("Rolo de liberação", "Outros"),
    Equipment.OTHER: ("Outro", "Outros"),
}
