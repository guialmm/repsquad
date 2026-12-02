#!/usr/bin/env bash
# Faz o backup do banco com pg_dump e criptografa antes de gravar no disco.
#
# Uso:
#   ORIGEM_DATABASE_URL=postgresql://... BACKUP_PASSPHRASE=... \
#     scripts/db/fazer-backup.sh repsquad-2026-12-02.dump.gpg
#
# O arquivo gerado é um pg_dump no formato "custom" (-Fc), criptografado com AES-256
# (gpg, senha simétrica). Sem a senha, ninguém consegue ler. O dump sem criptografia
# nunca é gravado no disco: ele passa direto do pg_dump para o gpg.
set -euo pipefail

# shellcheck source=scripts/db/_comum.sh
source "$(dirname "$0")/_comum.sh"

[[ $# -eq 1 ]] || erro "uso: $0 <arquivo-de-saida.dump.gpg>"
saida="$1"
[[ -n "${ORIGEM_DATABASE_URL:-}" ]] || erro "defina a variável ORIGEM_DATABASE_URL (o banco de onde sai o backup)."
command -v gpg >/dev/null 2>&1 || erro "gpg não encontrado (no Mac: brew install gnupg)."
ler_senha_backup
gpg_temporario

url="$(url_libpq "$ORIGEM_DATABASE_URL")"
log_erros="$(mktemp)"
parcial="$saida.parcial"
trap 'rm -rf "$GNUPGHOME" "$log_erros" "$parcial"' EXIT

inicio=$(date +%s)
# --no-owner e --no-privileges: os usuários do Neon (neondb_owner etc.) não existem no
# banco de destino; quem restaura vira o dono de tudo.
# LC_ALL=C: mensagens em inglês, que é o que o diagnosticar reconhece.
set +e
pg_ferramenta pg_dump "$url" --format=custom --no-owner --no-privileges 2>"$log_erros" |
  LC_ALL=C gpg --batch --yes --quiet --pinentry-mode loopback --symmetric --cipher-algo AES256 \
    --passphrase-fd 3 --output "$parcial" 3< <(printf '%s' "$BACKUP_PASSPHRASE") 2>>"$log_erros"
status=("${PIPESTATUS[@]}")
set -e
if [[ "${status[*]}" != "0 0" ]]; then
  echo "O backup falhou." >&2
  diagnosticar "$log_erros" "pg_dump=${status[0]} gpg=${status[1]}"
  exit 1
fi
mv "$parcial" "$saida"

tamanho=$(wc -c <"$saida" | tr -d ' ')
echo "Backup criptografado gravado em $saida ($tamanho bytes, $(($(date +%s) - inicio)) s)."
