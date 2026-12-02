#!/usr/bin/env bash
# Teste: o arquivo opcional ERROS_COMPLETOS_EM (mensagens completas, que podem ter dados
# pessoais) precisa ser novo e só de quem roda (modo 600). Um arquivo que já existe, por
# exemplo com modo 644, é recusado e fica como estava. Não precisa de banco.
#
# Uso: scripts/db/testes/erros-completos-privados.sh
set -euo pipefail

# shellcheck source=scripts/db/_comum.sh
source "$(cd "$(dirname "$0")/.." && pwd)/_comum.sh"

modo() { stat -c '%a' "$1" 2>/dev/null || stat -f '%Lp' "$1"; }

temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
log="$temp/mensagens.txt"
echo "DETAIL:  Failing row contains (1, dado-pessoal@example.com)." >"$log"

# 1. Destino que já existe com modo 644: recusado, sem mudar o conteúdo.
existente="$temp/ja-existe.txt"
echo "conteúdo antigo" >"$existente"
chmod 644 "$existente"
ERROS_COMPLETOS_EM="$existente" diagnosticar "$log" "teste=1" 2>"$temp/saida1.txt"
grep -q "dado-pessoal" "$existente" && erro "FALHOU: gravou num arquivo que já existia"
[[ "$(modo "$existente")" == "644" ]] || erro "FALHOU: mudou as permissões do arquivo existente"
grep -q "já existe" "$temp/saida1.txt" || erro "FALHOU: não avisou que o arquivo já existe"

# 2. Link simbólico para um arquivo que ainda não existe: também recusado.
ln -s "$temp/alvo-do-link.txt" "$temp/link.txt"
ERROS_COMPLETOS_EM="$temp/link.txt" diagnosticar "$log" "teste=1" 2>/dev/null
[[ ! -e "$temp/alvo-do-link.txt" ]] || erro "FALHOU: gravou seguindo um link simbólico"

# 3. Destino novo: criado com modo 600 e com as mensagens completas.
novo="$temp/novo.txt"
ERROS_COMPLETOS_EM="$novo" diagnosticar "$log" "teste=1" 2>/dev/null
[[ "$(modo "$novo")" == "600" ]] || erro "FALHOU: o arquivo novo ficou com modo $(modo "$novo"), e não 600"
grep -q "dado-pessoal" "$novo" || erro "FALHOU: o arquivo novo não tem as mensagens completas"

# Em nenhum caso as mensagens vão para a tela.
grep -q "dado-pessoal" "$temp/saida1.txt" && erro "FALHOU: mostrou as mensagens na tela"
echo "OK: o arquivo de mensagens completas só é criado novo e com modo 600."
