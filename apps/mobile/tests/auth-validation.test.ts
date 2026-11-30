/** Validação dos campos de login e cadastro, e tradução dos erros da API. */
import {
  translateAuthError,
  validateEmail,
  validateName,
  validatePassword,
} from "@/auth/validation";

describe("validateName", () => {
  test.each(["", "   "])("pede o nome quando está vazio (%j)", (name) => {
    expect(validateName(name)).toBe("Informe seu nome.");
  });

  test("aceita um nome", () => {
    expect(validateName("Gui")).toBeNull();
  });
});

describe("validateEmail", () => {
  test.each(["", "  "])("pede o e-mail quando está vazio (%j)", (email) => {
    expect(validateEmail(email)).toBe("Informe seu e-mail.");
  });

  test.each(["sem-arroba", "gui@", "gui@exemplo", "gui @exemplo.com"])(
    "recusa e-mail inválido (%s)",
    (email) => {
      expect(validateEmail(email)).toBe("E-mail inválido.");
    },
  );

  test("aceita e-mail com espaços em volta", () => {
    expect(validateEmail("  gui@exemplo.com ")).toBeNull();
  });
});

describe("validatePassword", () => {
  test("pede a senha quando está vazia", () => {
    expect(validatePassword("")).toBe("Informe sua senha.");
  });

  test("recusa menos de 8 caracteres, o mesmo mínimo da API", () => {
    expect(validatePassword("1234567")).toBe("A senha deve ter pelo menos 8 caracteres.");
  });

  test("conta um emoji como um caractere, como a API", () => {
    expect(validatePassword("123456🔒")).toBe("A senha deve ter pelo menos 8 caracteres.");
    expect(validatePassword("1234567🔒")).toBeNull();
  });

  test("aceita exatamente 8 caracteres", () => {
    expect(validatePassword("12345678")).toBeNull();
  });
});

describe("translateAuthError", () => {
  test.each([
    ["API respondeu 401", "E-mail ou senha incorretos."],
    ["API respondeu 409", "Este e-mail já está cadastrado."],
    ["API respondeu 422", "Dados inválidos. Confira os campos e tente novamente."],
    ["Network request failed", "Não foi possível conectar ao servidor. Tente novamente."],
    ["The operation was aborted", "Não foi possível conectar ao servidor. Tente novamente."],
    ["Failed to fetch", "Não foi possível conectar ao servidor. Tente novamente."],
    ["Request timeout", "Não foi possível conectar ao servidor. Tente novamente."],
    ["invalid credentials", "E-mail ou senha incorretos."],
    ["E-mail já existe", "Este e-mail já está cadastrado."],
  ])("traduz %j", (message, expected) => {
    expect(translateAuthError(new Error(message))).toBe(expected);
  });

  test.each(["Conta bloqueada.", "HTTP 500: unexpected database error"])(
    "traduz uma falha desconhecida (%s) para uma mensagem genérica",
    (message) => {
      expect(translateAuthError(new Error(message))).toBe("Ocorreu um erro inesperado. Tente novamente.");
    },
  );

  test("reconhece cancelamento pelo tipo do erro", () => {
    expect(translateAuthError(new DOMException("Cancelado", "AbortError"))).toBe(
      "Não foi possível conectar ao servidor. Tente novamente.",
    );
  });

  test("erro que não é Error vira mensagem genérica", () => {
    expect(translateAuthError("???")).toBe("Ocorreu um erro inesperado. Tente novamente.");
  });
});
