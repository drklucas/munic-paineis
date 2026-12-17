"""Gera os arquivos Parquet do site estático a partir do Postgres local (munic-db).

Roda dentro de um container (não precisa de pyarrow/duckdb no Windows):
    bash site/exportar_dados.sh

Arquivos (em site/docs/dados/):
  cubo.parquet       contagem de respostas por ano x indicador x UF x faixa de porte x status
  valores.parquet    respostas numéricas (status 'valor') por município, com UF, faixa e população
  cult2021.parquet   índice de institucionalização da cultura em 2021 (0 a 5) por município
  mun2025.parquet    municípios por UF e faixa de porte em 2025
  indicador.parquet / indicador_fonte.parquet / faixa.parquet
  meta.json          totais da visão geral e data da exportação
"""
import json
import os
from datetime import date

import duckdb

SAIDA = "/saida"
dsn = (f"host={os.environ.get('PGHOST', 'munic-db')} port=5432 dbname=munic "
       f"user={os.environ.get('PGUSER', 'munic')} password={os.environ['PGPASSWORD']}")

con = duckdb.connect()
con.execute("INSTALL postgres; LOAD postgres;")
con.execute(f"ATTACH '{dsn}' AS pg (TYPE postgres, READ_ONLY)")


def pg(sql: str) -> str:
    """Executa o SQL no próprio Postgres (agregação lá, não no transporte)."""
    return "SELECT * FROM postgres_query('pg', $q$" + sql + "$q$)"


def exporta(nome: str, sql: str, ordem: str) -> None:
    caminho = f"{SAIDA}/{nome}.parquet"
    con.execute(f"COPY ({pg(sql)} ORDER BY {ordem}) TO '{caminho}' "
                "(FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 100000)")
    n = con.execute(f"SELECT count(*) FROM '{caminho}'").fetchone()[0]
    print(f"{nome:16} {n:>9,} linhas  {os.path.getsize(caminho) / 1e6:6.2f} MB")


exporta("cubo", """
SELECT r.ano::int AS ano, r.indicador, m.uf::text AS uf, p.faixa_cod::int AS faixa_cod, r.status,
       count(*)::int AS n
FROM munic.resposta r
JOIN ref.municipio m ON m.cod_ibge = r.cod_ibge
LEFT JOIN ref.populacao p ON p.cod_ibge = r.cod_ibge AND p.ano = r.ano
GROUP BY 1, 2, 3, 4, 5""", "indicador, ano, uf, faixa_cod, status")

exporta("valores", """
SELECT r.cod_ibge::int AS cod_ibge, r.ano::int AS ano, r.indicador, m.uf::text AS uf,
       p.faixa_cod::int AS faixa_cod, p.populacao::int AS populacao, r.valor_numerico::float8 AS valor
FROM munic.resposta r
JOIN ref.municipio m ON m.cod_ibge = r.cod_ibge
LEFT JOIN ref.populacao p ON p.cod_ibge = r.cod_ibge AND p.ano = r.ano
WHERE r.status = 'valor'""", "indicador, ano, cod_ibge")

exporta("cult2021", """
SELECT r.cod_ibge::int AS cod_ibge, m.uf::text AS uf, p.faixa_cod::int AS faixa_cod,
       (count(*) FILTER (WHERE r.status = 'sim'))::int AS pontos
FROM munic.resposta r
JOIN ref.municipio m ON m.cod_ibge = r.cod_ibge
LEFT JOIN ref.populacao p ON p.cod_ibge = r.cod_ibge AND p.ano = r.ano
WHERE r.ano = 2021 AND r.indicador LIKE 'cult\\_%' AND r.status <> 'municipio_inexistente'
GROUP BY 1, 2, 3""", "cod_ibge")

exporta("mun2025", """
SELECT m.uf::text AS uf, p.faixa_cod::int AS faixa_cod, count(*)::int AS n
FROM ref.populacao p JOIN ref.municipio m USING (cod_ibge)
WHERE p.ano = 2025 GROUP BY 1, 2""", "uf, faixa_cod")

exporta("faixa", "SELECT DISTINCT faixa_cod::int AS faixa_cod, faixa FROM ref.populacao", "faixa_cod")
exporta("indicador", "SELECT * FROM munic.indicador", "indicador")
exporta("indicador_fonte", "SELECT * FROM munic.indicador_fonte", "indicador, ano")

meta = {
    "municipios": con.execute(pg("SELECT count(*) FROM ref.municipio")).fetchone()[0],
    "indicadores": con.execute(pg("SELECT count(*) FROM munic.indicador")).fetchone()[0],
    "edicoes": con.execute(pg("SELECT count(*) FROM raw.fonte WHERE fonte LIKE 'munic%'")).fetchone()[0],
    "exportado_em": date.today().isoformat(),
}
with open(f"{SAIDA}/meta.json", "w", encoding="utf-8") as f:
    json.dump(meta, f, ensure_ascii=False)
print(meta)
