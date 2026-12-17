#!/bin/bash
# Roda no PC (Git Bash), com o munic-db no ar. Gera site/docs/dados/*.parquet.
set -euo pipefail
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
PGPASSWORD=$(grep '^POSTGRES_PASSWORD=' ../.env | cut -d= -f2-)
mkdir -p docs/dados
docker run --rm --network munic_default \
  -e PGPASSWORD="$PGPASSWORD" -e PGHOST=munic-db \
  -v "$(pwd -W)/exportar_dados.py:/exportar_dados.py:ro" \
  -v "$(pwd -W)/docs/dados:/saida" \
  python:3.12-slim bash -c "pip install -q --root-user-action=ignore duckdb && python /exportar_dados.py"
