import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import { Pressable, Text } from "react-native";

import LoginScreen from "@/app/(auth)/login";
import RegisterScreen from "@/app/(auth)/register";
import { useAuth } from "@/auth/auth-context";
import { readBiometricPreference, saveBiometricPreference } from "@/auth/biometrics";
import { loadSession, saveSession } from "@/auth/storage";

import { daysFromNow, fakeJwt } from "./helpers/jwt";
import { mockApi, mockApiOffline } from "./helpers/mock-api";
import { renderScreen } from "./helpers/render-screen";

jest.mock("expo-router", () => ({ Link: () => null }));

const person = { id: 17, name: "Pessoa Teste", email: "pessoa@example.com" };
const saved = { token: "token-de-teste", user: person };
const health = { "GET /health": { body: { status: "ok" } } };
const response = { access_token: saved.token, token_type: "bearer", user: person };

function AuthView({ registering = false }: { registering?: boolean }) {
  const { isLoading, token, user } = useAuth();
  if (isLoading) return null;
  if (token && user) return <Text>{user.name}</Text>;
  return registering ? <RegisterScreen /> : <LoginScreen />;
}

test("restaura a sessão e mostra o usuário devolvido por /me", async () => {
  await saveSession(saved);
  mockApi({ ...health, "GET /me": { body: { ...person, name: "Novo nome" } } });

  await renderScreen(<AuthView />);

  expect(await screen.findByText("Novo nome")).toBeOnTheScreen();
});

test("um 401 em /me remove a sessão e mostra a tela de login", async () => {
  await saveSession(saved);
  mockApi({ ...health, "GET /me": { status: 401 } });

  await renderScreen(<AuthView />);

  expect(await screen.findByText("Entrar na sua conta")).toBeOnTheScreen();
  expect(await loadSession()).toBeNull();
});

test.each([
  ["sem internet", mockApiOffline],
  ["quando /me devolve 500", () => mockApi({ ...health, "GET /me": { status: 500 } })],
])("mantém a sessão salva %s", async (_scenario, mockResponse) => {
  await saveSession(saved);
  mockResponse();

  await renderScreen(<AuthView />);

  expect(await screen.findByText(person.name)).toBeOnTheScreen();
  expect(await loadSession()).toEqual(saved);
});

describe("renovação do login ao abrir o app (#203)", () => {
  const expiring = { token: fakeJwt(daysFromNow(3)), user: person };
  const renewed = fakeJwt(daysFromNow(30));

  test("troca o token que vence em menos de 7 dias e guarda o novo", async () => {
    await saveSession(expiring);
    const api = mockApi({
      ...health,
      "GET /me": { body: person },
      "POST /auth/refresh": { body: { access_token: renewed, token_type: "bearer", user: person } },
    });

    await renderScreen(<AuthView />);

    expect(await screen.findByText(person.name)).toBeOnTheScreen();
    expect(await loadSession()).toEqual({ token: renewed, user: person });
    const refresh = api.mock.calls.find(([, init]) => init?.method === "POST");
    expect(new Headers(refresh?.[1]?.headers).get("Authorization")).toBe(`Bearer ${expiring.token}`);
  });

  function slowRefresh() {
    let answer: (response: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => { answer = resolve; });
    const respond = () => answer(new Response(
      JSON.stringify({ access_token: renewed, token_type: "bearer", user: person }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ));
    return { route: () => pending, respond };
  }

  test("abre o app logo depois do /me, sem esperar a renovação terminar", async () => {
    await saveSession(expiring);
    const refresh = slowRefresh();
    mockApi({ ...health, "GET /me": { body: person }, "POST /auth/refresh": refresh.route });

    await renderScreen(<AuthView />);

    expect(await screen.findByText(person.name)).toBeOnTheScreen();
    expect(await loadSession()).toEqual(expiring);

    await act(async () => refresh.respond());
    expect(await loadSession()).toEqual({ token: renewed, user: person });
  });

  test("sair durante a renovação não traz a sessão de volta", async () => {
    await saveSession(expiring);
    const refresh = slowRefresh();
    mockApi({ ...health, "GET /me": { body: person }, "POST /auth/refresh": refresh.route });

    function SignOutView() {
      const { isLoading, token, signOut } = useAuth();
      if (isLoading) return null;
      if (!token) return <Text>Saiu</Text>;
      return <Pressable accessibilityRole="button" onPress={() => void signOut()}><Text>Sair</Text></Pressable>;
    }
    await renderScreen(<SignOutView />);
    await fireEvent.press(await screen.findByRole("button", { name: "Sair" }));
    expect(await screen.findByText("Saiu")).toBeOnTheScreen();

    await act(async () => refresh.respond());

    expect(screen.getByText("Saiu")).toBeOnTheScreen();
    expect(await loadSession()).toBeNull();
  });

  test("não renova quando o token ainda tem prazo folgado", async () => {
    const comfortable = { token: fakeJwt(daysFromNow(20)), user: person };
    await saveSession(comfortable);
    mockApi({ ...health, "GET /me": { body: person } });

    await renderScreen(<AuthView />);

    expect(await screen.findByText(person.name)).toBeOnTheScreen();
    expect(await loadSession()).toEqual(comfortable);
  });

  test.each([
    ["sem internet", async () => { throw new TypeError("Network request failed"); }],
    ["quando a API devolve 500", { status: 500 }],
  ])("mantém o token antigo %s e tenta de novo na próxima abertura", async (_scenario, refresh) => {
    await saveSession(expiring);
    mockApi({ ...health, "GET /me": { body: person }, "POST /auth/refresh": refresh });

    await renderScreen(<AuthView />);

    expect(await screen.findByText(person.name)).toBeOnTheScreen();
    expect(await loadSession()).toEqual(expiring);
  });

  test("um 401 na renovação remove a sessão e mostra a tela de login", async () => {
    await saveSession(expiring);
    mockApi({ ...health, "GET /me": { body: person }, "POST /auth/refresh": { status: 401 } });

    await renderScreen(<AuthView />);

    expect(await screen.findByText("Entrar na sua conta")).toBeOnTheScreen();
    expect(await loadSession()).toBeNull();
  });

  test("um 401 na renovação também desliga a biometria da conta", async () => {
    await saveSession(expiring);
    await saveBiometricPreference(person.id, true);
    mockApi({ ...health, "GET /me": { body: person }, "POST /auth/refresh": { status: 401 } });

    await renderScreen(<AuthView />);

    expect(await screen.findByText("Entrar na sua conta")).toBeOnTheScreen();
    expect(await readBiometricPreference(person.id)).toBe(false);
  });
});

test("descarta as chaves de demonstração e mostra a tela de login", async () => {
  await SecureStore.setItemAsync("repsquad_auth_token", "demo-token-antigo");
  await SecureStore.setItemAsync("repsquad_auth_user", JSON.stringify(person));
  mockApi(health);

  await renderScreen(<AuthView />);

  expect(await screen.findByText("Entrar na sua conta")).toBeOnTheScreen();
  expect(await SecureStore.getItemAsync("repsquad_auth_token")).toBeNull();
  expect(await SecureStore.getItemAsync("repsquad_auth_user")).toBeNull();
});

test("ignora uma sessão salva em formato inválido", async () => {
  await SecureStore.setItemAsync("repsquad_auth_session", "{");
  mockApi(health);

  await renderScreen(<AuthView />);

  expect(await screen.findByText("Entrar na sua conta")).toBeOnTheScreen();
  expect(await loadSession()).toBeNull();
});

const flows = [
  { button: "Entrar", method: "POST /auth/login", registering: false, status: 401, error: "E-mail ou senha incorretos." },
  { button: "Criar conta", method: "POST /auth/register", registering: true, status: 409, error: "Este e-mail já está cadastrado." },
];

async function fillForm(registering: boolean) {
  if (registering) {
    const name = await screen.findByPlaceholderText("Como quer ser chamado");
    await fireEvent.changeText(name, person.name);
  }
  const email = await screen.findByPlaceholderText("voce@exemplo.com");
  await fireEvent.changeText(email, person.email);
  await fireEvent.changeText(screen.getByPlaceholderText("Mínimo 8 caracteres"), "senha-de-teste");
}

test.each(flows)("$button aguarda a API, guarda o token e abre a sessão", async ({ button, method, registering }) => {
  let respond: (value: Response) => void = () => {};
  const pending = new Promise<Response>((resolve) => { respond = resolve; });
  mockApi({ ...health, [method]: () => pending });
  await renderScreen(<AuthView registering={registering} />);
  await fillForm(registering);

  const submit = screen.getByRole("button", { name: button });
  await userEvent.setup().press(submit);
  expect(submit).toBeDisabled();

  await act(async () => respond(Response.json(response, { status: registering ? 201 : 200 })));
  expect(await screen.findByText(person.name)).toBeOnTheScreen();
  expect(await loadSession()).toEqual(saved);
});

test.each([
  ...flows,
  {
    button: "Entrar",
    method: "POST /auth/login",
    registering: false,
    status: 429,
    error: "Muitas tentativas. Tente novamente em alguns minutos.",
  },
])("$button mostra o erro em português e reabilita o botão", async ({
  button, method, registering, status, error,
}) => {
  mockApi({ ...health, [method]: { status } });
  await renderScreen(<AuthView registering={registering} />);
  await fillForm(registering);

  const submit = screen.getByRole("button", { name: button });
  await userEvent.setup().press(submit);

  expect(await screen.findByText(error)).toBeOnTheScreen();
  expect(submit).toBeEnabled();
  expect(await loadSession()).toBeNull();
});
