# Operação: backup e restauração do banco

Backup que nunca foi restaurado não é backup. Esta página explica como os treinos podem
voltar se algo der errado com o banco de produção, e o roteiro já testado para fazer isso.

A decisão (o que fazer, com que frequência e onde guardar) está no
[ADR 0013](adr/0013-backup-semanal-criptografado.md).

## As duas redes de proteção

| O que deu errado | Use | Até quanto tempo atrás |
|---|---|---|
| Alguém apagou ou estragou dados agora há pouco (migração errada, `delete` sem `where`) | **Restauração do Neon** | até **6 horas** |
| Problema notado depois de 6 horas, projeto do Neon apagado, conta perdida | **Backup semanal** (este repositório) | até **90 dias**, um backup por semana |

### O que o plano grátis do Neon oferece

Conferido na [página de planos do Neon](https://neon.com/docs/introduction/plans) em
2 de dezembro de 2026:

- **Restauração instantânea** (voltar a branch para um momento do passado): até **6 horas**
  para trás, com no máximo **1 GB de histórico de alterações** por projeto. Se o banco
  mudar mais de 1 GB nesse período, a janela fica menor.
- **Snapshots:** **1 manual**. Snapshots agendados (backup automático) **não** existem no
  plano grátis.
- Tudo isso fica **dentro da mesma conta** do Neon. Se o projeto for apagado ou a conta for
  perdida, vai junto.

Os limites podem mudar: confira de novo na página do Neon antes de contar com eles.

**Como usar a restauração do Neon:** no painel do Neon, abra o projeto, vá na área de
restauração (**Backup & Restore**, no painel atual), escolha a branch `production` e o momento (data e hora) de antes do
problema. O Neon guarda uma cópia do estado atual antes de restaurar, então dá para voltar
atrás. Se preferir olhar antes de mexer na produção, crie uma **branch nova a partir
daquele momento** e confira os dados nela.

## Backup semanal (GitHub Actions)

O workflow [`.github/workflows/backup.yml`](../.github/workflows/backup.yml):

1. roda **toda segunda às 03:17 (Brasília)** e também na mão (**Actions → Backup do banco →
   Run workflow**);
2. faz um `pg_dump` do banco de produção (`scripts/db/fazer-backup.sh`);
3. **criptografa antes de gravar no disco**, com AES-256 (gpg) e a senha do secret
   `BACKUP_PASSPHRASE`. O dump aberto nunca é gravado nem sai do runner;
4. guarda o arquivo criptografado como artifact do Actions por **90 dias**.

O repositório é **público**: qualquer pessoa logada no GitHub consegue baixar os artifacts.
Por isso o arquivo só sobe criptografado. Sem a senha, ele é ilegível. O log nunca mostra
a URL do banco nem as mensagens de erro das ferramentas (que podem ter dados dos
usuários): só a causa provável, numa lista fixa, e o código do erro do Postgres.

Se os secrets não estiverem configurados, o workflow **termina verde com um aviso**
("Backup pulado"), em vez de falhar.

O CI de todo PR (job `backup`) faz a ida e volta num Postgres de teste: backup, conferência
de que o arquivo não tem dados legíveis, restauração num banco vazio e comparação das
contagens de todas as tabelas. Ele também prova o "tudo ou nada": um backup truncado e um
erro no meio da restauração deixam o banco de destino vazio.

### Configuração (uma vez, feita pelo guialmm)

Logins, senhas e secrets são sempre da própria pessoa: nenhuma IA cria conta nem cola
segredo.

1. **Gere a senha dos backups**, longa e aleatória. No terminal:

   ```bash
   openssl rand -base64 32
   ```

2. **Guarde essa senha fora do GitHub**, num gerenciador de senhas, e compartilhe com o time
   do jeito que vocês guardam as outras senhas. **Sem ela, nenhum backup pode ser lido**: se
   ela se perder, os backups viram lixo. Se ela vazar, troque o secret: os próximos backups
   usam a nova, e os antigos (que usavam a vazada) somem em 90 dias. Quem tiver a senha
   antiga consegue ler os backups antigos até lá; se isso preocupar, apague esses
   artifacts na mão (**Actions → Backup do banco →** cada execução **→ Artifacts**).
3. **No Neon**, copie a URL **direta** (sem `-pooler` no endereço) da branch `production`.
   É a mesma que está no secret `DATABASE_URL_DIRECT` do environment `production`.
4. **No GitHub**, em **Settings → Environments → New environment**, crie o environment
   **`backup`**:
   - em **Deployment branches and tags**, escolha **Selected branches** e deixe só a
     `main` (assim os secrets nunca são liberados para outra branch);
   - **não** marque *Required reviewers*: o backup agendado ficaria esperando alguém
     aprovar toda semana;
   - secret `PROD_DATABASE_URL`: a URL do passo 3;
   - secret `BACKUP_PASSPHRASE`: a senha do passo 1.
5. Rode **Actions → Backup do banco → Run workflow** e confira que terminou verde, sem o aviso
   "Backup pulado", e com um artifact `repsquad-AAAA-MM-DD.dump.gpg` na página da execução.
6. **Faça o teste de restauração** abaixo com esse primeiro backup e anote o resultado no
   [histórico de testes](#histórico-de-testes-de-restauração).

### Quem fica sabendo se o backup falhar

O GitHub só avisa uma falha de workflow agendado para **quem mexeu por último no `cron`**
do arquivo, e só se essa pessoa tiver o aviso ligado. Por isso:

- o guialmm liga, em **github.com → Settings → Notifications → Actions**, a opção
  **Notify me for failed workflows only** (por e-mail ou na web);
- toda segunda, depois das 03:17, quem estiver de olho na operação confere em **Actions →
  Backup do banco** se a última execução ficou verde e se tem o artifact. Um backup pulado
  (secrets faltando) também aparece verde, então confira o aviso "Backup pulado".

**Atenção:** o GitHub **desliga workflows agendados** de repositório público depois de
60 dias sem nenhum commit. Se o projeto ficar parado, confira em **Actions** se o
"Backup do banco" continua ativo.

## Roteiro de restauração (testado)

Use para recuperar os dados e, de tempos em tempos (sugestão: a cada 3 meses), para
**provar que o backup funciona**. O banco de destino precisa estar **vazio**: o script se
recusa a restaurar num banco com tabelas, para um engano não sobrescrever a produção.

**O que precisa no computador:** `gpg` e o cliente do Postgres 18 **ou** o Docker. No Mac:

```bash
brew install gnupg libpq
```

Sem o `libpq`, os scripts usam o Docker sozinhos (imagem `postgres:18`).

### 1. Baixe o backup

No GitHub, **Actions → Backup do banco**, abra a execução da data desejada e baixe o artifact.
Ele vem dentro de um `.zip`; descompacte para ter o arquivo `repsquad-AAAA-MM-DD.dump.gpg`.

### 2. Prepare um banco vazio

- **Para testar** (banco descartável no seu computador): suba o Postgres do projeto e crie
  um banco novo.

  ```bash
  docker compose up -d db
  ```

  ```bash
  docker compose exec db psql -U treinos -d treinos -c "create database restauracao"
  ```

  A URL dele é `postgresql://treinos:treinos@localhost:5432/restauracao`.

- **Para recuperar a produção de verdade:** no Neon, crie uma branch nova e vazia (ou um
  projeto novo, se o antigo foi perdido) e use a URL **direta** dela. Depois de conferir os
  dados, aponte o `DATABASE_URL` do Render e o `DATABASE_URL_DIRECT` do GitHub para ela.

### 3. Restaure

Na raiz do repositório:

```bash
DESTINO_DATABASE_URL="postgresql://treinos:treinos@localhost:5432/restauracao" scripts/db/restaurar-backup.sh ~/Downloads/repsquad-AAAA-MM-DD.dump.gpg
```

O script pede a senha dos backups (ou lê da variável `BACKUP_PASSPHRASE`). Ele:

1. confere que o banco de destino está vazio: nenhuma tabela em nenhum esquema, fora os do
   próprio Postgres. Se recusar, a mensagem mostra até 5 tabelas que já existem, para você
   reconhecer o banco. Se for uma tabela criada pelo Neon numa branch nova (por exemplo, do
   Neon Auth), use outro banco vazio da branch ou desligue esse recurso nela;
2. descriptografa o backup **inteiro** para um arquivo temporário (apagado no fim) e confere
   que ele está completo. Se o arquivo estiver truncado ou a senha estiver errada, para
   aqui, sem tocar no banco;
3. restaura numa transação só: se der qualquer erro, nada fica gravado;
   - se algo falhar, o script mostra só a **causa provável** e o código do erro do Postgres
     (SQLSTATE), nunca as mensagens completas, porque elas podem ter dados dos usuários. Para
     investigar **na sua máquina**, rode de novo com `ERROS_COMPLETOS_EM=~/repsquad-erros.txt`
     na frente do comando: as mensagens completas vão para esse arquivo, criado só para
     você ler (modo 600). Ele precisa ser **novo**: se já existir, o script não grava. Apague-o
     depois e **nunca** use essa variável no GitHub Actions;
4. mostra quantas linhas tem cada tabela, a versão das migrações (`alembic_version`) e o
   tempo que levou.

### 4. Confira

- A **contagem de treinos** (`workout`) e de usuários (`app_user`) faz sentido para a data
  do backup?
- A `alembic_version` é a mesma da `main` daquela data? Se o código atual for mais novo,
  rode as migrações no banco restaurado (`uv run alembic upgrade head` dentro de
  `apps/api`, com o `DATABASE_URL` apontando para ele) antes de ligar a API nele.
- Para comparar com outro banco (por exemplo, a produção atual), rode nos dois:

  ```bash
  DATABASE_URL="<url do banco>" scripts/db/contar-linhas.sh
  ```

### 5. Limpe

Banco de teste: apague quando terminar, porque ele tem dados pessoais de verdade.

```bash
docker compose exec db psql -U treinos -d treinos -c "drop database restauracao"
```

Apague também o `.dump.gpg` e o `.zip` baixados.

## Histórico de testes de restauração

| Data | Backup usado | Destino | Tempo | Resultado |
|---|---|---|---|---|
| 2026-12-02 | backup do banco local de desenvolvimento (14 tabelas, ~4 mil linhas, 185 KB) | Postgres 16 local, banco vazio | backup 9 s, restauração 1 s (com Docker no lugar do `libpq`) | contagens iguais nas 14 tabelas; senha errada e banco não vazio recusados sem gravar nada |
| 2026-12-02 | o mesmo, cortado pela metade; e o inteiro num banco com uma sequência em conflito | Postgres 16 local | 1 s | truncado recusado antes de tocar no banco; erro na linha 500 do SQL desfez tudo (0 tabelas) |
| _a fazer_ | primeiro backup da produção | Postgres local, banco vazio | | |
