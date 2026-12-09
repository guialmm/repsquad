# 0026. Desbloqueio local por biometria

- **Data:** 2026-12-08
- **Status:** proposto
- **Issue:** [#204](https://github.com/guialmm/repsquad/issues/204)

## Contexto

Quem compartilha o celular pode querer proteger o acesso a uma sessão já salva. O
app usa Expo Go para parte dos testes e precisa continuar aceitando login por senha.

## Decisão

Usar [expo-local-authentication](https://docs.expo.dev/versions/v58.0.0/sdk/local-authentication/)
para desbloquear a interface com a biometria do sistema. A preferência começa desligada,
fica no SecureStore por conta e é apagada ao sair. Com a opção ativa, o app pede biometria
ao abrir e depois de cinco minutos em segundo plano. Se a checagem falhar ou for cancelada,
a pessoa pode tentar novamente ou sair para entrar com a senha. Se o cofre falhar ao
ler a preferência, a sessão restaurada permanece bloqueada, mas um novo login com
senha libera o acesso.

No iPhone com Face ID, a opção fica oculta no Expo Go. O Face ID pode ser usado num
build nativo com a mensagem de permissão configurada.

## Consequências

A API e o prazo da sessão continuam iguais. O teste do prompt real exige um dispositivo
com biometria cadastrada. A verificação local protege o acesso à interface do app.
