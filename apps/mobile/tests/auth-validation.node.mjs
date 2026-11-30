import assert from "node:assert/strict";
import test from "node:test";

import {
  translateAuthError,
  validateEmail,
  validateName,
  validatePassword,
} from "../src/auth/validation.ts";

test("valida nome e e-mail antes do cadastro", () => {
  assert.equal(validateName(" "), "Informe seu nome.");
  assert.equal(validateName("Pessoa Teste"), null);
  assert.equal(validateEmail(" "), "Informe seu e-mail.");
  assert.equal(validateEmail("pessoa@"), "E-mail inválido.");
  assert.equal(validateEmail(" pessoa@example.com "), null);
});

test("exige oito caracteres na senha, incluindo caracteres Unicode", () => {
  const message = "A senha deve ter pelo menos 8 caracteres.";
  assert.equal(validatePassword(""), "Informe sua senha.");
  assert.equal(validatePassword("1234567"), message);
  assert.equal(validatePassword("123456🔒"), message);
  assert.equal(validatePassword("1234567🔒"), null);
  assert.equal(validatePassword("12345678"), null);
});

test("traduz credenciais inválidas, e-mail já cadastrado e erro de validação", () => {
  assert.equal(translateAuthError(new Error("HTTP 401")), "E-mail ou senha incorretos.");
  assert.equal(translateAuthError(new Error("invalid credentials")), "E-mail ou senha incorretos.");
  assert.equal(translateAuthError(new Error("HTTP 409")), "Este e-mail já está cadastrado.");
  assert.equal(translateAuthError(new Error("E-mail já existe")), "Este e-mail já está cadastrado.");
  assert.equal(
    translateAuthError(new Error("HTTP 422: invalid input")),
    "Dados inválidos. Confira os campos e tente novamente.",
  );
});

test("traduz falhas de rede e cancelamentos", () => {
  const message = "Não foi possível conectar ao servidor. Tente novamente.";
  assert.equal(translateAuthError(new TypeError("Failed to fetch")), message);
  assert.equal(translateAuthError(new Error("Network request failed")), message);
  assert.equal(translateAuthError(new Error("Request timeout")), message);
  assert.equal(translateAuthError(new DOMException("Canceled", "AbortError")), message);
});

test("mostra uma mensagem em português para falhas desconhecidas", () => {
  const message = "Ocorreu um erro inesperado. Tente novamente.";
  assert.equal(translateAuthError(new Error("HTTP 500: unexpected database error")), message);
  assert.equal(translateAuthError(null), message);
});
