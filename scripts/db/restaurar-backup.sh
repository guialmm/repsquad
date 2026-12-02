#!/usr/bin/env bash
# Restaura um backup feito pelo fazer-backup.sh num banco VAZIO.
#
# Uso:
#   DESTINO_DATABASE_URL=postgresql://... BACKUP_PASSPHRASE=... \
#     scripts/db/restaurar-backup.sh repsquad-2026-12-02.dump.gpg
#
# Por segurança, o script se recusa a restaurar num banco que já tem tabelas, em qualquer
# esquema (não só no public): assim um engano no DESTINO_DATABASE_URL não mistura dados
# nem sobrescreve a produção.
# A restauração é tudo ou nada (uma transação só): se der erro no meio, o banco de
# destino fica vazio como estava.
set -euo pipefail

# shellcheck source=scripts/db/_comum.sh
source "$(dirname "$0")/_comum.sh"

[[ $# -eq 1 ]] || erro "uso: $0 <arquivo.dump.gpg>"
arquivo="$1"
[[ -f "$arquivo" ]] || erro "arquivo não encontrado: $arquivo"
[[ -n "${DESTINO_DATABASE_URL:-}" ]] || erro "defina a variável DESTINO_DATABASE_URL (o banco vazio que vai receber o backup)."
command -v gpg >/dev/null 2>&1 || erro "gpg não encontrado (no Mac: brew install gnupg)."
ler_senha_backup
gpg_temporario

url="$(url_libpq "$DESTINO_DATABASE_URL")"
log_erros="$(mktemp)"
# Pasta só de quem roda (700): o SQL temporário tem os dados abertos e é apagado no fim,
# mesmo se der erro.
pasta_temp="$(mktemp -d)"
chmod 700 "$pasta_temp"
sql="$pasta_temp/restauracao.sql"
trap 'rm -rf "$GNUPGHOME" "$log_erros" "$pasta_temp"' EXIT

echo "1/3 Conferindo se o banco de destino está vazio..."
# Conta as tabelas (comuns, particionadas e externas) de TODOS os esquemas de usuário, e
# não só do public: um banco de outro app, com o public vazio, também não está vazio.
# Ficam de fora só os esquemas do próprio Postgres. Os nomes não são dados pessoais, então
# mostramos até 5 deles para a pessoa reconhecer o banco.
if ! tabelas=$(pg_ferramenta psql "$url" --no-psqlrc --quiet --tuples-only --no-align \
  --set=VERBOSITY=sqlstate 2>"$log_erros" <<'SQL'
select format('%I.%I', n.nspname, c.relname)
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p', 'f')
  and n.nspname not in ('pg_catalog', 'information_schema')
  and n.nspname not like 'pg\_toast%'
  and n.nspname not like 'pg\_temp\_%'
order by 1;
SQL
); then
  echo "Não deu para conectar no banco de destino." >&2
  diagnosticar "$log_erros" "psql=1"
  exit 1
fi
if [[ -n "$tabelas" ]]; then
  quantas=$(printf '%s\n' "$tabelas" | wc -l | tr -d ' ')
  exemplos=$(printf '%s\n' "$tabelas" | head -n 5 | paste -s -d ' ' -)
  erro "o banco de destino já tem $quantas tabela(s), por exemplo: $exemplos. Use um banco novo e vazio (veja docs/operacao.md)."
fi

echo "2/3 Descriptografando e conferindo o backup inteiro..."
inicio=$(date +%s)
# Primeiro o backup INTEIRO vira um arquivo SQL temporário, e só depois o banco é tocado.
# Num pipe direto para o psql, um gpg ou pg_restore que falhasse no meio (arquivo
# truncado, senha errada) deixaria o psql receber um SQL pela metade e confirmar uma
# restauração parcial. Assim, se algo falhar aqui, o banco de destino nem é aberto.
# O pg_restore transforma o backup em SQL, e isso permite restaurar num Postgres mais
# antigo que o pg_dump: só tiramos o "SET transaction_timeout", que o Postgres 16 ou
# anterior não conhece.
# LC_ALL=C: mensagens do gpg em inglês, que é o que o diagnosticar reconhece.
set +e
LC_ALL=C gpg --batch --quiet --pinentry-mode loopback --decrypt --passphrase-fd 3 "$arquivo" \
  3< <(printf '%s' "$BACKUP_PASSPHRASE") 2>"$log_erros" |
  pg_ferramenta pg_restore "" --no-owner --no-privileges --file=- 2>>"$log_erros" |
  sed '/^SET transaction_timeout = 0;$/d' >"$sql"
status=("${PIPESTATUS[@]}")
set -e
if [[ "${status[*]}" != "0 0 0" ]]; then
  echo "O backup não pôde ser lido. O banco de destino não foi tocado." >&2
  diagnosticar "$log_erros" "gpg=${status[0]} pg_restore=${status[1]} sed=${status[2]}"
  exit 1
fi
# Defesa extra: o pg_restore sempre termina o SQL com esta linha. Se ela não está lá,
# o SQL está incompleto.
if ! tail -n 5 "$sql" | grep -q '^-- PostgreSQL database dump complete$'; then
  erro "o backup está incompleto (falta o fim do dump). O banco de destino não foi tocado."
fi

echo "   Restaurando..."
# ON_ERROR_STOP + --single-transaction: qualquer erro no SQL desfaz tudo. O --file=- é
# necessário: o psql só abre a transação única para comandos vindos de -c ou -f.
# VERBOSITY=sqlstate: o psql escreve só o código do erro, sem o DETAIL e o CONTEXT, que
# podem ter valores dos registros. E o diagnosticar só mostra o que está na lista dele.
if ! pg_ferramenta psql "$url" --no-psqlrc --quiet --single-transaction --set=ON_ERROR_STOP=1 \
  --set=VERBOSITY=sqlstate --file=- <"$sql" >/dev/null 2>>"$log_erros"; then
  echo "A restauração falhou e nada foi gravado." >&2
  diagnosticar "$log_erros" "psql=1"
  exit 1
fi
segundos=$(($(date +%s) - inicio))

echo "3/3 Linhas por tabela no banco restaurado:"
DATABASE_URL="$url" "$(dirname "$0")/contar-linhas.sh"
echo "Restauração concluída em $segundos s."
