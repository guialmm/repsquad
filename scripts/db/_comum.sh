# shellcheck shell=bash
# Funções usadas pelos scripts de backup e restauração. Não rode este arquivo direto:
# os outros scripts fazem `source` dele.
#
# Regra de ouro: NUNCA imprimir a URL do banco. O repositório é público e o log do
# GitHub Actions também. Por isso não há `set -x` aqui.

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

# Esconde endereço, usuário e IP das mensagens de erro do Postgres antes de mostrar.
# Exemplo: connection to server at "ep-x.neon.tech" (1.2.3.4) -> at "***" (***)
esconder() {
  sed -E 's/"[^"]*"/"***"/g; s/([0-9]{1,3}\.){3}[0-9]{1,3}/***/g; s#postgres(ql)?(\+psycopg)?://[^[:space:]]*#***#g'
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
