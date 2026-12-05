# 0024. Renovar o login trocando o token por um novo

- **Data:** 2026-12-05
- **Status:** proposto
- **PR:** a preencher
- **Issue:** [#203](https://github.com/guialmm/repsquad/issues/203)

## Contexto

O login é um JWT guardado no celular (`expo-secure-store`) que vale 30 dias
(`jwt_expire_days`). Depois disso, a pessoa precisa digitar e-mail e senha de novo, mesmo
usando o app todo dia. A #203 pede que quem usa o app continue logado.

O token já leva a versão da sessão (`sv`). Trocar a senha e "sair de todos os aparelhos"
sobem essa versão, e todo token antigo passa a dar 401.

Opções consideradas:

- **Token mais longo (por exemplo, 1 ano):** resolve sem código novo, mas um token vazado
  vale muito tempo, e quem para de usar o app continua logado para sempre.
- **Refresh token separado:** um token curto para as rotas e outro, longo e guardado no
  banco, só para renovar. É o padrão do OAuth2 e permite derrubar um aparelho específico.
  Custa uma tabela nova (migração), uma rota para cada aparelho e mais estado no app.
  Hoje o app não tem tela de aparelhos, e "sair de todos" já existe com a versão da sessão.
- **Trocar um token ainda válido por um novo:** uma rota (`POST /auth/refresh`) que recebe
  o token atual e devolve outro com o prazo inteiro. Não precisa de tabela nem de
  migração, e usa as mesmas checagens das outras rotas.

## Decisão

Criar `POST /auth/refresh`. Ela usa a mesma dependência de login das outras rotas
(`CurrentUser`) e devolve a mesma resposta do login: um token novo, de 30 dias, com a
mesma versão de sessão. Token vencido, de conta apagada, de sessão encerrada, inválido
ou ausente dá 401, como em qualquer rota.

O app renova o token ao abrir, quando faltar menos de 7 dias para vencer, e guarda o
novo no lugar do antigo. Sem internet, ou se a renovação falhar por outro motivo que não
seja 401, nada muda: o token antigo continua valendo e o app tenta de novo na próxima
abertura. Só o 401 desloga, como já acontece hoje.

Não usamos refresh token separado. Ele entra se um dia o app precisar derrubar um
aparelho só, ou se o prazo do token tiver de ficar bem mais curto.

## Consequências

- **Quem usa o app continua logado:** basta abrir o app pelo menos uma vez a cada 23 dias
  (30 dias de prazo menos os 7 de antecedência). Quem fica mais de 30 dias sem abrir
  precisa entrar de novo.
- **Token vazado:** quem tiver um token roubado consegue renová-lo para sempre, enquanto
  a sessão não for encerrada. A saída é a mesma de hoje: trocar a senha ou "sair de
  todos os aparelhos" sobe a versão da sessão e derruba esse token e os renovados a
  partir dele.
- **Sem migração e sem mudança que quebra o app antigo:** a rota é nova, e o app antigo
  continua funcionando sem ela.
- **Daqui para frente:** mudar o prazo do token ou a antecedência da renovação pede
  atualizar este ADR. Passar a usar refresh token separado pede um ADR novo, que
  substitui este.
