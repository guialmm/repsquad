# 0022. Custo do Argon2 no mínimo recomendado pela OWASP

- **Data:** 2026-12-03
- **Status:** aceito
- **PR:** #181
- **Issue:** [#165](https://github.com/guialmm/repsquad/issues/165)

## Contexto

O teste de carga da #33 mostrou o login com p95 de 1,9 s quando 30 pessoas entram ao
mesmo tempo. A medição da #165 achou duas causas:

1. **A trava do contador de tentativas.** O contador do IP ficava travado (`FOR UPDATE`)
   durante a verificação da senha, e os logins do mesmo IP entravam numa fila.
2. **O custo do Argon2.** A API usava o padrão do `pwdlib`: 64 MiB de memória,
   3 passadas e 4 linhas por senha. Numa máquina de 12 núcleos, uma verificação levava
   46 ms, mas 30 juntas levavam 822 ms de mediana, porque a CPU e a memória viravam o
   gargalo. No Render, com bem menos CPU e memória, fica pior: 30 logins × 64 MiB
   seriam quase 2 GB.

Só corrigir a trava (causa 1) quase não mudou a rajada de 30 logins: o p95 continuou
perto de 1,6 s.

Opções consideradas para o Argon2:

- **Manter o padrão:** mais caro para quem tenta adivinhar senhas de um banco vazado,
  mas o login continua lento com o time todo entrando junto.
- **Mínimo recomendado pela OWASP para o Argon2id** (19 MiB, 2 passadas, 1 linha,
  do "Password Storage Cheat Sheet"): ainda é a configuração recomendada como segura
  para guardar senhas, e custa bem menos por login.
- **Trocar de algoritmo (bcrypt, scrypt):** não ajuda, e o Argon2id continua sendo a
  primeira recomendação da OWASP.

## Decisão

Usar o Argon2id com 19 MiB, 2 passadas e 1 linha (`app/security.py`). Os hashes antigos
continuam valendo e são refeitos com os parâmetros novos no próximo login certo de cada
pessoa (`verify_password_and_update` do `pwdlib`).

Junto, o login passou a contar a tentativa num comando só, antes de conferir a senha, e
a confirmar logo em seguida. A linha do IP fica travada por uma ida ao banco, e não
durante o Argon2. O limite por IP e por e-mail continua exato. Senha certa desfaz a
tentativa no IP e zera o e-mail, como antes.

## Consequências

- **Velocidade:** com 30 logins simultâneos do mesmo IP, o p95 caiu de cerca de 1,8 s
  para 0,4 a 0,5 s na máquina de desenvolvimento, e a mediana de cerca de 1 s para
  0,3 s. Uma verificação sozinha caiu de 46 ms para 26 ms. Os números estão no PR.
- **Segurança:** quem roubar o banco gasta menos para testar cada senha. O limite de
  tentativas por IP e por e-mail continua valendo para quem tenta pela API, e a
  configuração nova segue a recomendação da OWASP.
- **Login certo também ocupa vaga no limite do IP:** a tentativa é contada antes de
  conferir a senha e só é desfeita depois. Enquanto o Argon2 roda, um login certo ocupa
  uma das 30 vagas do IP. Com mais de 30 logins ao mesmo tempo do mesmo IP, ou com o IP
  já perto do limite, um login certo pode receber 429. Se o processo cair entre a
  contagem e o desfazer, a tentativa fica contada até a janela vencer. Na prática a
  janela é curta (dezenas de milissegundos por login) e o limite volta sozinho.
- **Transição:** enquanto uma conta não fizer login, o hash dela segue com os
  parâmetros antigos. Nesse período, a senha errada dessa conta demora cerca de 20 ms
  a mais que a de um e-mail sem conta, que é conferida com um hash dos parâmetros novos.
  Essa diferença some no primeiro login certo de cada conta. Com um app de poucas
  contas, todas do time, isso dura pouco.
- **Daqui para frente:** se o servidor ficar mais forte, dá para subir o custo de novo:
  basta mudar os parâmetros, e os hashes são refeitos sozinhos no login. Mudar os
  parâmetros pede um ADR novo, que substitui este.
