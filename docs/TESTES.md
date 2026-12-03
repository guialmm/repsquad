# Estratégia de testes

Como o RepSquad é testado, que tipo de teste cada mudança exige e quem cuida de quê. Vale para pessoas e IAs. As regras curtas estão no `AGENTS.md`; aqui está o porquê.

## A ideia em uma frase

Muito teste rápido embaixo (unitário), uma boa camada de integração com o banco de verdade no meio e poucos testes de ponta a ponta em cima. Tudo roda no CI, e o PR não entra com teste vermelho nem com a cobertura caindo.

```
            ┌─────────────┐
            │  E2E (app)  │  poucos, lentos: o fluxo principal no Android
          ┌─┴─────────────┴─┐
          │ Contrato, carga │  semanais/sob demanda: a API aguenta e cumpre o OpenAPI
        ┌─┴─────────────────┴─┐
        │  Integração + tela  │  cada endpoint no Postgres, cada tela com lógica
      ┌─┴─────────────────────┴─┐
      │       Unitário          │  muitos, instantâneos: toda regra de negócio
      └─────────────────────────┘
```

## Os tipos de teste

A dificuldade é para quem nunca escreveu aquele tipo de teste. Com a infraestrutura pronta, todos ficam mais fáceis.

| Tipo | Onde | O que prova | Ferramenta | Dificuldade |
|---|---|---|---|---|
| **Unitário** | API e app | Uma função dá o resultado certo, sem banco nem rede | `pytest` / `jest-expo` | 🟢 fácil |
| **Propriedades** | API | Uma regra vale para **qualquer** entrada, não só os exemplos (ex.: 1RM nunca é menor que a carga; o parser nunca quebra) | `hypothesis` | 🟡 média |
| **Mutação** | API | Os testes dos cálculos pegam de verdade um erro no código: o mutmut muda o código (troca `>` por `>=`, `+` por `-`) e algum teste precisa falhar | `mutmut` | 🔴 difícil |
| **Integração** | API | O endpoint funciona de ponta a ponta com o **Postgres de verdade**: resposta, banco, erros | `pytest` + `httpx` + Postgres | 🟡 média |
| **Migração** | API | As migrações sobem, descem e batem com os models | `alembic` no CI | 🟡 média |
| **Segurança** | API | Ninguém acessa sem login, nem vê os dados de outro usuário; sem dependência vulnerável | `pytest`, `ruff` (regras S), `pip-audit`, `npm audit` | 🟡 média |
| **Componente** | app | A tela mostra os estados certos (carregando, vazio, erro, dados) e reage ao toque | React Native Testing Library | 🟡 média |
| **Contrato** | API | A API cumpre o próprio OpenAPI e não devolve erro 500 com entrada estranha | `schemathesis` | 🔴 difícil |
| **Ponta a ponta (E2E)** | app + API | O fluxo principal funciona no Android de verdade: entrar, montar rotina, treinar, finalizar | Maestro | 🔴 difícil |
| **Offline** | app | Nenhum treino se perde sem internet | `jest-expo` + roteiro manual com modo avião | 🔴 difícil |
| **Carga** | API | A API responde rápido com vários usuários ao mesmo tempo | Locust | 🔴 difícil |
| **Smoke pós-deploy** | API | Depois do deploy, a API no Render está de pé | `curl` no CI | 🟢 fácil |
| **Manual** | app | Funciona no celular de verdade (Android e iPhone pelo Expo Go) | o "Como testar no celular" do PR | 🟢 fácil |

## O que cada PR precisa ter

É a "definição de pronto" de testes. Quem revisa confere.

**API**
- Toda regra de negócio (cálculo, parser, permissão, data) tem **teste unitário**, escrito antes do código (TDD).
- Todo endpoint novo tem **teste de integração** cobrindo, no mínimo:
  - o caminho feliz (status e corpo da resposta, e o que ficou gravado no banco);
  - entrada inválida (422);
  - sem login (401), quando o endpoint exige login;
  - **outro usuário** tentando ler, editar ou apagar o recurso (404, para não revelar que ele existe);
  - recurso inexistente ou apagado (404).
- Cálculos com muitas entradas possíveis (1RM, recordes, parser, semana do modo turma) também têm **teste de propriedades**.
- Mudou um model: a migração vem num PR próprio, e o CI prova que ela sobe, desce e bate com os models.

**App**
- Toda função de lógica (conversão kg/lb, formatação, cálculo do resumo, fila offline) tem **teste unitário**.
- Toda tela com lógica tem **teste de componente** dos estados: carregando, vazio, erro e com dados.
- O PR diz como testar no celular, e o autor testou no Expo Go.

**Sempre**
- **Bug corrigido = teste que reproduz o bug**, escrito antes da correção. O teste falha sem a correção e passa com ela.
- A **cobertura não pode cair**. O CI falha abaixo do mínimo (API: começa em 80%, meta de 85%; app: 70% nas pastas de lógica, meta de 80%). O mínimo só sobe.
- Teste não depende de internet, de ordem de execução nem de horário. Datas e "agora" são fixados no teste.

## Como os testes da API usam o banco

- **Unitário:** sem banco. Se a função precisa de dados, ela recebe os dados como parâmetro.
- **Integração:** Postgres de verdade. Por padrão é o mesmo Postgres do `docker compose`, num banco separado com o nome terminado em `_test` (`treinos_test`), criado sozinho. Para usar outro (por exemplo, um banco de teste no Neon), defina `TEST_DATABASE_URL`; o nome do banco precisa ter `test`, porque ele é **apagado e recriado** a cada execução.
- O banco de teste é recriado e migrado com o Alembic no começo de cada execução. Cada teste roda dentro de uma transação desfeita no final, então um teste não suja o outro e tudo continua rápido. Pode chamar `db.commit()` normalmente.
- No CI, o Postgres sobe sozinho, e ficar sem ele é erro. Na sua máquina, sem Postgres, os testes de integração são **pulados com aviso** e só os unitários rodam.
- O teste que usa a fixture `db` ou `client` é marcado como `integration` sozinho. `uv run pytest -m "not integration"` roda só os rápidos.

### Ferramentas prontas (em `apps/api/tests/`)

| O quê | Para quê |
|---|---|
| fixture `db` | sessão do SQLAlchemy no Postgres de teste |
| fixture `client` | cliente HTTP da API, usando a mesma sessão `db` (o que o teste grava, a API vê) |
| fixture `user` | um usuário já cadastrado, com a senha `TEST_PASSWORD` |
| fixture `auth_client` | cliente HTTP já logado como o `user`. No mesmo teste, o `client` continua sem login (bom para conferir o 401) |
| `factories.py` | `make_exercise(db, ...)` e `make_user(db, ...)` criam um registro válido mudando só o que importa no teste. Cada tabela nova ganha a sua fábrica ali. Para testar "outro usuário recebe 404", crie o segundo com `make_user(db)` |
| `test_normalize_alias_properties.py` | modelo de teste de propriedades com Hypothesis |

### Autenticação e isolamento entre contas

`test_api_security.py` percorre as rotas HTTP montadas no FastAPI, inclusive as que não
aparecem no OpenAPI. Toda rota privada deve responder 401 sem token, com token inválido
e com token vencido. Ao adicionar uma rota pública, registre o método e o caminho em
`PUBLIC_ROUTES`. A suíte também confere as respostas, os logs e o hash da senha.

Os testes de acesso entre contas ficam junto de cada recurso. As pastas e rotinas
têm testes de leitura, edição e exclusão. Exercícios personalizados têm testes de
visibilidade na busca e no detalhe. Treinos têm testes de isolamento no reenvio por
`client_id`, nos recordes e nas referências a rotinas e exercícios de outra conta.
A API ainda não oferece rotas individuais de leitura, edição ou exclusão de treinos
nem rotas de edição ou exclusão de exercícios personalizados. Acrescente os casos
de acesso por outra conta aos testes de integração quando essas rotas forem criadas.

### Modelo de teste de integração

```python
from tests.factories import make_exercise


def test_busca_encontra_pelo_sinonimo_sem_acento(client, db):
    make_exercise(db, name_pt="Supino reto com barra", aliases=["supino"])

    response = client.get("/exercises", params={"q": "SUPINO"})

    assert response.status_code == 200
    assert [e["name"] for e in response.json()["items"]] == ["Supino reto com barra"]
```

Monte só os dados que o teste precisa (com as fábricas), chame a API pelo `client` e confira a resposta e, quando fizer sentido, o que ficou gravado no banco pelo `db`.

## Como testar o app

Rode dentro de `apps/mobile`:

| O quê | Comando |
|---|---|
| Todos os testes | `npm test` |
| Ficar rodando enquanto edita | `npm run test:watch` |
| Com cobertura (o CI exige 70% nas pastas de lógica) | `npm run test:coverage` |

Os testes ficam em `apps/mobile/tests/`, com o nome `algo.test.ts` (ou `.test.tsx` para tela). Nunca dentro de `src/app`: no Expo Router, todo arquivo ali vira uma tela. A cobertura conta as pastas de lógica (`src/api`, `src/auth`, `src/exercises`, `src/history`, `src/workouts`); as telas entram na #53.

### Ferramentas prontas (em `apps/mobile/tests/`)

| O quê | Para quê |
|---|---|
| `mockApi({ "GET /health": { body: {...} } })` | a API "de mentira": cada teste combina as respostas (sem corpo: `{ status: 204 }`). Uma rota não combinada reprova o teste dizendo qual foi, mesmo que a tela tenha mostrado "sem conexão" |
| `mockApiOffline()` / `mockApiHanging()` | sem internet / servidor que não responde (como o Render acordando) |
| `renderScreen(<Tela />, { user })` | renderiza com os providers do app; com `user`, a pessoa já está logada |
| `tests/setup.ts` | o cofre de login (`expo-secure-store`) vira memória, zerada a cada teste |
| `tests/global-setup.js` | fuso fixo em `America/Sao_Paulo`: datas dão o mesmo resultado em qualquer máquina |

Os modelos para copiar são `tests/api-client.test.ts` (unitário) e `tests/profile-screen.test.tsx` (tela).

### Modelo de teste de tela

```tsx
import { screen, userEvent } from "@testing-library/react-native";

import ProfileScreen from "@/app/(tabs)/profile";

import { mockApi, mockApiOffline } from "./helpers/mock-api";
import { renderScreen } from "./helpers/render-screen";

test("'Verificar novamente' chama a API de novo e atualiza o status", async () => {
  const user = userEvent.setup();
  mockApiOffline();
  await renderScreen(<ProfileScreen />, { user: { name: "Gui", email: "gui@exemplo.com" } });
  await screen.findByText("API: sem conexão");

  mockApi({ "GET /health": { body: { status: "ok" } } });
  await user.press(screen.getByRole("button", { name: "Verificar novamente" }));

  expect(await screen.findByText("API: conectada")).toBeOnTheScreen();
});
```

Regras da Testing Library v14 (a versão do projeto):

- **Sempre `await`** no `render`, no `renderScreen`, no `userEvent` e no `fireEvent`, e o teste é `async`.
- **Procure como a pessoa procura:** botão com `getByRole("button", { name: "..." })`, texto com `getByText`. O `testID` é o último recurso. Para o botão aparecer no `getByRole`, o `Pressable` precisa de `accessibilityRole="button"`, o que também é bom para a acessibilidade.
- **O que aparece depois** (resposta da API) usa `findBy...`. Para conferir que algo **não** está na tela, use `queryBy...` com `.not.toBeOnTheScreen()`.
- **Toque com `userEvent`**, que simula o toque completo (`fireEvent` só se o `userEvent` não tiver o evento).
- Se aparecer o aviso `not configured to support act(...)`, falta um `await` ou um `findBy...` esperando a tela atualizar. Não esconda o aviso.

## Teste de contrato (Schemathesis)

O Schemathesis lê o OpenAPI da API e manda centenas de requisições para cada endpoint, com dados válidos e estranhos (texto enorme, número gigante, JSON quebrado, sem login). Para cada resposta, ele confere quatro coisas:
- não é erro 500;
- o status está documentado;
- o `Content-Type` está certo;
- o corpo bate com o schema.

O teste está em `apps/api/tests/contract/`. É lento (cerca de 30 s na máquina, mais no CI), então **não** roda no `pytest` normal nem no CI de cada PR. Para rodar na mão, com o Postgres de teste no ar (`docker compose up -d db`):

```
cd apps/api
uv run pytest tests/contract --contract
```

No GitHub, ele roda toda segunda-feira e quando alguém pede: Actions → **Contrato da API** → Run workflow.

Se ele achar uma falha, a saída mostra um `curl` para reproduzir. A correção segue a regra de bug: primeiro um teste de integração normal que reproduz, depois o conserto. Se o conserto for grande, vira issue.
- **500:** é bug da API. Exemplos já achados: página gigante na busca de exercícios e o caractere NUL no `q`.
- **Status não documentado:** acrescente o `responses=` na rota. O 401 de quem usa o token e o 400 de corpo ilegível já entram sozinhos (`app/openapi_responses.py`).

## Teste de mutação (mutmut)

A cobertura diz que uma linha **rodou** num teste, não que um teste **conferiu** o resultado dela. O mutmut faz centenas de cópias dos cálculos, cada uma com um pequeno erro (o "mutante"): troca `>` por `>=`, `ROUND_HALF_UP` por nada, `continue` por `break`. Depois, roda os testes de cada cópia:
- **morto:** algum teste falhou. Ótimo, os testes pegaram o erro;
- **sobrevivente:** todos passaram. Falta um teste que confira aquilo.

A nota é `mortos / (mortos + sobreviventes)` e precisa passar de **85% em cada módulo**: um módulo bem testado não esconde outro fraco, e um módulo sem resultado avaliado também falha. Hoje ele olha os três módulos de cálculo: recordes (`app/workouts/records.py`), estatísticas (`app/workouts/stats.py`) e parser da ficha (`app/routines/sheet_parser.py`). A lista fica no `[tool.mutmut]` do `pyproject.toml`.

Rodar na máquina (só testes unitários, sem banco; leva uns 10 minutos):

```
cd apps/api
uv run mutmut run
uv run mutmut results                 # lista os sobreviventes
uv run mutmut show <nome-do-mutante>  # mostra o que ele mudou no código
```

No GitHub, ele roda toda segunda-feira e quando alguém pede: Actions → **Teste de mutação** → Run workflow. A nota de cada módulo aparece no resumo da execução, e o passo falha se algum ficar abaixo de 85%.

Achou um sobrevivente? Escreva um teste que falharia com aquela mudança. Alguns mutantes não mudam o comportamento: por exemplo, trocar um `or` por `and` numa conferência que a linha seguinte repete. Esses podem ficar, desde que a nota continue acima do mínimo.

## Quando cada coisa roda

| Momento | O que roda |
|---|---|
| Cada push em PR | lint, tipos, unitários, propriedades, integração, componentes, migração, segurança estática, cobertura |
| Cada merge na `main` | tudo acima + deploy no Render + smoke pós-deploy |
| Toda semana (agendado) e antes de cada APK | contrato (Schemathesis), mutação (mutmut), E2E (Maestro), auditoria de dependências |
| Sob demanda | carga (Locust), roteiro manual offline com modo avião |

### Teste de carga local com Locust

Use um Postgres descartável. O teste cria 30 contas sintéticas, uma rotina para cada
conta e treinos a cada volta. Também zera as métricas SQL desse contêiner antes da medição.
O servidor da API e o banco ficam em portas de loopback fixas. O teste não segue
redirecionamentos.

Na raiz, suba um Postgres 16 separado com a extensão de métricas:

```sh
docker run -d --name repsquad-locust-33 -p 127.0.0.1:55439:5432 \
  -e POSTGRES_USER=treinos -e POSTGRES_PASSWORD=treinos -e POSTGRES_DB=treinos_load \
  postgres:16 -c shared_preload_libraries=pg_stat_statements
docker exec repsquad-locust-33 pg_isready -U treinos -d treinos_load
docker exec repsquad-locust-33 psql -U treinos -d treinos_load \
  -v ON_ERROR_STOP=1 -c "CREATE EXTENSION IF NOT EXISTS pg_stat_statements"
```

Em `apps/api`, configure o ambiente, aplique as migrações, carregue a biblioteca e
deixe a API rodando com um processo:

```sh
export DATABASE_URL=postgresql+psycopg://treinos:treinos@127.0.0.1:55439/treinos_load
export ENVIRONMENT=development SENTRY_DSN= RESEND_API_KEY= MIN_APP_VERSION=
uv run --locked alembic upgrade head
uv run --locked python -m app.seed.exercises
uv run --locked uvicorn app.main:app --host 127.0.0.1 --port 18033
```

No PowerShell, configure cada variável com `$env:NOME = 'valor'` e rode os comandos
Docker em uma linha, sem as barras de continuação. Em outro terminal, em `apps/api`:

```sh
uv run --locked --with locust==2.48.0 python tools/load_test.py
```

O Locust faz login uma vez por conta, lista rotinas, busca exercícios, finaliza um treino
e consulta as séries semanais calculadas a partir dos treinos gravados. A API ainda não
expõe o histórico individual neste cenário. O Locust inicia seis sessões por segundo.
Os usuários aguardam o 30º login bem-sucedido e então executam o cenário por 60 segundos.
A meta nessa janela é zero erros e pelo menos 95% das respostas em menos de 300 ms.
Requisições que terminam após o prazo ficam fora da medição. A subida tem um relatório
separado com o tempo e as falhas de login. O comando sai com código 1 se não autenticar
as 30 sessões ou se ficar fora da meta. A saída também lista as cinco consultas de maior
tempo acumulado no Postgres durante a subida, a janela e o encerramento.

Para repetir em uma base limpa, pare a API e remova apenas o contêiner descartável com
`docker rm -f -v repsquad-locust-33` antes de recriá-lo.

## Quem cuida de quê

Cada funcionalidade traz os próprios testes: quem faz a issue escreve os testes dela, conforme a seção "Testes exigidos" da issue. As tarefas abaixo são de **infraestrutura e de testes que atravessam o projeto todo** e têm issue própria (etiqueta `teste`).

| Tarefa | Quem | Dificuldade |
|---|---|---|
| #28 Infraestrutura de testes da API (Postgres, fixtures, cobertura) | guialmm | 🔴 difícil |
| #29 Infraestrutura de testes do app (`jest-expo`, Testing Library, cobertura) | guialmm | 🟡 média |
| #30 Segurança e qualidade no CI (regras S do ruff, `pip-audit`, `npm audit`) | guialmm | 🟡 média |
| #31 Suíte de segurança da API (login e acesso entre usuários em **todos** os endpoints) | novo integrante | 🟡 média |
| #32 Testes de contrato com Schemathesis | PedroSouza347 | 🔴 difícil |
| #33 Teste de carga com Locust | novo integrante | 🔴 difícil |
| #34 Ponta a ponta com Maestro (fluxo principal no Android) | guialmm, com revisão do LGvinagre | 🔴 difícil |
