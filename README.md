# MUNIC: capacidades estatais em pequenos municípios

Painéis estáticos com dados da Pesquisa de Informações Básicas Municipais (MUNIC/IBGE), 2004–2025.
As consultas rodam no navegador (DuckDB-WASM) sobre arquivos Parquet; não há servidor.

- `docs/`: o site publicado no GitHub Pages (`index.html`, `app.js`, `style.css`, `dados/`).
- `exportar_dados.py` / `exportar_dados.sh`: geram `docs/dados/` a partir do banco Postgres do projeto.

## Atualizar os dados
1. Suba o banco local (`docker compose up -d` na pasta do projeto).
2. Rode `bash exportar_dados.sh`.
3. Faça commit e push de `docs/dados/`.

## Testar localmente
`python -m http.server 8000 -d docs` e abra http://localhost:8000
