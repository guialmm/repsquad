# shellcheck shell=bash
# Funções usadas pelos scripts de backup e restauração. Não rode este arquivo direto:
# os outros scripts fazem `source` dele.
#
# Regra de ouro: NUNCA imprimir a URL do banco nem as mensagens de erro das ferramentas
# (podem ter a URL e dados pessoais). O repositório é público e o log do GitHub Actions
# também. Por isso não há `set -x` aqui, e os erros passam pelo `diagnosticar`.

# Versão das ferramentas do Postgres (pg_dump, pg_restore, psql) usada quando elas não
# estão instaladas no computador. O pg_dump precisa ser da mesma versão do banco ou mais
# nova, e o pg_restore precisa ser da mesma versão do pg_dump ou mais nova.
PG_IMAGEM="${PG_IMAGEM:-postgres:18}"

erro() {
  echo "ERRO: $*" >&2
  exit 1
}

# Aceita a URL no formato do projeto (postgresql+psycopg://...) e devolve no formato
# que as ferramentas do Postgres entendem (postgresql://...).
url_libpq() {
  local url="$1"
  url="${url/postgresql+psycopg:\/\//postgresql://}"
  url="${url/postgres+psycopg:\/\//postgresql://}"
  printf '%s' "$url"
}

# Mostra o que deu errado SEM repetir as mensagens das ferramentas. Elas podem ter o
# endereço do banco e, em erros de cópia ou de restrição, valores dos registros (o DETAIL
# "Failing row contains (...)", por exemplo). Por isso só sai daqui o que está numa lista
# permitida: causas conhecidas, em texto nosso, e os códigos SQLSTATE do Postgres.
# Uso: diagnosticar <arquivo-com-as-mensagens> <códigos de saída...>
diagnosticar() {
  local log="$1"
  shift
  echo "Códigos de saída: $*" >&2
  local achou=0
  causa() {
    if grep -q -i -E "$1" "$log"; then
      echo "Causa provável: $2" >&2
      achou=1
    fi
  }
  causa 'bad session key|bad passphrase' "senha do backup (BACKUP_PASSPHRASE) errada."
  # Com a senha errada, o pg_restore também reclama do arquivo: só uma das duas causas.
  [[ $achou == 1 ]] || causa 'MDC check failed|read error|invalid packet|unexpected end|no valid OpenPGP|could not read from input file|input file is too short|does not appear to be a valid archive|unexpected EOF' \
    "arquivo de backup estragado ou incompleto (download pela metade?)."
  causa 'password authentication failed' "usuário ou senha do banco errados na URL."
  causa 'could not translate host name|nodename nor servname|Name or service not known' "endereço do banco não encontrado (confira a URL)."
  causa 'Connection refused|timeout expired|Operation timed out|could not connect' "não deu para conectar no banco (ele está no ar?)."
  causa 'database "[^"]*" does not exist' "o banco da URL não existe."
  causa 'server version mismatch' "o pg_dump é mais antigo que o banco: use um pg_dump mais novo."
  # Com VERBOSITY=sqlstate, o psql escreve só "ERROR:  23514". Mesmo assim, pegamos só o
  # código de 5 letras e números, nada mais da linha.
  local codigos
  codigos=$(grep -o -E '(ERROR|FATAL|PANIC): +[0-9A-Z]{5}$' "$log" | grep -o -E '[0-9A-Z]{5}$' | sort -u | paste -s -d ' ' - || true)
  if [[ -n "$codigos" ]]; then
    echo "Código do erro no Postgres (SQLSTATE): $codigos" >&2
    echo "Significado: https://www.postgresql.org/docs/current/errcodes-appendix.html" >&2
    achou=1
  fi
  [[ $achou == 1 ]] || echo "Causa desconhecida." >&2
  # Na sua máquina, dá para guardar as mensagens completas num arquivo para investigar.
  # Elas podem ter dados pessoais: nunca use isto no GitHub Actions e apague o arquivo depois.
  # O arquivo precisa ser NOVO: um que já existe mantém as permissões dele (por exemplo
  # 644, legível por outros usuários da máquina), e um link simbólico grava em outro lugar.
  # O noclobber (set -C) garante isso também na hora de gravar, e o umask 077 cria com 600.
  if [[ -n "${ERROS_COMPLETOS_EM:-}" ]]; then
    if [[ -e "$ERROS_COMPLETOS_EM" || -L "$ERROS_COMPLETOS_EM" ]]; then
      echo "Não gravei as mensagens completas: $ERROS_COMPLETOS_EM já existe. Use um arquivo novo." >&2
    elif (umask 077 && set -C && cat "$log" >"$ERROS_COMPLETOS_EM") 2>/dev/null; then
      echo "Mensagens completas salvas em $ERROS_COMPLETOS_EM (podem ter dados pessoais: apague depois)." >&2
    else
      echo "Não deu para gravar as mensagens completas em $ERROS_COMPLETOS_EM." >&2
    fi
  else
    echo "Para ver as mensagens completas na sua máquina, rode de novo com ERROS_COMPLETOS_EM=<arquivo>." >&2
  fi
}

# Roda pg_dump, pg_restore ou psql. Usa a ferramenta instalada, se houver; senão, roda
# a mesma ferramenta dentro do Docker (imagem $PG_IMAGEM).
# Uso: pg_ferramenta <pg_dump|pg_restore|psql> <url ou ""> [argumentos...]
# Com a url vazia, a ferramenta não conecta em banco nenhum (pg_restore -f -, por exemplo).
pg_ferramenta() {
  local ferramenta="$1" url="$2"
  shift 2
  local conexao=()
  [[ -z "$url" ]] || conexao=(--dbname="$url")
  if command -v "$ferramenta" >/dev/null 2>&1; then
    "$ferramenta" ${conexao[@]+"${conexao[@]}"} "$@"
    return
  fi
  command -v docker >/dev/null 2>&1 ||
    erro "$ferramenta não encontrado. Instale o cliente do Postgres (no Mac: brew install libpq) ou o Docker."
  # Dentro do contêiner, "localhost" é o próprio contêiner. No Mac e no Windows, o
  # computador é alcançado por host.docker.internal; no Linux, usamos a rede do host.
  local rede=()
  if [[ "$(uname -s)" == "Linux" ]]; then
    rede=(--network host)
  else
    url="${url/@localhost:/@host.docker.internal:}"
    url="${url/@localhost\//@host.docker.internal/}"
    url="${url/@127.0.0.1:/@host.docker.internal:}"
    url="${url/@127.0.0.1\//@host.docker.internal/}"
    [[ -z "$url" ]] || conexao=(--dbname="$url")
  fi
  # A forma ${rede[@]+...} funciona também no bash 3.2 (o padrão do Mac) com set -u.
  docker run --rm -i ${rede[@]+"${rede[@]}"} "$PG_IMAGEM" "$ferramenta" ${conexao[@]+"${conexao[@]}"} "$@"
}

# Lê a senha de criptografia do backup: da variável BACKUP_PASSPHRASE ou, se ela não
# existir e houver um terminal, perguntando (sem mostrar o que é digitado).
ler_senha_backup() {
  if [[ -n "${BACKUP_PASSPHRASE:-}" ]]; then
    return
  fi
  [[ -t 0 ]] || erro "defina a variável BACKUP_PASSPHRASE com a senha dos backups."
  read -r -s -p "Senha dos backups (BACKUP_PASSPHRASE): " BACKUP_PASSPHRASE
  echo >&2
  [[ -n "$BACKUP_PASSPHRASE" ]] || erro "senha vazia."
  export BACKUP_PASSPHRASE
}

# Pasta temporária só para o gpg, para não mexer nas chaves pessoais de quem roda.
gpg_temporario() {
  GNUPGHOME="$(mktemp -d)"
  export GNUPGHOME
  chmod 700 "$GNUPGHOME"
}
