const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_AUTH_ERROR = "Ocorreu um erro inesperado. Tente novamente.";

export const MIN_PASSWORD_LENGTH = 8;

export function validateName(name: string): string | null {
  if (!name.trim()) {
    return "Informe seu nome.";
  }
  return null;
}

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) {
    return "Informe seu e-mail.";
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return "E-mail inválido.";
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) {
    return "Informe sua senha.";
  }
  if ([...password].length < MIN_PASSWORD_LENGTH) {
    return `A senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  }
  return null;
}

export function translateAuthError(error: unknown): string {
  if (!(error instanceof Error)) {
    return GENERIC_AUTH_ERROR;
  }

  const message = error.message.toLowerCase();
  const status = "status" in error && typeof error.status === "number"
    ? String(error.status)
    : message.match(/\b[45]\d{2}\b/)?.[0];

  if (status === "429") {
    return "Muitas tentativas. Tente novamente em alguns minutos.";
  }
  if (status === "422") {
    return "Dados inválidos. Confira os campos e tente novamente.";
  }
  if (status === "409" || (!status && /already (exists|registered)|já existe/.test(message))) {
    return "Este e-mail já está cadastrado.";
  }
  if (status === "401" || (!status && /credencia|invalid credentials/.test(message))) {
    return "E-mail ou senha incorretos.";
  }
  if (
    !status &&
    (error.name === "AbortError" || /abort|timeout|network|failed to fetch|fetch failed/.test(message))
  ) {
    return "Não foi possível conectar ao servidor. Tente novamente.";
  }
  return GENERIC_AUTH_ERROR;
}
