// Painéis MUNIC: as consultas rodam no navegador (DuckDB-WASM) sobre os Parquet de dados/.
// As consultas são as mesmas dos dashboards do Metabase (metabase/criar_dashboards.py),
// adaptadas às tabelas pré-agregadas geradas por site/exportar_dados.py.
import * as duckdb from "https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.29.0/+esm";

// ------------------------------------------------------------------ constantes
const UFS = ["AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA", "PB",
  "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO"];
const PORTES = [[1, "Até 5 mil"], [2, "Até 10 mil"], [3, "Até 20 mil"], [4, "Até 50 mil"],
  [5, "Até 100 mil"], [6, "Até 500 mil"]];
const STATUS = {
  sim: "Sim", nao: "Não", valor: "Valor numérico", sem_informacao: "Sem informação",
  nao_aplicavel: "Não aplicável", nao_investigada: "Não investigada", sem_microdado: "Sem microdado",
  municipio_inexistente: "Município inexistente",
};
const TABELAS = ["cubo", "valores", "cult2021", "mun2025", "faixa", "indicador", "indicador_fonte"];
const NOTA = `<strong>Como ler:</strong> % sim = municípios que responderam <em>Sim</em> ÷ municípios que
  responderam <em>Sim</em> ou <em>Não</em> naquele ano. Não entram: sem informação, não aplicável, não
  investigada. O filtro <strong>Porte</strong> usa a população do próprio ano da pesquisa.`;

const fmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// ------------------------------------------------------------------ estado e filtros
const estado = { pagina: "visao", uf: "", porte: 0, ind: "cult_conselho" };
let conn, meta, indicadores = [], faixas = [];

function F() {
  let s = "";
  if (UFS.includes(estado.uf)) s += ` AND uf = '${estado.uf}'`;
  if (estado.porte >= 1 && estado.porte <= 6) s += ` AND faixa_cod <= ${Number(estado.porte)}`;
  return s;
}
const FUF = () => (UFS.includes(estado.uf) ? ` AND uf = '${estado.uf}'` : "");
const IND = () => estado.ind.replace(/'/g, "''");
const PORTE_SQL = "concat(faixa_cod, ' - ', faixa)";

function valoresSql(rot) {
  return Object.entries(rot).map(([k, v]) => `('${k}', '${v.replace(/'/g, "''")}')`).join(", ");
}

// % de "sim" entre sim/não, como sql_pct do Metabase
function sqlPct(rot, { por = "ano", anos = null } = {}) {
  const dim = por === "ano" ? `ano::VARCHAR AS "Ano"` : `${PORTE_SQL} AS "Porte"`;
  const grupo = por === "ano" ? "ano" : "faixa_cod, faixa";
  return `SELECT ${dim}, l.rotulo AS "Indicador",
      round(100.0 * sum(n) FILTER (WHERE status = 'sim') / sum(n), 1)::DOUBLE AS "% sim"
    FROM cubo JOIN (VALUES ${valoresSql(rot)}) l(indicador, rotulo) USING (indicador)
    LEFT JOIN faixa USING (faixa_cod)
    WHERE status IN ('sim', 'nao') ${anos ? `AND ano IN (${anos.join(",")})` : ""}
      ${por === "faixa" ? "AND faixa_cod IS NOT NULL" : ""} ${F()}
    GROUP BY ${grupo}, l.rotulo ORDER BY ${grupo}, l.rotulo`;
}

// ------------------------------------------------------------------ dicionários dos painéis
const CULT = { cult_secretaria_exclusiva: "Secretaria exclusiva", cult_conselho: "Conselho",
  cult_fundo: "Fundo", cult_plano: "Plano", cult_conferencia: "Conferência" };
const MODAIS = { transp_onibus_intramunicipal: "Ônibus intramunicipal",
  transp_onibus_intermunicipal: "Ônibus intermunicipal", transp_van: "Van", transp_mototaxi: "Mototáxi",
  transp_taxi: "Táxi", transp_barco: "Barco", transp_trem: "Trem", transp_metro: "Metrô",
  transp_aviao: "Avião", transp_aplicativo: "Aplicativo" };
const CICLO = { transp_ciclovia: "Ciclovia", transp_bicicletario: "Bicicletário",
  transp_ciclofaixa: "Ciclofaixa", transp_ciclorrota: "Ciclorrota",
  transp_infra_ciclo_qualquer: "Alguma infraestrutura cicloviária" };
const GESTAO_T = { transp_conselho: "Conselho de transporte", transp_fundo: "Fundo de transporte",
  transp_plano_municipal: "Plano municipal de transporte", transp_orgao_gestor_exclusivo: "Secretaria exclusiva" };
const GESTOR = { gestor_prefeito_mulher: "Prefeita mulher", gestor_prefeito_superior: "Superior completo",
  gestor_prefeito_pos_graduacao: "Pós-graduação",
  gestor_prefeito_mandato_anterior: "Já estava no cargo (proxy reeleição)",
  gestor_prefeito_preto_pardo: "Preto(a) ou pardo(a)" };
const CHAVE = { art_consorcio_intermunicipal_qualquer: "Consórcio intermunicipal",
  leg_plano_diretor: "Plano Diretor", leg_zoneamento_uso_ocupacao: "Lei de zoneamento",
  leg_codigo_obras: "Código de obras", inf_pagina_internet: "Página na internet",
  com_ouvidoria_site: "Ouvidoria na página", rec_planta_valores: "Planta Genérica de Valores",
  rec_cadastro_imobiliario_informatizado: "Cadastro imobiliário informatizado" };
const GOV = { gov_portal_transparencia: "Portal da transparência", gov_lai_legislacao: "Regulamentou a LAI",
  gov_controle_interno_estrutura: "Estrutura de controle interno",
  gov_conselho_transparencia: "Conselho de transparência",
  gov_denuncia_anonima_online: "Denúncia anônima online",
  gov_publica_remuneracao_servidores: "Publica remuneração de servidores" };
const CONS = { art_consorcio_intermunicipal_saude: "Saúde", art_consorcio_intermunicipal_residuos: "Resíduos",
  art_consorcio_intermunicipal_meio_ambiente: "Meio ambiente",
  art_consorcio_intermunicipal_saneamento: "Saneamento", art_consorcio_intermunicipal_educacao: "Educação",
  art_consorcio_intermunicipal_desenvolvimento_urbano: "Desenvolvimento urbano",
  art_consorcio_intermunicipal_transporte: "Transporte" };
const VINCULOS = { rh_direta_estatutarios: "Estatutários", rh_direta_clt: "CLT",
  rh_direta_comissionados: "Somente comissionados", rh_direta_estagiarios: "Estagiários",
  rh_direta_sem_vinculo: "Sem vínculo permanente" };
const ROT = Object.values;
const PORTE_SERIES = () => faixas.map((f) => `${f.faixa_cod} - ${f.faixa}`);
const STATUS_SERIES = Object.values(STATUS);

// ------------------------------------------------------------------ painéis
// tipo: line | bar | barh | stack | multiplos | tabela | pivot | kpi
// longo: x, serie, y  |  largo: x, ys[]
const PAINEIS = [
  {
    id: "visao", nome: "1. Visão geral", titulo: "Visão geral do banco MUNIC", filtros: ["uf"],
    nota: `Dados da Pesquisa de Informações Básicas Municipais (IBGE), 2004–2025, harmonizados por município e
      ano. Use os painéis 2 a 6 para as análises por eixo.`,
    cartoes: [
      { tipo: "kpi", larg: 4, titulo: "Municípios", valor: () => meta.municipios },
      { tipo: "kpi", larg: 4, titulo: "Indicadores harmonizados", valor: () => meta.indicadores },
      { tipo: "kpi", larg: 4, titulo: "Edições da MUNIC carregadas", valor: () => meta.edicoes },
      { tipo: "barh", larg: 5, titulo: "Indicadores por eixo", x: "Eixo", ys: ["Indicadores"], rotulos: true,
        sql: () => `SELECT eixo AS "Eixo", count(*)::INT AS "Indicadores" FROM indicador GROUP BY 1 ORDER BY 2 DESC` },
      { tipo: "bar", larg: 7, titulo: "Municípios por porte (2025)", x: "Porte", ys: ["Municípios"], rotulos: true,
        sql: () => `SELECT ${PORTE_SQL} AS "Porte", sum(n)::INT AS "Municípios"
          FROM mun2025 JOIN faixa USING (faixa_cod) WHERE true ${FUF()} GROUP BY faixa_cod, faixa ORDER BY faixa_cod` },
      { tipo: "pivot", titulo: "Cobertura: indicadores investigados por eixo e edição", linha: "Eixo", coluna: "Ano", valor: "Indicadores",
        sql: () => `SELECT i.eixo AS "Eixo", f.ano::VARCHAR AS "Ano", count(*)::INT AS "Indicadores"
          FROM indicador_fonte f JOIN indicador i USING (indicador) GROUP BY 1, 2 ORDER BY 1, 2` },
    ],
  },
  {
    id: "cultura", nome: "2. Cultura", titulo: "Cultura: institucionalização da política cultural",
    nota: `${NOTA}<br>1999 e 2001 não têm base por município no IBGE (sem microdado). Fundo, plano e conferência
      não foram investigados em todas as edições.`,
    cartoes: [
      { tipo: "line", titulo: "Cultura: evolução (% de municípios)", x: "Ano", serie: "Indicador", y: "% sim",
        series: ROT(CULT), sql: () => sqlPct(CULT) },
      { tipo: "bar", larg: 7, titulo: "Cultura 2021: % por porte do município", x: "Porte", serie: "Indicador",
        y: "% sim", series: ROT(CULT), sql: () => sqlPct(CULT, { por: "faixa", anos: [2021] }) },
      { tipo: "bar", larg: 5, titulo: "Cultura 2021: índice de institucionalização (0 a 5)", rotulos: true,
        desc: "Soma de secretaria exclusiva, conselho, fundo, plano e conferência (status sim) em 2021.",
        x: "Itens presentes (de 5)", ys: ["Municípios"],
        sql: () => `SELECT pontos::VARCHAR AS "Itens presentes (de 5)", count(*)::INT AS "Municípios"
          FROM cult2021 WHERE true ${F()} GROUP BY pontos ORDER BY pontos` },
      { tipo: "stack", titulo: "Cultura: situação dos dados por ano", x: "Ano", serie: "Status", y: "Registros",
        series: STATUS_SERIES, mapaSerie: STATUS,
        desc: "Mostra onde há sim/não e onde a variável não foi investigada ou não há microdado (1999/2001).",
        sql: () => `SELECT ano::VARCHAR AS "Ano", status AS "Status", sum(n)::INT AS "Registros"
          FROM cubo WHERE starts_with(indicador, 'cult_') ${F()} GROUP BY ano, status ORDER BY ano` },
    ],
  },
  {
    id: "transporte", nome: "3. Transporte", titulo: "Transporte e mobilidade", nota: NOTA,
    cartoes: [
      { tipo: "bar", titulo: "Modalidades de transporte: 2017 x 2024 (% de municípios)", x: "Indicador",
        serie: "Ano", y: "% sim", series: ["2017", "2024"], xs: ROT(MODAIS),
        desc: "Referência: Tabela 47 (MUNIC 2017) e Tabela 109 (MUNIC 2024).",
        sql: () => sqlPct(MODAIS, { anos: [2017, 2024] }) },
      { tipo: "bar", larg: 6, titulo: "Infraestrutura cicloviária (% de municípios)", x: "Ano", serie: "Indicador",
        y: "% sim", series: ROT(CICLO),
        desc: "Referência: Tabela 53 (2017) e Tabela 115 (2024). Ciclofaixa/ciclorrota só em 2024.",
        sql: () => sqlPct(CICLO) },
      { tipo: "bar", larg: 6, titulo: "Ciclovia e ônibus intramunicipal em 2024, por porte", x: "Porte",
        serie: "Indicador", y: "% sim", series: ["Ciclovia", "Ônibus intramunicipal"],
        sql: () => sqlPct({ transp_ciclovia: "Ciclovia", transp_onibus_intramunicipal: "Ônibus intramunicipal" },
          { por: "faixa", anos: [2024] }) },
      { tipo: "multiplos", larg: 7, titulo: "Modalidades de transporte: série histórica (% de municípios)",
        x: "Ano", serie: "Indicador", y: "% sim", series: ROT(MODAIS), sql: () => sqlPct(MODAIS) },
      { tipo: "line", larg: 5, titulo: "Gestão do transporte (% de municípios)", x: "Ano", serie: "Indicador",
        y: "% sim", series: ROT(GESTAO_T), sql: () => sqlPct(GESTAO_T) },
    ],
  },
  {
    id: "rh", nome: "4. Recursos humanos e gestor", titulo: "Recursos humanos e perfil do gestor",
    nota: `${NOTA}<br>Contagens de pessoal vêm como valor numérico; as taxas usam a população estimada da
      própria edição.`,
    cartoes: [
      { tipo: "line", larg: 7, titulo: "Servidores da administração direta por mil habitantes", x: "Ano",
        ys: ["Servidores por mil hab. (agregado)", "Mediana municipal"],
        desc: "2009 não tem população na base (só classe de porte) e fica fora.",
        sql: () => `SELECT ano::VARCHAR AS "Ano",
            round(1000.0 * sum(valor) / sum(populacao), 1)::DOUBLE AS "Servidores por mil hab. (agregado)",
            round(quantile_cont(1000.0 * valor / populacao, 0.5), 1)::DOUBLE AS "Mediana municipal"
          FROM valores WHERE indicador = 'rh_direta_total' AND populacao > 0 ${F()}
          GROUP BY ano ORDER BY ano` },
      { tipo: "bar", larg: 5, titulo: "Servidores por mil habitantes em 2025, por porte", x: "Porte",
        ys: ["Mediana de servidores por mil hab."], rotulos: true,
        sql: () => `SELECT ${PORTE_SQL} AS "Porte",
            round(quantile_cont(1000.0 * valor / populacao, 0.5), 1)::DOUBLE AS "Mediana de servidores por mil hab."
          FROM valores JOIN faixa USING (faixa_cod)
          WHERE indicador = 'rh_direta_total' AND ano = 2025 AND populacao > 0 ${F()}
          GROUP BY faixa_cod, faixa ORDER BY faixa_cod` },
      { tipo: "stack", titulo: "Composição do pessoal da administração direta (%)", x: "Ano", serie: "Vínculo",
        y: "% do pessoal", series: ROT(VINCULOS),
        sql: () => `WITH v AS (
            SELECT ano, indicador, sum(valor) AS n FROM valores
            WHERE indicador IN (${Object.keys(VINCULOS).map((k) => `'${k}'`).join(",")}) ${F()}
            GROUP BY 1, 2)
          SELECT ano::VARCHAR AS "Ano", l.rotulo AS "Vínculo",
            round(100.0 * n / sum(n) OVER (PARTITION BY ano), 1)::DOUBLE AS "% do pessoal"
          FROM v JOIN (VALUES ${valoresSql(VINCULOS)}) l(indicador, rotulo) USING (indicador) ORDER BY 1, 2` },
      { tipo: "line", larg: 8, titulo: "Perfil do(a) prefeito(a) (% dos municípios)", x: "Ano", serie: "Indicador",
        y: "% sim", series: ROT(GESTOR), sql: () => sqlPct(GESTOR) },
      { tipo: "bar", larg: 4, titulo: "Idade mediana do(a) prefeito(a)", x: "Ano", ys: ["Idade mediana"],
        rotulos: true,
        sql: () => `SELECT ano::VARCHAR AS "Ano", quantile_cont(valor, 0.5)::DOUBLE AS "Idade mediana"
          FROM valores WHERE indicador = 'gestor_prefeito_idade' ${F()} GROUP BY ano ORDER BY ano` },
    ],
  },
  {
    id: "capacidades", nome: "5. Capacidades institucionais", titulo: "Capacidades institucionais",
    nota: `Legislação e planejamento, consórcios, informática/comunicação, recursos para a gestão e governança.<br>${NOTA}`,
    cartoes: [
      { tipo: "line", titulo: "Capacidades institucionais: séries históricas", x: "Ano", serie: "Indicador",
        y: "% sim", series: ROT(CHAVE), sql: () => sqlPct(CHAVE) },
      { tipo: "bar", titulo: "Capacidades institucionais por porte (edição mais recente de cada)", x: "Porte",
        serie: "Indicador", y: "% sim", series: ROT(CHAVE),
        sql: () => `WITH ult AS (SELECT indicador, max(ano) AS ano FROM indicador_fonte GROUP BY 1)
          SELECT ${PORTE_SQL} AS "Porte", l.rotulo AS "Indicador",
            round(100.0 * sum(n) FILTER (WHERE status = 'sim') / sum(n), 1)::DOUBLE AS "% sim"
          FROM cubo JOIN ult USING (indicador, ano)
          JOIN (VALUES ${valoresSql(CHAVE)}) l(indicador, rotulo) USING (indicador)
          JOIN faixa USING (faixa_cod)
          WHERE status IN ('sim', 'nao') ${F()}
          GROUP BY faixa_cod, faixa, l.rotulo ORDER BY faixa_cod, l.rotulo` },
      { tipo: "line", larg: 6, titulo: "Consórcios intermunicipais por área (% de municípios)", x: "Ano",
        serie: "Indicador", y: "% sim", series: ROT(CONS), sql: () => sqlPct(CONS) },
      { tipo: "bar", larg: 6, titulo: "Governança: 2019 x 2024 (% de municípios)", x: "Indicador", serie: "Ano",
        y: "% sim", series: ["2019", "2024"], xs: ROT(GOV), sql: () => sqlPct(GOV) },
    ],
  },
  {
    id: "explorador", nome: "6. Explorador", titulo: "Explorador de indicadores", filtros: ["ind", "porte", "uf"],
    nota: `Escolha qualquer indicador harmonizado no filtro <strong>Indicador</strong>. Indicadores sim/não aparecem
      no gráfico de %; numéricos, na tabela de soma e mediana.`,
    cartoes: [
      { tipo: "line", larg: 8, titulo: "% sim por ano e porte", x: "Ano", serie: "Porte", y: "% sim",
        series: PORTE_SERIES, vazio: "Este indicador não é do tipo sim/não: veja a tabela de valores ao lado.",
        sql: () => `SELECT ano::VARCHAR AS "Ano", ${PORTE_SQL} AS "Porte",
            round(100.0 * sum(n) FILTER (WHERE status = 'sim') / sum(n), 1)::DOUBLE AS "% sim"
          FROM cubo JOIN faixa USING (faixa_cod)
          WHERE status IN ('sim', 'nao') AND indicador = '${IND()}' ${F()}
          GROUP BY ano, faixa_cod, faixa ORDER BY ano, faixa_cod` },
      { tipo: "tabela", larg: 4, titulo: "Valor numérico (soma e mediana)",
        desc: "Só para indicadores numéricos (contagens de pessoal, idade, ano de lei).",
        vazio: "Este indicador não tem valores numéricos.",
        sql: () => `SELECT ano::VARCHAR AS "Ano", sum(valor)::DOUBLE AS "Soma",
            quantile_cont(valor, 0.5)::DOUBLE AS "Mediana"
          FROM valores WHERE indicador = '${IND()}' ${F()} GROUP BY ano ORDER BY ano` },
      { tipo: "stack", titulo: "Situação das respostas por ano", x: "Ano", serie: "Status", y: "Municípios",
        series: STATUS_SERIES, mapaSerie: STATUS,
        sql: () => `SELECT ano::VARCHAR AS "Ano", status AS "Status", sum(n)::INT AS "Municípios"
          FROM cubo WHERE status <> 'municipio_inexistente' AND indicador = '${IND()}' ${F()}
          GROUP BY ano, status ORDER BY ano` },
      { tipo: "tabela", titulo: "De onde vem o dado (de-para)",
        sql: () => `SELECT ano::VARCHAR AS "Ano", fonte AS "Fonte", aba AS "Aba", variavel AS "Variável",
            regra AS "Regra", comparabilidade AS "Comparabilidade", observacao AS "Observação"
          FROM indicador_fonte WHERE indicador = '${IND()}' ORDER BY ano` },
    ],
  },
];

// ------------------------------------------------------------------ DuckDB
async function iniciarBanco() {
  const bundle = await duckdb.selectBundle(duckdb.getJsDelivrBundles());
  const workerUrl = URL.createObjectURL(
    new Blob([`importScripts("${bundle.mainWorker}");`], { type: "text/javascript" }));
  const db = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING), new Worker(workerUrl));
  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
  URL.revokeObjectURL(workerUrl);
  conn = await db.connect();
  await Promise.all(TABELAS.map(async (t) => {
    const resp = await fetch(`dados/${t}.parquet`);
    if (!resp.ok) throw new Error(`dados/${t}.parquet: ${resp.status}`);
    await db.registerFileBuffer(`${t}.parquet`, new Uint8Array(await resp.arrayBuffer()));
  }));
  for (const t of TABELAS) await conn.query(`CREATE TABLE ${t} AS SELECT * FROM '${t}.parquet'`);
}

async function consulta(sql) {
  const tab = await conn.query(sql);
  const colunas = tab.schema.fields.map((f) => f.name);
  const linhas = tab.toArray().map((r) => {
    const o = r.toJSON();
    for (const k in o) if (typeof o[k] === "bigint") o[k] = Number(o[k]);
    return o;
  });
  return { colunas, linhas };
}

// ------------------------------------------------------------------ cores e tema
function tema() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n) => cs.getPropertyValue(n).trim();
  return {
    superficie: v("--superficie"), tinta: v("--tinta"), tinta2: v("--tinta-2"), grade: v("--grade"),
    eixo: v("--eixo"), borda: v("--borda"),
    serie: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => v(`--s${i}`)),
  };
}

// Converte linhas em { xs, series: [{nome, cor, dados}] }. A cor segue a entidade (posição na lista fixa).
function montar(c, linhas, t) {
  const listaSeries = typeof c.series === "function" ? c.series() : c.series;
  if (c.ys) {
    const xs = linhas.map((r) => String(r[c.x]));
    return { xs, series: c.ys.map((y, i) => ({ nome: y, cor: t.serie[i], dados: linhas.map((r) => r[y]) })) };
  }
  const nomeSerie = (r) => (c.mapaSerie ? c.mapaSerie[r[c.serie]] ?? r[c.serie] : String(r[c.serie]));
  const xs = c.xs ? c.xs.filter((x) => linhas.some((r) => String(r[c.x]) === x)) : [];
  if (!c.xs) for (const r of linhas) { const x = String(r[c.x]); if (!xs.includes(x)) xs.push(x); }
  const presentes = new Set(linhas.map(nomeSerie));
  const ordem = (listaSeries || [...presentes]).filter((s) => presentes.has(s));
  const series = ordem.map((nome) => {
    const idx = listaSeries ? listaSeries.indexOf(nome) : ordem.indexOf(nome);
    const mapa = new Map(linhas.filter((r) => nomeSerie(r) === nome).map((r) => [String(r[c.x]), r[c.y]]));
    return { nome, cor: t.serie[idx % 8], dados: xs.map((x) => mapa.get(x) ?? null) };
  });
  return { xs, series };
}

function dica(t, unidade) {
  return {
    trigger: "axis", confine: true,
    backgroundColor: t.superficie, borderColor: t.borda, padding: [8, 10],
    textStyle: { color: t.tinta, fontSize: 13 },
    formatter: (itens) => {
      const lista = Array.isArray(itens) ? itens : [itens];
      const linhas = lista.filter((p) => p.value != null).map((p) =>
        `<div class="linha"><span class="chave" style="background:${p.color}"></span>` +
        `<strong>${fmt.format(p.value)}${unidade}</strong> <span style="color:${t.tinta2}">${esc(p.seriesName)}</span></div>`);
      return `<div class="dica"><div class="titulo">${esc(lista[0]?.axisValueLabel ?? lista[0]?.name)}</div>${linhas.join("")}</div>`;
    },
  };
}

function opcao(c, dados, t, largura = 600) {
  const unidade = (c.y || c.ys?.[0] || "").includes("%") ? "%" : "";
  const horizontal = c.tipo === "barh";
  const linha = c.tipo === "line";
  const variasSeries = dados.series.length > 1;
  const eixoCat = {
    type: "category", data: dados.xs,
    axisLine: { lineStyle: { color: t.eixo } }, axisTick: { show: false },
    axisLabel: { color: t.tinta2, fontSize: 12, hideOverlap: true,
      ...(!horizontal && c.x !== "Ano"
        ? { interval: 0, width: Math.max(40, (largura - 70) / Math.max(1, dados.xs.length) - 6), overflow: "break" } : {}) },
  };
  const eixoVal = {
    type: "value", splitLine: { lineStyle: { color: t.grade } },
    axisLabel: { color: t.tinta2, fontSize: 12, formatter: (v) => fmt.format(v) },
    ...(unidade === "%" ? { min: 0, max: (e) => Math.min(100, Math.ceil(e.max / 10) * 10 || 10) } : {}),
  };
  const series = dados.series.map((s, i) => {
    const base = { name: s.nome, data: s.dados, color: s.cor };
    if (linha) {
      return { ...base, type: "line", connectNulls: true, symbol: "circle", symbolSize: 8,
        lineStyle: { width: 2, cap: "round", join: "round" },
        itemStyle: { color: s.cor, borderColor: t.superficie, borderWidth: 2 } };
    }
    const pilha = c.tipo === "stack";
    const ultima = i === dados.series.length - 1;
    const raio = horizontal ? [0, 4, 4, 0] : pilha && !ultima ? 0 : [4, 4, 0, 0];
    return { ...base, type: "bar", barMaxWidth: 24, barGap: "15%", stack: pilha ? "total" : undefined,
      itemStyle: { color: s.cor, borderRadius: raio, ...(pilha ? { borderColor: t.superficie, borderWidth: 1 } : {}) },
      emphasis: { focus: "none", itemStyle: { opacity: 0.85 } },
      label: { show: !!c.rotulos && !variasSeries, position: horizontal ? "right" : "top",
        color: t.tinta2, fontSize: 12, formatter: (p) => fmt.format(p.value) + unidade } };
  });
  return {
    animation: false,
    textStyle: { fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
    grid: { left: 4, right: horizontal ? 40 : 16, top: 16, bottom: 4, containLabel: true },
    tooltip: { ...dica(t, unidade), axisPointer: { type: linha ? "line" : "shadow",
      lineStyle: { color: t.eixo }, shadowStyle: { color: t.grade, opacity: 0.4 } } },
    xAxis: horizontal ? eixoVal : eixoCat,
    yAxis: horizontal ? { ...eixoCat, inverse: true } : eixoVal,
    series,
  };
}

// ------------------------------------------------------------------ renderização
const graficos = new Set();
function novoGrafico(el, op) {
  const g = echarts.init(el, null, { renderer: "svg" });
  g.setOption(op);
  graficos.add(g);
  return g;
}
function podar() { for (const g of graficos) if (!g.getDom().isConnected) { g.dispose(); graficos.delete(g); } }

function tabelaHtml(colunas, linhas) {
  const numerica = (col) => linhas.some((r) => typeof r[col] === "number");
  const nums = Object.fromEntries(colunas.map((c) => [c, numerica(c)]));
  const th = colunas.map((c) => `<th class="${nums[c] ? "num" : ""}">${esc(c)}</th>`).join("");
  const trs = linhas.map((r) => `<tr>${colunas.map((c) => {
    const v = r[c];
    return `<td class="${nums[c] ? "num" : ""}">${v == null ? "" : esc(typeof v === "number" ? fmt.format(v) : v)}</td>`;
  }).join("")}</tr>`).join("");
  return `<div class="tabela-envolve"><table><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table></div>`;
}

function pivotHtml(c, linhas) {
  const cols = [...new Set(linhas.map((r) => r[c.coluna]))].sort();
  const rows = [...new Set(linhas.map((r) => r[c.linha]))];
  const mapa = new Map(linhas.map((r) => [`${r[c.linha]}|${r[c.coluna]}`, r[c.valor]]));
  const pivot = rows.map((l) => Object.fromEntries([[c.linha, l], ...cols.map((k) => [k, mapa.get(`${l}|${k}`) ?? null])]));
  return tabelaHtml([c.linha, ...cols], pivot);
}

async function desenharCartao(c, el, t) {
  const corpo = el.querySelector(".corpo");
  if (c.tipo === "kpi") { corpo.innerHTML = `<div class="valor">${fmt.format(c.valor())}</div>`; return; }
  const { colunas, linhas } = await consulta(c.sql());
  corpo.innerHTML = "";
  if (!linhas.length) { corpo.innerHTML = `<p class="vazio">${esc(c.vazio || "Sem dados para este filtro.")}</p>`; return; }
  if (c.tipo === "tabela") { corpo.innerHTML = tabelaHtml(colunas, linhas); return; }
  if (c.tipo === "pivot") { corpo.innerHTML = pivotHtml(c, linhas); return; }

  const dados = montar(c, linhas, t);
  const btn = el.querySelector(".alternar");
  const tabelaVista = c.ys ? linhas : linhas.map((r) => (c.mapaSerie ? { ...r, [c.serie]: c.mapaSerie[r[c.serie]] ?? r[c.serie] } : r));
  let modoTabela = false;
  const desenhar = () => {
    corpo.innerHTML = "";
    podar();
    if (modoTabela) { corpo.innerHTML = tabelaHtml(colunas, tabelaVista); return; }
    if (c.tipo === "multiplos") {
      const grade = document.createElement("div");
      grade.className = "multiplos";
      corpo.appendChild(grade);
      for (const s of dados.series) {
        const caixa = document.createElement("div");
        caixa.innerHTML = `<h4>${esc(s.nome)}</h4><div class="mini"></div>`;
        grade.appendChild(caixa);
        const op = opcao({ ...c, tipo: "line" }, { xs: dados.xs, series: [{ ...s, cor: t.serie[0] }] }, t);
        op.yAxis = { ...op.yAxis, min: 0, max: 100, interval: 50 };
        op.grid = { left: 2, right: 8, top: 8, bottom: 2, containLabel: true };
        op.xAxis.axisLabel = { ...op.xAxis.axisLabel, fontSize: 11 };
        novoGrafico(caixa.querySelector(".mini"), op);
      }
      return;
    }
    if (dados.series.length > 1) {
      const leg = document.createElement("div");
      leg.className = "legenda";
      for (const s of dados.series) {
        const item = document.createElement("span");
        const chave = document.createElement("span");
        chave.className = c.tipo === "line" ? "chave linha" : "chave";
        chave.style.background = s.cor;
        item.append(chave, document.createTextNode(s.nome));
        leg.appendChild(item);
      }
      corpo.appendChild(leg);
    }
    const div = document.createElement("div");
    div.className = "grafico";
    corpo.appendChild(div);
    novoGrafico(div, opcao(c, dados, t, div.clientWidth || corpo.clientWidth));
  };
  btn.hidden = false;
  btn.onclick = () => { modoTabela = !modoTabela; btn.textContent = modoTabela ? "Ver gráfico" : "Ver tabela"; desenhar(); };
  desenhar();
}

let geracao = 0;
async function renderizar() {
  const p = PAINEIS.find((x) => x.id === estado.pagina) || PAINEIS[0];
  const filtros = p.filtros || ["porte", "uf"];
  document.getElementById("f-ind").hidden = !filtros.includes("ind");
  document.getElementById("f-porte").hidden = !filtros.includes("porte");
  for (const a of document.querySelectorAll("#abas a")) {
    if (a.dataset.id === p.id) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }

  const main = document.getElementById("conteudo");
  const minha = ++geracao;
  const mesmaPagina = main.dataset.pagina === p.id;
  const t = tema();

  let grade = main.querySelector(".grade");
  if (mesmaPagina && grade) {
    grade.classList.add("atualizando"); // mantém o quadro anterior enquanto recalcula
  }
  const novo = document.createElement("div");
  const descInd = p.id === "explorador" ? indicadores.find((i) => i.indicador === estado.ind) : null;
  novo.innerHTML = `<div class="painel-titulo"><h2>${esc(p.titulo)}</h2></div>
    <p class="nota">${p.nota}${descInd ? `<br><strong>${esc(descInd.indicador)}</strong> (${esc(descInd.eixo)}): ${esc(descInd.descricao)}` : ""}</p>
    <div class="grade"></div>`;
  const novaGrade = novo.querySelector(".grade");
  const els = p.cartoes.map((c) => {
    const el = document.createElement("article");
    el.className = `cartao c-${c.larg || 12}${c.tipo === "kpi" ? " kpi" : ""}`;
    el.innerHTML = c.tipo === "kpi"
      ? `<div class="rotulo">${esc(c.titulo)}</div><div class="corpo"></div>`
      : `<div class="cartao-topo"><div><h3>${esc(c.titulo)}</h3>${c.desc ? `<p class="desc">${esc(c.desc)}</p>` : ""}</div>
         <button type="button" class="botao-texto alternar" hidden>Ver tabela</button></div><div class="corpo"></div>`;
    novaGrade.appendChild(el);
    return el;
  });

  // desenha fora da tela e troca de uma vez (sem piscar)
  const pendentes = p.cartoes.map((c, i) => desenharCartao(c, els[i], t).catch((e) => {
    els[i].querySelector(".corpo").innerHTML = `<p class="vazio">Erro ao calcular: ${esc(e.message)}</p>`;
    console.error(c.titulo, e);
  }));
  novo.style.position = "absolute"; novo.style.visibility = "hidden"; novo.style.width = `${main.clientWidth - 48}px`;
  document.body.appendChild(novo);
  await Promise.all(pendentes);
  if (minha !== geracao) { novo.remove(); podar(); return; }
  main.innerHTML = "";
  main.dataset.pagina = p.id;
  novo.style.cssText = "";
  main.appendChild(novo);
  podar();
  for (const g of graficos) g.resize();
}

// ------------------------------------------------------------------ navegação (hash: #/pagina?uf=SP&porte=2&ind=x)
function lerHash() {
  const [rota, qs] = location.hash.replace(/^#\/?/, "").split("?");
  const q = new URLSearchParams(qs || "");
  estado.pagina = PAINEIS.some((p) => p.id === rota) ? rota : "visao";
  estado.uf = UFS.includes(q.get("uf")) ? q.get("uf") : "";
  estado.porte = Number(q.get("porte")) || 0;
  const ind = q.get("ind");
  if (ind && indicadores.some((i) => i.indicador === ind)) estado.ind = ind;
  document.getElementById("sel-uf").value = estado.uf;
  document.getElementById("sel-porte").value = String(estado.porte);
  document.getElementById("sel-ind").value = estado.ind;
}
function escreverHash() {
  const q = new URLSearchParams();
  if (estado.uf) q.set("uf", estado.uf);
  if (estado.porte) q.set("porte", estado.porte);
  if (estado.pagina === "explorador") q.set("ind", estado.ind);
  const novo = `#/${estado.pagina}${q.toString() ? `?${q}` : ""}`;
  if (location.hash !== novo) location.hash = novo; else renderizar();
}

function montarControles() {
  document.getElementById("abas").innerHTML = PAINEIS.map((p) =>
    `<a href="#/${p.id}" data-id="${p.id}">${esc(p.nome)}</a>`).join("");
  document.getElementById("sel-uf").innerHTML = `<option value="">Todas</option>` +
    UFS.map((u) => `<option>${u}</option>`).join("");
  document.getElementById("sel-porte").innerHTML = `<option value="0">Todos</option>` +
    PORTES.map(([v, r]) => `<option value="${v}">${r}</option>`).join("");
  const eixos = [...new Set(indicadores.map((i) => i.eixo))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  document.getElementById("sel-ind").innerHTML = eixos.map((e) => `<optgroup label="${esc(e)}">` +
    indicadores.filter((i) => i.eixo === e).map((i) =>
      `<option value="${esc(i.indicador)}">${esc(i.indicador)}: ${esc(i.descricao)}</option>`).join("") +
    "</optgroup>").join("");

  document.getElementById("sel-uf").onchange = (e) => { estado.uf = e.target.value; escreverHash(); };
  document.getElementById("sel-porte").onchange = (e) => { estado.porte = Number(e.target.value); escreverHash(); };
  document.getElementById("sel-ind").onchange = (e) => { estado.ind = e.target.value; escreverHash(); };
  document.getElementById("limpar").onclick = () => { estado.uf = ""; estado.porte = 0; escreverHash(); };
  window.addEventListener("hashchange", () => { lerHash(); renderizar(); });
  let espera;
  window.addEventListener("resize", () => { clearTimeout(espera); espera = setTimeout(() => graficos.forEach((g) => g.resize()), 150); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    document.getElementById("conteudo").dataset.pagina = ""; renderizar();
  });
}

// ------------------------------------------------------------------ início
(async () => {
  try {
    meta = await (await fetch("dados/meta.json")).json();
    document.getElementById("exportado").textContent = `Dados exportados em ${meta.exportado_em.split("-").reverse().join("/")}.`;
    await iniciarBanco();
    indicadores = (await consulta("SELECT * FROM indicador ORDER BY indicador")).linhas;
    faixas = (await consulta("SELECT * FROM faixa ORDER BY faixa_cod")).linhas;
    montarControles();
    lerHash();
    await renderizar();
  } catch (e) {
    console.error(e);
    document.getElementById("conteudo").innerHTML =
      `<p class="erro">Não foi possível carregar os dados. Recarregue a página. (${esc(e.message)})</p>`;
  }
})();
