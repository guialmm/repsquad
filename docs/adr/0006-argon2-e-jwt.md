# 0006. Senha com Argon2 e login com JWT

- **Data:** 2026-11-24 (implementado na #4)
- **Status:** aceito
- **Fonte:** documento de design, seção 5; `apps/api/app/security.py`

## Contexto

O app tem cadastro e login com e-mail e senha. A senha não pode ficar guardada de um
jeito que dê para recuperar se o banco vazar. E o app precisa provar quem é em cada
chamada sem o servidor guardar sessão (o Render pode reiniciar a qualquer hora).

## Decisão

- **Senha:** só o **hash Argon2** é guardado (biblioteca `pwdlib`). O Argon2 é lento de
  propósito, o que torna caro testar senhas em massa, e cada hash traz o próprio sal.
- **Login:** a API devolve um **JWT** assinado com o `JWT_SECRET` (HS256, biblioteca
  `pyjwt`). O token leva só o id do usuário (`sub`), a hora de criação (`iat`) e a
  validade (`exp`, 30 dias por padrão). O app manda o token no cabeçalho
  `Authorization: Bearer ...`.

## Consequências

- A API não guarda sessão: qualquer instância confere o token só com o segredo.
- O conteúdo de um JWT pode ser lido por qualquer um: **nunca** coloque e-mail, nome ou
  outro dado pessoal nele.
- Não dá para "deslogar" um token antes de vencer. Se o `JWT_SECRET` vazar, trocá-lo
  derruba todos os logins.
- Em produção a API não sobe com o segredo padrão ou com menos de 32 bytes.
- O Argon2 deixa o login e os testes mais lentos; os testes calculam o hash de teste uma
  vez só (`tests/factories.py`).
