# Política de privacidade do RepSquad

**Última atualização:** 1º de dezembro de 2026

O RepSquad é um app de registro de treinos de musculação feito por um grupo de amigos,
sem fins lucrativos. Esta página explica, em linguagem simples, quais dados o app guarda,
por quê, onde, por quanto tempo e como você pode pedir para ver ou apagar os seus, como
manda a Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018).

## Quem cuida dos seus dados

O time do RepSquad: guialmm, LGvinagre, MarcosBertamini e PedroSouza347 (usuários do
GitHub). Os pedidos sobre os seus dados são feitos no próprio app: veja
[Seus direitos e como exercer](#seus-direitos-e-como-exercer).

## Quais dados guardamos

| Dado | Para quê |
|---|---|
| **E-mail** | Entrar na sua conta. Não mandamos propaganda. |
| **Nome** | Mostrar no app e, no modo turma, para o seu grupo. |
| **Senha** | Entrar na sua conta. Guardamos só um código embaralhado (hash Argon2), nunca a senha em si: nem o time consegue ler. |
| **Treinos** | Rotinas, pastas, exercícios que você criou, treinos feitos (cargas, repetições, datas) e recordes. É o motivo de o app existir: montar seu histórico, seus gráficos e seus recordes. |
| **Tentativas de login erradas** | Proteger sua conta contra quem tenta adivinhar a senha. Guardamos só um código embaralhado (hash) do e-mail e do endereço IP, com o número de erros, e o contador deixa de valer depois de 15 minutos. |

**Não** guardamos localização, contatos, fotos nem dados de saúde além dos treinos que
você mesmo registra. O app **não** tem anúncios, **não** usa ferramentas de análise ou
rastreamento e **não** vende nem repassa seus dados a ninguém.

## O que fica no seu celular

- O token de acesso (o "crachá" que mantém você logado), no armazenamento seguro do
  sistema (`expo-secure-store`).
- O treino em andamento, uma cópia das rotinas e da biblioteca de exercícios, e os
  treinos que ainda não foram enviados, para o app funcionar sem internet na academia.

Sair da conta apaga o token e os seus dados de login do celular. Desinstalar o app apaga
tudo o que ele guardou no celular.

## Onde os dados ficam

- **API:** no [Render](https://render.com), um serviço de hospedagem.
- **Banco de dados:** no [Neon](https://neon.tech), um serviço de banco PostgreSQL.

Os dois servidores ficam nos **Estados Unidos**. Usamos os planos gratuitos desses
serviços, e a conexão entre o app e a API é criptografada (HTTPS).

As imagens dos exercícios vêm da base aberta free-exercise-db, hospedada no GitHub. Ao
carregá-las, o seu celular se conecta ao GitHub, que vê o seu endereço IP, como em
qualquer site.

## Quem vê os seus dados

- **Você:** tudo o que é seu.
- **O seu grupo, no modo turma:** só o que o ranking e as metas mostram (nome, treinos
  da semana e o melhor 1RM estimado por exercício), e só depois que você entra no grupo.
  Sair do grupo para de mostrar.
- **O time do RepSquad:** tem acesso técnico ao banco para manter o app no ar e só olha
  os dados quando precisa resolver um problema.

Ninguém mais. Os seus treinos não são públicos.

## Por quanto tempo

Enquanto a sua conta existir. Quando você apaga a conta, os seus dados pessoais e os seus
treinos são apagados de verdade, e não só escondidos. Os contadores de tentativas de login deixam de valer em 15
minutos.

## Seus direitos e como exercer

Pela LGPD, você pode:

- **saber** quais dados temos sobre você e **receber uma cópia** deles;
- **corrigir** dados errados (nome e e-mail);
- **apagar** a sua conta e os seus dados;
- **tirar o consentimento** a qualquer hora, o que, na prática, é apagar a conta.

Como pedir: **pelo próprio app**, na tela **Perfil**, logado na sua conta. Assim só você
consegue pedir algo sobre os seus dados, sem precisar mandar e-mail nem documento.

- **Exportar meus dados:** baixa um arquivo com tudo o que é seu (conta sem a senha,
  rotinas, treinos, recordes e grupos).
- **Apagar minha conta:** pede a senha de novo e apaga a conta e os seus dados **de
  verdade**, na hora. Você sai dos grupos e some dos rankings.

Essas duas opções estão sendo construídas (issues #59 e #61 do repositório). A edição de
nome e e-mail no Perfil ainda não existe; até ela chegar, para corrigir esses dados você
pode apagar a conta e criar outra.

## Mudanças nesta política

Se esta política mudar, a data lá em cima muda junto, e o histórico fica no
[repositório do projeto](https://github.com/guialmm/repsquad/commits/main/docs/privacidade.md).
Mudanças importantes também são avisadas no app.
