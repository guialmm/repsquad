"""Medição sob demanda da API e do Postgres descartáveis da #33."""

from collections import deque
from datetime import UTC, datetime, timedelta
from time import monotonic
from uuid import uuid4

import gevent
from gevent.event import Event
from locust import HttpUser, between, task
from locust.env import Environment
from locust.exception import StopUser
from locust.stats import RequestStats
from psycopg import connect
from requests import Session

HOST = "http://127.0.0.1:18033"
LOGIN_PATH = "/auth/login"
DATABASE = "postgresql://treinos:treinos@127.0.0.1:55439/treinos_load"
USERS = 30
SECONDS = 60
LIMIT_MS = 300
PASSWORD = "local-load-test-only"  # noqa: S105  # Conta sintética e descartável.


def prepare_accounts() -> deque[tuple[str, int, int]]:
    accounts = deque()
    run_id = uuid4().hex[:12]
    with Session() as client:
        client.trust_env = False
        page = client.get(f"{HOST}/exercises", timeout=5, allow_redirects=False)
        if page.status_code != 200 or not page.json()["items"]:
            raise RuntimeError("Carregue a biblioteca no Postgres de carga antes do teste.")
        exercise_id = page.json()["items"][0]["id"]
        for index in range(USERS):
            email = f"locust-{run_id}-{index}@example.com"
            registered = client.post(
                f"{HOST}/auth/register",
                json={"name": f"Carga {index + 1}", "email": email, "password": PASSWORD},
                timeout=5,
                allow_redirects=False,
            )
            if registered.status_code != 201:
                raise RuntimeError(f"Cadastro da conta de carga retornou {registered.status_code}.")
            token = registered.json()["access_token"]
            routine = client.post(
                f"{HOST}/routines",
                json={
                    "name": "Treino de carga",
                    "exercises": [{"exercise_id": exercise_id, "sets": [{"reps": 8}]}],
                },
                headers={"Authorization": f"Bearer {token}"},
                timeout=5,
                allow_redirects=False,
            )
            if routine.status_code != 201:
                raise RuntimeError(f"Criação da rotina de carga retornou {routine.status_code}.")
            accounts.append((email, routine.json()["id"], exercise_id))
    return accounts


class WorkoutUser(HttpUser):
    host = HOST
    wait_time = between(1, 2)
    accounts: deque[tuple[str, int, int]]
    start_workouts: Event

    def on_start(self) -> None:
        self.client.trust_env = False
        email, self.routine_id, self.exercise_id = self.accounts.popleft()
        with self.client.post(
            LOGIN_PATH,
            json={"email": email, "password": PASSWORD},
            catch_response=True,
            timeout=5,
            allow_redirects=False,
        ) as response:
            if response.status_code != 200:
                response.failure(f"Login retornou {response.status_code}.")
            else:
                self.client.headers["Authorization"] = f"Bearer {response.json()['access_token']}"
        if response.status_code != 200:
            raise StopUser
        self.start_workouts.wait()

    def request(self, method: str, path: str, expected: int = 200, **kwargs) -> None:
        with self.client.request(
            method, path, catch_response=True, timeout=5, allow_redirects=False, **kwargs
        ) as response:
            if response.status_code != expected:
                response.failure(f"Esperado HTTP {expected}, recebido {response.status_code}.")

    @task
    def workout(self) -> None:
        self.request("GET", "/routines")
        self.request("GET", "/exercises", params={"q": "supino", "limit": 20})
        now = datetime.now(UTC)
        self.request(
            "POST",
            "/workouts",
            expected=201,
            json={
                "client_id": str(uuid4()),
                "name": "Treino de carga",
                "routine_id": self.routine_id,
                "start_time": (now - timedelta(minutes=40)).isoformat(),
                "end_time": now.isoformat(),
                "exercises": [
                    {
                        "exercise_id": self.exercise_id,
                        "sets": [{"weight_kg": "40", "reps": 8} for _ in range(3)],
                    }
                ],
            },
        )
        # Leitura dos treinos já gravados, enquanto o histórico individual não tem API.
        self.request("GET", "/stats/weekly-sets")


def print_queries() -> None:
    with connect(DATABASE, connect_timeout=5) as connection:
        rows = connection.execute(
            """
            SELECT calls, mean_exec_time, total_exec_time, query
            FROM pg_stat_statements
            WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
              AND query ~* '^(select|insert|update|delete) '
              AND query NOT LIKE '%pg_stat_statements%'
            ORDER BY total_exec_time DESC
            LIMIT 5
            """
        ).fetchall()
    print("\nConsultas com maior tempo total no Postgres:")
    for calls, mean, total, query in rows:
        print(f"{calls:>5} chamadas | média {mean:>7.2f} ms | total {total:>8.2f} ms")
        print(" ".join(query.split()))


def main() -> int:
    WorkoutUser.accounts = prepare_accounts()
    WorkoutUser.start_workouts = Event()
    with connect(DATABASE, connect_timeout=5) as connection:
        connection.execute("SELECT pg_stat_statements_reset()")
    environment = Environment(user_classes=[WorkoutUser], stop_timeout=6)
    runner = environment.create_local_runner()
    authenticated = Event()
    login_count = 0
    window = RequestStats()
    window_end = 0.0
    fast_responses = 0

    @environment.events.request.add_listener
    def record(
        request_type: str,
        name: str,
        response_time: float,
        response_length: int,
        exception: Exception | None,
        **_kwargs,
    ) -> None:
        nonlocal login_count, fast_responses
        if request_type == "POST" and name == LOGIN_PATH:
            if exception is None:
                login_count += 1
                if login_count == USERS:
                    authenticated.set()
        elif WorkoutUser.start_workouts.is_set() and monotonic() < window_end:
            window.log_request(request_type, name, response_time, response_length)
            if exception is not None:
                window.log_error(request_type, name, exception)
            elif response_time < LIMIT_MS:
                fast_responses += 1

    users_at_end = 0
    ramp_start = monotonic()
    try:
        runner.start(USERS, spawn_rate=6)
        ready = authenticated.wait(timeout=30)
        ramp_seconds = monotonic() - ramp_start
        if ready:
            window_end = monotonic() + SECONDS
            WorkoutUser.start_workouts.set()
            gevent.sleep(SECONDS)
            users_at_end = runner.user_count
    finally:
        runner.quit()

    login = environment.stats.get(LOGIN_PATH, "POST")
    print(
        f"Subida em {ramp_seconds:.1f} s: {login_count}/{USERS} sessões autenticadas, "
        f"{login.num_failures} falhas de login, p95 do login "
        f"{login.get_response_time_percentile(0.95)} ms."
    )
    print(f"Janela de carga: {SECONDS} s após o último login." if ready else "Janela não iniciada.")
    print(f"{'Rota':<28} {'Pedidos':>8} {'Falhas':>7} {'Média (ms)':>11} {'p95 (ms)':>9}")
    for entry in sorted(window.entries.values(), key=lambda item: (item.name, item.method)):
        label = f"{entry.method} {entry.name}"
        print(
            f"{label:<28} {entry.num_requests:>8} {entry.num_failures:>7} "
            f"{entry.avg_response_time:>11.1f} {entry.get_response_time_percentile(0.95):>9}"
        )
    total = window.total
    print(
        f"{total.num_requests} respostas, {total.num_failures} falhas, "
        f"p95 {total.get_response_time_percentile(0.95)} ms, "
        f"{fast_responses / max(total.num_requests, 1):.2%} abaixo de {LIMIT_MS} ms, "
        f"{users_at_end} sessões ao fim da janela."
    )
    print_queries()
    passed = (
        ready
        and login.num_failures == 0
        and total.num_requests > 0
        and total.num_failures == 0
        and fast_responses >= total.num_requests * 0.95
        and users_at_end == USERS
        and not runner.exceptions
    )
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
