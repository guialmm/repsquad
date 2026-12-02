import type { ConfigContext, ExpoConfig } from "expo/config";

import appJson from "../app.json";
import buildConfig from "../app.config";

const base = appJson.expo as ExpoConfig;
const context = (config: ExpoConfig): ConfigContext => ({
  config,
  projectRoot: "",
  staticConfigPath: null,
  packageJsonPath: null,
});

describe("app.config", () => {
  const original = process.env.APP_VARIANT;

  afterEach(() => {
    if (original === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = original;
  });

  it("mantém o pacote e o nome do app.json sem variante (preview e produção)", () => {
    delete process.env.APP_VARIANT;
    const config = buildConfig(context(base));
    expect(config.android?.package).toBe("com.guialmm.repsquad");
    expect(config.name).toBe("RepSquad");
    expect(config.version).toBe(base.version);
  });

  it("usa outro pacote e outro nome no APK de dev", () => {
    process.env.APP_VARIANT = "development";
    const config = buildConfig(context(base));
    expect(config.android?.package).toBe("com.guialmm.repsquad.dev");
    expect(config.name).toBe("RepSquad (dev)");
    expect(config.android?.adaptiveIcon).toEqual(base.android?.adaptiveIcon);
  });
});
