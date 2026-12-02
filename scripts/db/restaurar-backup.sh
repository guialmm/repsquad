#!/usr/bin/env bash
# Restaura um backup feito pelo fazer-backup.sh num banco VAZIO.
#
# Uso:
#   DESTINO_DATABASE_URL=postgresql://... BACKUP_PASSPHRASE=... \
#     scripts/db/restaurar-backup.sh repsquad-2026-12-02.dump.gpg
#
# Por segurança, o script se recusa a restaurar num banco que já tem tabelas: assim um
# engano no DESTINO_DATABASE_URL não mistura dados nem sobrescreve a produção.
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
trap 'rm -rf "$GNUPGHOME" "$log_erros"' EXIT

echo "1/3 Conferindo se o banco de destino está vazio..."
if ! tabelas=$(pg_ferramenta psql "$url" --no-psqlrc --quiet --tuples-only --no-align \
  --command="select count(*) from pg_tables where schemaname = 'public'" 2>"$log_erros"); then
  echo "Não deu para conectar no banco de destino (endereços escondidos):" >&2
  esconder <"$log_erros" >&2
  exit 1
fi
[[ "$tabelas" == "0" ]] ||
  erro "o banco de destino já tem $tabelas tabela(s). Use um banco novo e vazio (veja docs/operacao.md)."

echo "2/3 Descriptografando e restaurando..."
inicio=$(date +%s)
# O pg_restore transforma o backup em SQL e o psql executa. Assim, um backup feito com
# um pg_dump mais novo restaura num Postgres mais antigo: só tiramos o
# "SET transaction_timeout", que o Postgres 16 ou anterior não conhece.
# ON_ERROR_STOP + --single-transaction: qualquer erro desfaz tudo.
if ! gpg --batch --quiet --pinentry-mode loopback --decrypt --passphrase-fd 3 "$arquivo" \
  3< <(printf '%s' "$BACKUP_PASSPHRASE") 2>"$log_erros" |
  pg_ferramenta pg_restore "" --no-owner --no-privileges --file=- 2>>"$log_erros" |
  sed '/^SET transaction_timeout = 0;$/d' |
  pg_ferramenta psql "$url" --no-psqlrc --quiet --single-transaction --set=ON_ERROR_STOP=1 \
    >/dev/null 2>>"$log_erros"; then
  echo "A restauração falhou e nada foi gravado. Mensagens (endereços escondidos):" >&2
  esconder <"$log_erros" >&2
  exit 1
fi
segundos=$(($(date +%s) - inicio))

echo "3/3 Linhas por tabela no banco restaurado:"
DATABASE_URL="$url" "$(dirname "$0")/contar-linhas.sh"
echo "Restauração concluída em $segundos s."
