#!/usr/bin/env bash
# Mostra quantas linhas tem cada tabela do banco e a versão das migrações. Serve para
# conferir uma restauração: rode no banco de origem e no restaurado e compare.
#
# Uso:
#   DATABASE_URL=postgresql://... scripts/db/contar-linhas.sh
set -euo pipefail

# shellcheck source=scripts/db/_comum.sh
source "$(dirname "$0")/_comum.sh"

[[ -n "${DATABASE_URL:-}" ]] || erro "defina a variável DATABASE_URL (o banco a conferir)."
url="$(url_libpq "$DATABASE_URL")"

# query_to_xml conta as linhas de cada tabela numa consulta só, sem precisar de um
# script por tabela. Saída: "tabela|linhas", em ordem alfabética.
pg_ferramenta psql "$url" --no-psqlrc --quiet --tuples-only --no-align --set=ON_ERROR_STOP=1 <<'SQL'
select table_name || '|' ||
       (xpath('/row/c/text()',
              query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name),
                           false, true, '')))[1]::text
from information_schema.tables
where table_schema = 'public' and table_type = 'BASE TABLE'
order by table_name;
select 'alembic_version=' || coalesce(string_agg(version_num, ','), '(nenhuma)')
from alembic_version;
SQL
