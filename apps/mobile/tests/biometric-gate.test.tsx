import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState, Text, type AppStateStatus } from "react-native";

import { useAuth } from "@/auth/auth-context";
import { BiometricGate, BiometricSetting } from "@/auth/biometric-gate";
import * as biometrics from "@/auth/biometrics";

jest.mock("@/auth/auth-context");
jest.mock("@/auth/biometrics");

const signOut = jest.fn();
const user = { id: 12, name: "Gui", email: "gui@example.com" };
const native = jest.mocked(biometrics);

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: jest.fn() });
  jest.mocked(useAuth).mockReturnValue({
    user, token: "token", isLoading: false, signOut, signIn: jest.fn(), signUp: jest.fn(),
  });
  native.supportsBiometrics.mockResolvedValue(true);
  native.readBiometricPreference.mockResolvedValue(false);
});

afterEach(() => jest.restoreAllMocks());

function renderGate() {
  return render(<BiometricGate><Text>Abas</Text><BiometricSetting /></BiometricGate>);
}

test("mantém as abas ocultas até a biometria ser confirmada", async () => {
  native.readBiometricPreference.mockResolvedValue(true);
  let confirm!: (result: boolean) => void;
  native.confirmBiometrics.mockImplementation(() => new Promise((resolve) => { confirm = resolve; }));
  await renderGate();

  await screen.findByText("RepSquad bloqueado");
  expect(screen.queryByText("Abas")).toBeNull();
  await waitFor(() => expect(native.confirmBiometrics).toHaveBeenCalledTimes(1));
  await act(async () => confirm(true));
  expect(await screen.findByText("Abas")).toBeTruthy();
});

test.each(["cancelamento", "falha"])("oferece nova tentativa e saída após %s", async (caseName) => {
  native.readBiometricPreference.mockResolvedValue(true);
  if (caseName === "cancelamento") native.confirmBiometrics.mockResolvedValueOnce(false);
  else native.confirmBiometrics.mockRejectedValueOnce(new Error("falha nativa"));
  native.confirmBiometrics.mockResolvedValueOnce(false);
  await renderGate();

  await screen.findByRole("alert");
  await fireEvent.press(screen.getByText("Tentar novamente"));
  await waitFor(() => expect(native.confirmBiometrics).toHaveBeenCalledTimes(2));
  await screen.findByRole("alert");
  await fireEvent.press(screen.getByText("Sair da conta"));
  await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
});

test("abre sem prompt quando a opção está desligada e salva a preferência por conta", async () => {
  await renderGate();

  const setting = await screen.findByLabelText("Pedir biometria ao abrir o app");
  expect(screen.getByText("Abas")).toBeTruthy();
  expect(native.confirmBiometrics).not.toHaveBeenCalled();
  native.confirmBiometrics.mockResolvedValue(true);
  await fireEvent(setting, "valueChange", true);
  await waitFor(() => expect(native.saveBiometricPreference).toHaveBeenCalledWith(user.id, true));
});

test("esconde a opção quando o dispositivo não oferece biometria", async () => {
  native.supportsBiometrics.mockResolvedValue(false);
  await renderGate();
  await screen.findByText("Abas");
  expect(screen.queryByLabelText("Pedir biometria ao abrir o app")).toBeNull();
});

test("pede novamente após cinco minutos em segundo plano", async () => {
  let change!: (state: AppStateStatus) => void;
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    change = listener;
    return { remove: jest.fn() };
  });
  const now = jest.spyOn(Date, "now").mockReturnValue(0);
  native.readBiometricPreference.mockResolvedValue(true);
  native.confirmBiometrics.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await renderGate();
  await screen.findByText("Abas");

  await act(() => {
    change("background");
    now.mockReturnValue(5 * 60_000);
    change("active");
  });

  expect(await screen.findByText("RepSquad bloqueado")).toBeTruthy();
  await waitFor(() => expect(native.confirmBiometrics).toHaveBeenCalledTimes(2));
});

test("sessão restaurada bloqueia se o cofre falhar, mas um novo login libera as abas", async () => {
  native.readBiometricPreference.mockRejectedValue(new Error("Cofre indisponível"));
  native.confirmBiometrics.mockResolvedValue(false);
  const restored = useAuth();
  const view = await renderGate();

  await screen.findByText("RepSquad bloqueado");
  expect(screen.queryByText("Abas")).toBeNull();
  await screen.findByRole("alert");
  await fireEvent.press(screen.getByText("Sair da conta"));
  expect(signOut).toHaveBeenCalledTimes(1);

  jest.mocked(useAuth).mockReturnValue({ ...restored, user: null, token: null });
  await view.rerender(<BiometricGate><Text>Login</Text></BiometricGate>);
  expect(screen.getByText("Login")).toBeOnTheScreen();

  jest.mocked(useAuth).mockReturnValue({ ...restored, freshAuthentication: true });
  await view.rerender(<BiometricGate><Text>Abas</Text></BiometricGate>);
  expect(await screen.findByText("Abas")).toBeOnTheScreen();
  expect(screen.queryByText("RepSquad bloqueado")).toBeNull();
  expect(native.confirmBiometrics).toHaveBeenCalledTimes(1);
});
