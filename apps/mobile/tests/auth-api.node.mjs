import assert from "node:assert/strict";
import test from "node:test";

import { ApiRequestError, getCurrentUser, login, register, setAuthToken } from "../src/api/client.ts";
import { translateAuthError } from "../src/auth/validation.ts";

const user = { id: 17, email: "pessoa@example.com", name: "Pessoa Teste" };
const credentials = { email: user.email, password: "senha-de-teste" };
const session = { access_token: "token-ficticio", token_type: "bearer", user };

test("envia cadastro e login como JSON, sem carregar um token anterior", async (t) => {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    requests.push([new URL(url).pathname, init]);
    return Response.json(session, { status: requests.length === 1 ? 201 : 200 });
  });
  setAuthToken("token-antigo");
  t.after(() => setAuthToken(null));

  assert.deepEqual(await register({ ...credentials, name: user.name }), session);
  assert.deepEqual(await login(credentials), session);
  assert.deepEqual(requests.map(([path]) => path), ["/auth/register", "/auth/login"]);
  for (const [path, init] of requests) {
    assert.equal(init.method, "POST");
    assert.equal(init.headers.get("Content-Type"), "application/json");
    assert.equal(init.headers.get("Authorization"), null);
    assert.deepEqual(JSON.parse(init.body), path.endsWith("/register") ? { ...credentials, name: user.name } : credentials);
  }
});

test("valida a sessão salva com o token explícito em /me", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(new URL(url).pathname, "/me");
    assert.equal(init.headers.get("Authorization"), "Bearer token-salvo");
    return Response.json(user);
  });
  setAuthToken("token-distinto");
  t.after(() => setAuthToken(null));

  assert.deepEqual(await getCurrentUser("token-salvo"), user);
});

test("traduz os erros HTTP da API sem mostrar o corpo retornado", async (t) => {
  for (const [status, message] of [
    [401, "E-mail ou senha incorretos."],
    [409, "Este e-mail já está cadastrado."],
    [422, "Dados inválidos. Confira os campos e tente novamente."],
  ]) {
    t.mock.method(globalThis, "fetch", async () => Response.json({ detail: "mensagem interna" }, { status }));
    await assert.rejects(login(credentials), (error) => {
      assert.ok(error instanceof ApiRequestError);
      assert.equal(error.status, status);
      assert.equal(translateAuthError(error), message);
      return true;
    });
    t.mock.restoreAll();
  }
});
