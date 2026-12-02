#!/usr/bin/env bash
# Teste: um banco com o `public` vazio, mas com uma tabela em outro esquema, NÃO está
# vazio. A restauração tem que recusar e não pode criar nada nele.
#
# Uso (cria e apaga o banco teste_outro_esquema):
#   ADMIN_DATABASE_URL=postgresql://treinos:treinos@localhost:5432/treinos \
#     scripts/db/testes/destino-com-outro-esquema.sh
set -euo pipefail

pasta_scripts="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=scripts/db/_comum.sh
source "$pasta_scripts/_comum.sh"

[[ -n "${ADMIN_DATABASE_URL:-}" ]] || erro "defina ADMIN_DATABASE_URL (um banco onde dá para criar outros)."
admin="$(url_libpq "$ADMIN_DATABASE_URL")"
destino="${admin%/*}/teste_outro_esquema"
export BACKUP_PASSPHRASE="senha-do-teste-de-esquema"

apagar_banco() {
  pg_ferramenta psql "$admin" --no-psqlrc --quiet \
    --command="drop database if exists teste_outro_esquema" >/dev/null 2>&1 || true
}
apagar_banco
temp="$(mktemp -d)"
trap 'rm -rf "$temp"; apagar_banco' EXIT

pg_ferramenta psql "$admin" --no-psqlrc --quiet --set=ON_ERROR_STOP=1 \
  --command="create database teste_outro_esquema" >/dev/null
pg_ferramenta psql "$destino" --no-psqlrc --quiet --set=ON_ERROR_STOP=1 \
  --command="create schema outro_app" \
  --command="create table outro_app.cliente (id int)" >/dev/null

# Qualquer backup serve: o do próprio banco de administração.
ORIGEM_DATABASE_URL="$admin" "$pasta_scripts/fazer-backup.sh" "$temp/teste.dump.gpg" >/dev/null

if DESTINO_DATABASE_URL="$destino" "$pasta_scripts/restaurar-backup.sh" "$temp/teste.dump.gpg" \
  >"$temp/saida.txt" 2>&1; then
  cat "$temp/saida.txt"
  erro "FALHOU: restaurou num banco que tem uma tabela no esquema outro_app"
fi
cat "$temp/saida.txt"
grep -q "outro_app.cliente" "$temp/saida.txt" || erro "FALHOU: a mensagem não diz qual tabela já existe"
tabelas=$(pg_ferramenta psql "$destino" --no-psqlrc --quiet --tuples-only --no-align \
  --command="select count(*) from pg_tables where schemaname = 'public'")
[[ "$tabelas" == "0" ]] || erro "FALHOU: a restauração criou $tabelas tabelas no public"
echo "OK: banco com tabela em outro esquema recusado, sem restaurar nada."
