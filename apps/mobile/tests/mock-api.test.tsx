/** O próprio mock da API: respostas sem corpo e rotas que o teste esqueceu de combinar. */
import { screen, waitFor } from "@testing-library/react-native";

import { API_URL } from "@/api/client";
import ProfileScreen from "@/app/(tabs)/profile";

import { mockApi, takeUnmatchedRequests } from "./helpers/mock-api";
import { renderScreen } from "./helpers/render-screen";

test("responde 204 sem corpo, como um DELETE que deu certo", async () => {
  mockApi({ "DELETE /routines/1": { status: 204 } });

  const response = await fetch(`${API_URL}/routines/1`, { method: "DELETE" });

  expect(response.status).toBe(204);
  expect(await response.text()).toBe("");
});

test("uma rota não combinada é anotada, mesmo que a tela engula o erro", async () => {
  mockApi({}); // esqueceu de combinar o GET /health

  await renderScreen(<ProfileScreen />);

  // A tela trata o erro (fica em "verificando" e tenta de novo): olhando só a tela, o
  // teste passaria.
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(screen.getByText("API: verificando")).toBeOnTheScreen();
  // Mas a chamada esquecida fica anotada, e o afterEach de tests/setup.ts reprova o teste.
  // Aqui a gente retira a anotação de propósito, só para provar que ela existe.
  expect(takeUnmatchedRequests()).toEqual(["GET /health"]);
});
