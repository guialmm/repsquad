# Política de privacidade do RepSquad

**Última atualização:** 2 de dezembro de 2026

O RepSquad é um app de registro de treinos de musculação feito por um grupo de amigos,
sem fins lucrativos. Esta página explica, em linguagem simples, quais dados o app guarda,
por quê, onde, por quanto tempo e como você pode pedir para ver ou apagar os seus, como
manda a Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018).

## Quem cuida dos seus dados

O time do RepSquad: guialmm, LGvinagre, MarcosBertamini e PedroSouza347 (usuários do
GitHub). Contato para qualquer assunto de privacidade: **deivertc2014@gmail.com**
(PedroSouza347, pelo time). Como fazer um pedido está em
[Seus direitos e como exercer](#seus-direitos-e-como-exercer).

## Quais dados guardamos

| Dado | Para quê |
|---|---|
| **E-mail** | Entrar na sua conta. Não mandamos propaganda. |
| **Nome** | Mostrar no app e, quando o modo turma chegar (issue #19), para o seu grupo. |
| **Senha** | Entrar na sua conta. Guardamos só um código embaralhado (hash Argon2), nunca a senha em si: nem o time consegue ler. |
| **Treinos** | Rotinas, pastas, exercícios que você criou, treinos feitos (cargas, repetições, datas) e recordes. É o motivo de o app existir: montar seu histórico, seus gráficos e seus recordes. |
| **Tentativas de login erradas** | Proteger sua conta contra quem tenta adivinhar a senha. Guardamos um código embaralhado (hash) do e-mail e do endereço IP, com o número de erros. O contador deixa de contar depois de 15 minutos, mas o registro fica no banco (ver "Por quanto tempo"). |

**Não** guardamos localização, contatos, fotos nem dados de saúde além dos treinos que
você mesmo registra. O app **não** tem anúncios, **não** usa ferramentas de análise ou
rastreamento e **não** vende nem repassa seus dados a ninguém.

Está planejado um serviço de relatório de erros (Sentry, issue #56), para o time saber
quando o app ou a API quebram. Esses relatórios **não** vão levar senha, token nem e-mail.
Quando ele entrar, esta política será atualizada antes.

## O que fica no seu celular

Hoje:

- A sua sessão: o token de acesso (o "crachá" que mantém você logado) e o seu nome e
  e-mail, no armazenamento seguro do sistema (`expo-secure-store`).
- Para treinar sem internet (issue #13), num banco local do app (`expo-sqlite`), separado
  por conta: o treino em andamento, uma cópia das suas rotinas (com as pastas) e da
  biblioteca de exercícios, e os treinos finalizados que ainda não foram enviados.

Para tirar a sua sessão do celular, use **Perfil → Sair da conta**: ela apaga o token e
os seus dados de login. Sair da conta **não apaga** o treino em andamento, as cópias das
rotinas e da biblioteca nem os treinos ainda não enviados: assim nenhum treino se perde, e
eles são enviados quando a mesma conta entrar de novo. Outra conta que entrar no mesmo
celular não vê esses dados. Desinstalar o app apaga esse banco local. Só desinstalar o app não basta em todos os celulares: no iPhone, o
sistema pode manter o armazenamento seguro mesmo depois de desinstalar, e a sessão volta
se o app for instalado de novo.

## Onde os dados ficam

- **API:** no [Render](https://render.com), um serviço de hospedagem.
- **Banco de dados:** no [Neon](https://neon.tech), um serviço de banco PostgreSQL.

Os dois servidores ficam nos **Estados Unidos**. Usamos os planos gratuitos desses
serviços, e a conexão entre o app e a API é criptografada (HTTPS).

Como os servidores ficam fora do Brasil, usar o app envolve **transferência internacional**
dos seus dados (art. 33 da LGPD). Lá, os dados ficam só nas contas do time no Render e no
Neon, com acesso restrito ao time, e são usados só para fazer o app funcionar.

**Log técnico:** a API registra cada acesso no log do Render (horário, endereço chamado,
resposta e o endereço IP de onde veio o pedido), para o time investigar erros. Esse log não
tem senha nem treinos, só o time vê, e ele é guardado pelo prazo que o Render define para o
plano usado; depois disso é apagado pelo próprio Render.

**Cópias de segurança:** uma cópia **criptografada** do banco fica guardada no
[GitHub](https://github.com) (onde fica o código do projeto), também nos Estados Unidos.
Só o time tem a senha para abrir. Veja o prazo em [Por quanto tempo](#por-quanto-tempo).

As imagens dos exercícios vêm da base aberta free-exercise-db, hospedada no GitHub. Ao
carregá-las, o seu celular se conecta ao GitHub, que vê o seu endereço IP, como em
qualquer site.

## Quem vê os seus dados

- **Você:** tudo o que é seu.
- **O seu grupo, quando o modo turma chegar (issue #19):** o seu grupo vai ver só o que
  o ranking e as metas mostram (nome, treinos da semana e o melhor 1RM estimado por
  exercício), e só depois que você entrar no grupo. Sair do grupo para de mostrar.
- **O time do RepSquad:** tem acesso técnico ao banco para manter o app no ar e só olha
  os dados quando precisa resolver um problema.

Ninguém mais. Os seus treinos não são públicos.

## Por quanto tempo

Enquanto a sua conta existir. Quando você apaga a conta, os seus dados pessoais e os seus
treinos são apagados de verdade, e não só escondidos.

Os contadores de tentativas de login erradas **deixam de contar** depois de 15 minutos, mas
**continuam guardados** no banco: hoje não há limpeza automática deles. Eles têm só um
código embaralhado (hash) do e-mail e do IP, o número de erros e a data. O hash esconde
o e-mail e o IP de quem olha o banco, mas não é impossível de reverter: alguém com acesso
ao banco consegue descobrir um IP ou conferir um e-mail testando valores possíveis. Por
isso o acesso ao banco é restrito ao time.

**Cópias de segurança:** uma vez por semana, o banco inteiro é copiado para um arquivo
criptografado, guardado por **90 dias** e depois apagado sozinho. Por isso, dados
apagados continuam nessas cópias por até 90 dias. Elas só são usadas se for preciso
recuperar o banco depois de um problema.

## Seus direitos e como exercer

Pela LGPD, você pode:

- **saber** quais dados temos sobre você e **receber uma cópia** deles;
- **corrigir** dados errados (nome e e-mail);
- **apagar** a sua conta e os seus dados;
- **tirar o consentimento** a qualquer hora, o que, na prática, é apagar a conta.

### Como pedir hoje: por e-mail

Mande um e-mail para **deivertc2014@gmail.com** dizendo o que você quer (cópia, correção
ou exclusão). Vale também se você perdeu o acesso à sua conta.

Para ter certeza de que o pedido é seu, o time responde **para o e-mail cadastrado na
conta** e só atende depois da sua confirmação por lá. Não mande senha nem documento. O
prazo de resposta é de até 15 dias.

### Pelo app (planejado)

Quando as issues #59 e #61 entrarem, a tela **Perfil** do app vai ter:

- **Exportar meus dados:** baixa um arquivo com tudo o que é seu (conta sem a senha,
  rotinas, treinos, recordes e grupos).
- **Apagar minha conta:** pede a senha de novo e apaga a conta e os seus dados **de
  verdade**, na hora. Você sai dos grupos e some dos rankings.

A edição de nome e e-mail no Perfil ainda não está planejada; até lá, a correção é pelo
e-mail acima.

## Mudanças nesta política

Se esta política mudar, a data lá em cima muda junto, e o histórico fica no
[repositório do projeto](https://github.com/guialmm/repsquad/commits/main/docs/privacidade.md).
Mudanças importantes também são avisadas no app.
