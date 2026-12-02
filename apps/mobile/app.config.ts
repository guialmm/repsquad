import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * O app.json continua sendo a configuração principal (o Release Please atualiza a versão
 * nele). Este arquivo só muda o que depende da variante do build.
 *
 * APP_VARIANT=development (perfil `development` do eas.json): o APK que fala com a API
 * de dev ganha outro pacote e outro nome. Assim ele instala ao lado do APK de produção,
 * sem substituir o outro nem misturar login, rascunho e fila de treinos.
 */
export default function appConfig({ config }: ConfigContext): ExpoConfig {
  const base = config as ExpoConfig;
  if (process.env.APP_VARIANT !== "development") return base;

  return {
    ...base,
    name: `${base.name} (dev)`,
    android: {
      ...base.android,
      package: `${base.android?.package}.dev`,
    },
  };
}
