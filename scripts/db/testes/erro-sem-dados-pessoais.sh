#!/usr/bin/env bash
# Teste: quando a restauração falha, a saída NÃO pode ter valores dos registros.
#
# Em erros de restrição, o Postgres põe a linha inteira no DETAIL ("Failing row contains
# (..., email, ...)"). Este teste monta um backup que falha assim na restauração e confere
# que o e-mail fictício não aparece em nada que o script imprime.
#
# Uso (cria e apaga os bancos teste_vazamento_origem e teste_vazamento_destino):
#   ADMIN_DATABASE_URL=postgresql://treinos:treinos@localhost:5432/treinos \
#     scripts/db/testes/erro-sem-dados-pessoais.sh
set -euo pipefail

pasta_scripts="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=scripts/db/_comum.sh
source "$pasta_scripts/_comum.sh"

[[ -n "${ADMIN_DATABASE_URL:-}" ]] || erro "defina ADMIN_DATABASE_URL (um banco onde dá para criar outros)."
admin="$(url_libpq "$ADMIN_DATABASE_URL")"
origem="${admin%/*}/teste_vazamento_origem"
destino="${admin%/*}/teste_vazamento_destino"
valor_pessoal="vazou-este-email@example.com"
export BACKUP_PASSPHRASE="senha-do-teste-de-vazamento"

apagar_bancos() {
  pg_ferramenta psql "$admin" --no-psqlrc --quiet \
    --command="drop database if exists teste_vazamento_origem" \
    --command="drop database if exists teste_vazamento_destino" >/dev/null 2>&1 || true
}
apagar_bancos
temp="$(mktemp -d)"
trap 'rm -rf "$temp"; apagar_bancos' EXIT

pg_ferramenta psql "$admin" --no-psqlrc --quiet --set=ON_ERROR_STOP=1 \
  --command="create database teste_vazamento_origem" \
  --command="create database teste_vazamento_destino" >/dev/null

# Na origem, o e-mail entra em "pessoa" ANTES de entrar em "bloqueio", então a regra passa.
# Na restauração, "bloqueio" é carregada primeiro (ordem alfabética), e a cópia de
# "pessoa" falha com o e-mail no DETAIL.
pg_ferramenta psql "$origem" --no-psqlrc --quiet --set=ON_ERROR_STOP=1 >/dev/null <<SQL
create table public.bloqueio (email text);
create function public.liberado(text) returns boolean language sql
  as \$\$ select not exists (select 1 from public.bloqueio where email = \$1) \$\$;
create table public.pessoa (id int, email text check (public.liberado(email)));
insert into public.pessoa values (1, '$valor_pessoal');
insert into public.bloqueio values ('$valor_pessoal');
SQL

ORIGEM_DATABASE_URL="$origem" "$pasta_scripts/fazer-backup.sh" "$temp/teste.dump.gpg" >/dev/null

if DESTINO_DATABASE_URL="$destino" "$pasta_scripts/restaurar-backup.sh" "$temp/teste.dump.gpg" \
  >"$temp/saida.txt" 2>&1; then
  cat "$temp/saida.txt"
  erro "a restauração deveria ter falhado"
fi

echo "--- saída da restauração que falhou ---"
cat "$temp/saida.txt"
echo "---------------------------------------"
if grep -q "vazou-este-email" "$temp/saida.txt"; then
  erro "FALHOU: o valor de um registro apareceu na saída da restauração"
fi
tabelas=$(pg_ferramenta psql "$destino" --no-psqlrc --quiet --tuples-only --no-align \
  --command="select count(*) from pg_tables where schemaname = 'public'")
[[ "$tabelas" == "0" ]] || erro "FALHOU: sobraram $tabelas tabelas de uma restauração parcial"
echo "OK: a restauração falhou sem mostrar valores dos registros e o banco ficou vazio."
