import * as Sentry from "@sentry/react-native";

import {
  REMOVED,
  initSentry,
  scrub,
  scrubBreadcrumb,
  scrubEvent,
  sentryEnvironment,
} from "@/monitoring/sentry";

jest.mock("@sentry/react-native", () => ({ init: jest.fn() }));

const EMAIL = "ana@exemplo.com";
const PASSWORD = "senha-super-secreta";
const TOKEN = "eyJhbGciOiJIUzI1NiJ9.abc.def";
const DSN = "https://chave@o0.ingest.sentry.io/0";
// Um nome sem rótulo nenhum, como chegaria num console.log("treino da", nome).
const PERSONAL = "Beatriz Fictícia";

describe("filtro de dados pessoais", () => {
  it("tira senha, token e e-mail em qualquer profundidade", () => {
    const data = {
      password: PASSWORD,
      senha: PASSWORD,
      access_token: TOKEN,
      email: EMAIL,
      nested: [{ new_password: PASSWORD, reps: 8 }],
      weight_kg: 100,
    };

    expect(scrub(data)).toEqual({
      password: REMOVED,
      senha: REMOVED,
      access_token: REMOVED,
      email: REMOVED,
      nested: [{ new_password: REMOVED, reps: 8 }],
      weight_kg: 100,
    });
  });

  it("tira e-mail e Bearer token do meio de um texto", () => {
    const cleaned = scrub(
      `falhou para ${EMAIL} com Authorization: Bearer ${TOKEN}`,
    );

    expect(cleaned).not.toContain(EMAIL);
    expect(cleaned).not.toContain(TOKEN);
    expect(cleaned).toContain("falhou para");
  });

  it("tira headers sensíveis que vêm como pares", () => {
    const headers = [
      ["Authorization", `Bearer ${TOKEN}`],
      ["Cookie", "s=1"],
      ["Accept", "json"],
    ];

    expect(scrub(headers)).toEqual([
      ["Authorization", REMOVED],
      ["Cookie", REMOVED],
      ["Accept", "json"],
    ]);
  });

  it("no evento, apaga corpo, cookies e o usuário inteiro, até o id", () => {
    const event: Sentry.Event = {
      request: {
        url: "https://api/auth/login",
        headers: { Authorization: `Bearer ${TOKEN}`, "User-Agent": "app" },
        cookies: { session: "abc" },
        data: { email: EMAIL, password: PASSWORD, name: "Ana" },
      },
      user: { id: "42", email: EMAIL, ip_address: "10.0.0.1", username: "ana" },
      exception: {
        values: [{ type: "Error", value: `e-mail ${EMAIL} inválido` }],
      },
      breadcrumbs: [{ category: "console", message: `login de ${EMAIL}` }],
    };

    const cleaned = scrubEvent(event);

    expect(cleaned.request?.data).toBeUndefined();
    expect(cleaned.request?.cookies).toBeUndefined();
    expect(cleaned.request?.headers).toBeUndefined();
    expect(cleaned.user).toBeUndefined();
    const sent = JSON.stringify(cleaned);
    for (const secret of [EMAIL, PASSWORD, TOKEN])
      expect(sent).not.toContain(secret);
  });

  it("tira a query string, onde vai o texto digitado na busca", () => {
    const event: Sentry.Event = {
      request: {
        url: "https://api/exercises?q=supino+da+ana#topo",
        query_string: "q=supino",
      },
      breadcrumbs: [
        {
          category: "fetch",
          data: {
            url: "https://api/exercises?q=supino+da+ana",
            status_code: 500,
          },
        },
      ],
    };

    const cleaned = scrubEvent(event);

    expect(cleaned.request?.url).toBe("https://api/exercises");
    expect(cleaned.request?.query_string).toBe(REMOVED);
    expect(cleaned.breadcrumbs?.[0].data).toEqual({
      url: "https://api/exercises",
      status_code: 500,
    });
    expect(JSON.stringify(cleaned)).not.toContain("supino");
  });

  it("no rastro de uma chamada à API, tira a query string da busca na hora de gravar", () => {
    const breadcrumb: Sentry.Breadcrumb = {
      type: "http",
      category: "fetch",
      data: {
        method: "GET",
        url: "https://api/exercises?q=supino%20inclinado",
        status_code: 200,
      },
    };

    expect(scrubBreadcrumb(breadcrumb)?.data).toEqual({
      method: "GET",
      url: "https://api/exercises",
      status_code: 200,
    });
  });

  it("tira os cabeçalhos inteiros, mesmo os de nome neutro, do evento e dos rastros", () => {
    const event: Sentry.Event = {
      request: {
        url: "https://api/workouts",
        headers: { "X-Nota": `treino da ${PERSONAL}`, Accept: "json" },
      },
      breadcrumbs: [
        {
          category: "xhr",
          data: {
            url: "https://api/workouts",
            request_headers: { "X-Nota": PERSONAL },
            response_headers: { "X-Eco": PERSONAL },
            headers: { "X-Nota": PERSONAL },
          },
        },
      ],
    };

    const cleaned = scrubEvent(event);

    expect(cleaned.request?.headers).toBeUndefined();
    expect(cleaned.breadcrumbs?.[0].data).toEqual({
      url: "https://api/workouts",
    });
    expect(JSON.stringify(cleaned)).not.toContain(PERSONAL);
  });

  it("o rastro gravado também sai sem cabeçalhos", () => {
    const breadcrumb: Sentry.Breadcrumb = {
      category: "fetch",
      data: {
        url: "https://api/x?q=1",
        request_headers: { "X-Nota": PERSONAL },
      },
    };

    expect(scrubBreadcrumb(breadcrumb)?.data).toEqual({ url: "https://api/x" });
  });

  it("descarta o rastro do console na hora de gravar: ele pode ter texto livre", () => {
    const breadcrumb: Sentry.Breadcrumb = {
      category: "console",
      level: "log",
      message: `treino da ${PERSONAL}`,
      data: { arguments: ["treino da", PERSONAL] },
    };

    expect(scrubBreadcrumb(breadcrumb)).toBeNull();
  });

  it("um valor pessoal no console não chega ao evento, mas os outros rastros ficam", () => {
    const event: Sentry.Event = {
      breadcrumbs: [
        {
          category: "console",
          message: `treino da ${PERSONAL}`,
          data: { arguments: [PERSONAL] },
        },
        {
          category: "fetch",
          data: { url: "https://api/workouts", status_code: 500 },
        },
      ],
    };

    const cleaned = scrubEvent(event);

    expect(JSON.stringify(cleaned)).not.toContain(PERSONAL);
    expect(cleaned.breadcrumbs).toEqual([
      {
        category: "fetch",
        data: { url: "https://api/workouts", status_code: 500 },
      },
    ]);
  });

  it("não mexe em números, nulos e booleanos", () => {
    expect(scrub({ a: 1, b: null, c: true })).toEqual({
      a: 1,
      b: null,
      c: true,
    });
  });
});

describe("liga e desliga", () => {
  it("sem DSN, o Sentry não é inicializado", () => {
    expect(initSentry(undefined)).toBe(false);
    expect(initSentry("")).toBe(false);
    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it("com DSN, liga com o filtro e sem dados pessoais", () => {
    expect(initSentry(DSN, "dev")).toBe(true);

    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: DSN,
        environment: "dev",
        beforeSend: scrubEvent,
        beforeBreadcrumb: scrubBreadcrumb,
        sendDefaultPii: false,
        attachScreenshot: false,
        attachViewHierarchy: false,
      }),
    );
  });

  it.each([
    [undefined, true, "dev"],
    [undefined, false, "production"],
    ["staging", false, "staging"],
  ])("ambiente %s (dev=%s) vira %s", (configured, isDev, expected) => {
    expect(sentryEnvironment(configured, isDev)).toBe(expected);
  });
});
