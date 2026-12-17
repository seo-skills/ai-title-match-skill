#!/usr/bin/env node
// ai-title-match: score each page's <title> against the searches it already earns, and
// compare its click-through with the site's own CTR-by-position curve.
// No dependencies. Node 18 or newer (global fetch).

import { readFileSync, writeFileSync } from 'node:fs';

const VERSION = '0.1.0';
const USAGE = `ai-title-match ${VERSION}

Rows from SEOmator's API (needs SEOMATOR_API_KEY):
  node ai-title-match.mjs --project proj_... [options]
Rows from a file ({"rows":[{page,query,clicks,impressions,position}], "pages":[...]}):
  node ai-title-match.mjs --gsc rows.json [options]

Options:
  --country all|xx        country to read (default: all)
  --start YYYY-MM-DD      first day (default: 90 days before --end)
  --end YYYY-MM-DD        last day (default: 3 days ago, Search Console's last final day)
  --brand-regex REGEX     drop queries matching REGEX (use when Google gives no brand split)
  --min-impressions N     only score pages with at least N impressions (default 1000)
  --max-rows N            stop reading rows after N (default 25000)
  --titles file.json      {"<url>": "<title>"} instead of fetching each page
  --json out.json         also write every result as JSON
`;

const STOPWORDS = new Set(
  ('a an and are as at be by can do does for from how i in is it me my of on or the to ' +
    'vs what when where which who why with without you your').split(' '),
);
const CLUSTER_SHARE = 0.6; // queries that together make up 60% of the page's impressions
const CLUSTER_MAX = 10;
const MIN_BUCKET_IMPRESSIONS = 500; // below this a curve point is too noisy to judge by
const CTR_FLAG_RATIO = 0.5; // flag pages earning under half the clicks the curve predicts
const CTR_FLAG_MIN_EXPECTED = 10; // ...when the curve predicts at least this many clicks
const PAGE_ONE = 10.5; // a title change can win clicks only where the page already shows on page one
const AI_SHAPED_CTR = 0.001; // 0.1% or less on page one: answers above the result take the clicks
const HEAD_WORDS = 5; // the dominant query should show within the title's first five words

function parseArgs(argv) {
  const args = { country: 'all', minImpressions: 1000, maxRows: 25000 };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) fail(`${key} needs a value`);
      return argv[++i];
    };
    if (key === '--project') args.project = next();
    else if (key === '--gsc') args.gsc = next();
    else if (key === '--country') args.country = next();
    else if (key === '--start') args.start = next();
    else if (key === '--end') args.end = next();
    else if (key === '--brand-regex') args.brandRegex = new RegExp(next(), 'i');
    else if (key === '--min-impressions') args.minImpressions = Number(next());
    else if (key === '--max-rows') args.maxRows = Number(next());
    else if (key === '--titles') args.titles = next();
    else if (key === '--json') args.json = next();
    else if (key === '--version') { console.log(VERSION); process.exit(0); }
    else if (key === '--help' || key === '-h') { console.log(USAGE); process.exit(0); }
    else fail(`unknown option ${key}\n\n${USAGE}`);
  }
  if (!args.project === !args.gsc) fail(`pass --project or --gsc, not both or neither\n\n${USAGE}`);
  return args;
}

function fail(message, code = 2) {
  console.error(`ai-title-match: ${message}`);
  process.exit(code);
}

const num = (v) => (typeof v === 'number' ? v : Number(v) || 0);
const normRow = (r) => ({
  page: r.page ?? r.keys?.[0],
  query: r.query ?? r.keys?.[1],
  clicks: num(r.clicks),
  impressions: num(r.impressions),
  position: num(r.position),
});

async function apiQuery(args, body) {
  const key = process.env.SEOMATOR_API_KEY;
  if (!key) fail('set SEOMATOR_API_KEY (an organization API key; read-only is enough)');
  const base = (process.env.SEOMATOR_API_URL || 'https://api.seomator.com').replace(/\/$/, '');
  const url = `${base}/v1/projects/${encodeURIComponent(args.project)}/search-console/query`;
  const rows = [];
  let cursor;
  let meta;
  do {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'x-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({ ...body, limit: 1000, ...(cursor ? { cursor } : {}) }),
    });
    const text = await res.text();
    if (!res.ok) fail(`SEOmator API answered ${res.status}: ${text.slice(0, 300)}`);
    const json = JSON.parse(text);
    meta ??= json;
    rows.push(...json.rows);
    cursor = json.nextCursor;
  } while (cursor && rows.length < args.maxRows);
  return { rows: rows.slice(0, args.maxRows), meta, truncated: Boolean(cursor) };
}

function pacificDay(offsetDays) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function addDays(day, n) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function loadRows(args) {
  if (args.gsc) {
    const data = JSON.parse(readFileSync(args.gsc, 'utf8'));
    const rows = (Array.isArray(data) ? data : data.rows).map(normRow);
    const pages = Array.isArray(data.pages) ? data.pages.map(normRow) : null;
    return { rows, pages, source: args.gsc, period: data.period ?? null, branded: data.branded?.value ?? 'unknown', truncated: Boolean(data.nextCursor) };
  }
  const endDate = args.end ?? pacificDay(-3);
  const base = { country: args.country, startDate: args.start ?? addDays(endDate, -89), endDate };
  let branded = 'non_branded';
  let q = await apiQuery(args, { ...base, dimensions: ['page', 'query'], branded });
  if (q.meta.branded?.available === false) {
    branded = 'all';
    q = await apiQuery(args, { ...base, dimensions: ['page', 'query'], branded });
  }
  const p = await apiQuery(args, { ...base, dimensions: ['page'], branded });
  return {
    rows: q.rows.map(normRow),
    pages: p.rows.map(normRow),
    source: `SEOmator API, project ${args.project}`,
    period: q.meta.period,
    branded,
    truncated: q.truncated,
  };
}

// Positions 1-10 each get their own point; further down the page they are grouped.
function bucketOf(position) {
  const p = Math.max(1, Math.round(position));
  if (p <= 10) return String(p);
  if (p <= 15) return '11-15';
  if (p <= 20) return '16-20';
  if (p <= 30) return '21-30';
  return '31+';
}

function buildCurve(rows) {
  const curve = new Map();
  for (const r of rows) {
    const b = bucketOf(r.position);
    const point = curve.get(b) ?? { clicks: 0, impressions: 0 };
    point.clicks += r.clicks;
    point.impressions += r.impressions;
    curve.set(b, point);
  }
  for (const point of curve.values()) {
    point.ctr = point.impressions ? point.clicks / point.impressions : 0;
    point.reliable = point.impressions >= MIN_BUCKET_IMPRESSIONS;
  }
  return curve;
}

function tokens(text) {
  return (text ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t && !STOPWORDS.has(t))
    .map((t) => (t.length > 4 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t));
}

// Share of the query's words that appear in the title (0-1).
function coverage(query, titleTokens) {
  const words = [...new Set(tokens(query))];
  if (!words.length) return 1;
  return words.filter((w) => titleTokens.has(w)).length / words.length;
}

const queryVerdict = (c) => (c >= 0.8 ? 'match' : c >= 0.5 ? 'partial' : 'miss');
const pageVerdict = (c) => (c >= 0.75 ? 'match' : c >= 0.4 ? 'partial' : 'miss');

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const clean = (s) => decodeEntities(s).replace(/\s+/g, ' ').trim();

function metaContent(html, property) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)].map((a) => [a[1].toLowerCase(), a[3] ?? a[4]]));
    if ((attrs.property ?? attrs.name)?.toLowerCase() === property) return attrs.content ? clean(attrs.content) : null;
  }
  return null;
}

async function fetchTitle(url) {
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
      headers: { 'user-agent': `SEOmator-ai-title-match/${VERSION} (+https://seomator.com)` },
    });
    const html = (await res.text()).slice(0, 300000);
    const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    return {
      title: m ? clean(m[1]) : null,
      h1: h1 ? clean(h1[1].replace(/<[^>]+>/g, ' ')) : null,
      ogTitle: metaContent(html, 'og:title'),
      status: res.status,
      finalUrl: res.url !== url ? res.url : undefined,
    };
  } catch (error) {
    return { title: null, status: null, error: String(error.message ?? error) };
  }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

// Which work a page's position calls for: a title can win clicks only on page one.
function workFor(position) {
  if (position === null) return null;
  if (position < 3.5) return 'top 3: keep the title unless the results page shows a gap';
  if (position < PAGE_ONE) return 'page one: title, description, opening answer';
  if (position < 20.5) return 'page two: the body first, not the title';
  return 'past 20: merge, or change the kind of page';
}

function scorePage(page, rows, total, title, curve) {
  const rowImpressions = rows.reduce((s, r) => s + r.impressions, 0);
  const sorted = [...rows].sort((a, b) => b.impressions - a.impressions);
  const cluster = [];
  let acc = 0;
  for (const r of sorted) {
    if (cluster.length >= CLUSTER_MAX || acc >= CLUSTER_SHARE * rowImpressions) break;
    cluster.push(r);
    acc += r.impressions;
  }
  const titleTokens = new Set(tokens(title));
  const scored = cluster.map((r) => {
    const c = title ? coverage(r.query, titleTokens) : null;
    return { query: r.query, impressions: r.impressions, share: r.impressions / rowImpressions, coverage: c, verdict: c === null ? null : queryVerdict(c) };
  });
  const clusterImpressions = scored.reduce((s, q) => s + q.impressions, 0);
  const titleScore = title && clusterImpressions
    ? scored.reduce((s, q) => s + q.coverage * q.impressions, 0) / clusterImpressions
    : null;

  // Judge the page against the rest of the site: take its own rows out of the curve,
  // so a page that dominates a position on a small site doesn't set its own benchmark.
  const own = buildCurve(rows);
  let expected = 0;
  let actual = 0;
  let judged = 0;
  for (const r of rows) {
    const b = bucketOf(r.position);
    const site = curve.get(b);
    const mine = own.get(b);
    const restImpressions = site.impressions - mine.impressions;
    if (restImpressions < MIN_BUCKET_IMPRESSIONS) continue;
    expected += r.impressions * ((site.clicks - mine.clicks) / restImpressions);
    actual += r.clicks;
    judged += r.impressions;
  }
  const clicks = rows.reduce((s, r) => s + r.clicks, 0);
  const position = rowImpressions ? rows.reduce((s, r) => s + r.position * r.impressions, 0) / rowImpressions : null;
  const ratio = expected > 0 ? actual / expected : null;

  const ctr = rowImpressions ? clicks / rowImpressions : null;
  const aiShaped = position !== null && position >= 3.5 && position < PAGE_ONE && ctr !== null && ctr <= AI_SHAPED_CTR;
  const head = scored[0] ?? null;
  const firstWords = new Set(tokens((title ?? '').split(/\s+/).slice(0, HEAD_WORDS).join(' ')));
  const headEarly = title && head ? coverage(head.query, firstWords) >= 0.5 : null;

  const flags = [];
  if (!title) flags.push('no-title-read');
  else if (pageVerdict(titleScore) === 'miss') flags.push('title-misses-searches');
  if (aiShaped) flags.push('ai-answer-shaped');
  else if (ratio !== null && expected >= CTR_FLAG_MIN_EXPECTED && ratio < CTR_FLAG_RATIO && position < PAGE_ONE) {
    flags.push('ctr-below-site-curve');
  }
  return {
    page,
    title,
    impressions: total ?? rowImpressions,
    rowCoverage: total ? rowImpressions / total : null,
    clicks,
    position,
    titleScore,
    titleVerdict: title ? pageVerdict(titleScore) : null,
    cluster: scored,
    ctr,
    work: workFor(position),
    headQuery: head?.query ?? null,
    headInFirstWords: headEarly,
    ctrVsCurve: ratio,
    expectedClicks: expected,
    judgedImpressions: judged,
    missedClicks: Math.max(0, expected - actual),
    flags,
  };
}

const pct = (x, digits = 1) => (x === null || x === undefined ? 'n/a' : `${(x * 100).toFixed(digits)}%`);
const int = (x) => Math.round(x).toLocaleString('en-US');
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|');

// Flags that compare pages with each other: titles are unique across a site, and two pages
// whose searches centre on one query compete for it.
function crossFlags(results) {
  const byTitle = new Map();
  const byHead = new Map();
  for (const r of results) {
    if (r.title) byTitle.set(r.title.toLowerCase(), [...(byTitle.get(r.title.toLowerCase()) ?? []), r]);
    if (r.headQuery) byHead.set(r.headQuery, [...(byHead.get(r.headQuery) ?? []), r]);
  }
  for (const group of byTitle.values()) {
    if (group.length < 2) continue;
    for (const r of group) {
      r.flags.push('duplicate-title');
      r.sameTitleAs = group.filter((o) => o !== r).map((o) => o.page);
    }
  }
  for (const group of byHead.values()) {
    if (group.length < 2) continue;
    for (const r of group) {
      r.flags.push('competing-pages');
      r.competesWith = group.filter((o) => o !== r).map((o) => o.page);
    }
  }
}

function report(ctx, curve, results) {
  const leave = results.filter((r) => r.flags.includes('ai-answer-shaped'));
  const flagged = results
    .filter((r) => r.flags.length && !r.flags.includes('ai-answer-shaped'))
    .sort((a, b) => b.missedClicks - a.missedClicks || b.impressions - a.impressions);
  const lines = [];
  lines.push(`# AI title match report`, '');
  lines.push(`- Source: ${ctx.source}`);
  const start = ctx.period?.start ?? ctx.period?.startDate;
  const end = ctx.period?.end ?? ctx.period?.endDate;
  lines.push(`- Period: ${start && end ? `${start} to ${end} (Pacific time)` : 'as in the file'}`);
  lines.push(`- Country: ${ctx.gsc ? 'as in the file' : ctx.country}; searches: ${ctx.branded}${ctx.brandRegex ? `, minus queries matching /${ctx.brandRegex.source}/i` : ''}`);
  lines.push(`- Rows read: ${int(ctx.rowCount)}${ctx.truncated ? ' (stopped at --max-rows; the long tail is missing)' : ''}`);
  lines.push(`- Pages scored: ${results.length} (at least ${int(ctx.minImpressions)} impressions); flagged: ${flagged.length}; left alone as AI-answer shaped: ${leave.length}`, '');
  if (ctx.branded === 'all' && !ctx.brandRegex) {
    lines.push('> Brand searches are mixed in: Google gives this property no brand split. Brand queries click far more often at the same position, so the curve runs high. Re-run with `--brand-regex`.', '');
  }
  lines.push(`## This site's CTR by position`, '', '| Position | Impressions | CTR | Used |', '|---|---:|---:|---|');
  for (const b of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11-15', '16-20', '21-30', '31+']) {
    const p = curve.get(b);
    if (p) lines.push(`| ${b} | ${int(p.impressions)} | ${pct(p.ctr, 2)} | ${p.reliable ? 'yes' : `no (< ${MIN_BUCKET_IMPRESSIONS} impressions)`} |`);
  }
  lines.push('', 'Each page is judged against this curve with its own rows taken out.');
  lines.push('', '## Flagged pages', '');
  if (!flagged.length) lines.push('None.');
  for (const r of flagged) {
    lines.push(`### ${r.page}`, '');
    lines.push(`- Title: ${r.title ? `"${r.title}" (${[...r.title].length} characters)` : 'not read'}`);
    if (r.title && r.fetch) lines.push(`- H1: ${r.h1 ? `"${r.h1}"` : 'none found'}; og:title: ${r.ogTitle ? `"${r.ogTitle}"` : 'none found'}`);
    lines.push(`- Flags: ${r.flags.join(', ')}`);
    if (r.sameTitleAs) lines.push(`- Same title as: ${r.sameTitleAs.join(', ')}`);
    if (r.competesWith) lines.push(`- Same top search ("${r.headQuery}") as: ${r.competesWith.join(', ')}`);
    lines.push(`- Impressions ${int(r.impressions)}, clicks ${int(r.clicks)}, position ${r.position?.toFixed(1) ?? 'n/a'}: ${r.work ?? 'n/a'}`);
    if (r.title && r.headQuery) lines.push(`- Top search "${r.headQuery}" in the title's first ${HEAD_WORDS} words: ${r.headInFirstWords ? 'yes' : 'no'}`);
    lines.push(r.ctrVsCurve === null
      ? `- Clicks against the curve: not judged (the rest of the site has under ${MIN_BUCKET_IMPRESSIONS} impressions at these positions)`
      : `- Clicks against the curve: ${pct(r.ctrVsCurve, 0)} of the ${int(r.expectedClicks)} expected; about ${int(r.missedClicks)} missed (estimate)`);
    lines.push(`- Title covers its top searches: ${pct(r.titleScore, 0)} (${r.titleVerdict ?? 'n/a'})`);
    if (r.rowCoverage !== null && r.rowCoverage < 0.5) lines.push(`- Only ${pct(r.rowCoverage, 0)} of this page's impressions have a named query; Google hides the rest`);
    lines.push('', '| Query | Share of impressions | Words in title | Verdict |', '|---|---:|---:|---|');
    for (const q of r.cluster) lines.push(`| ${cell(q.query)} | ${pct(q.share, 0)} | ${pct(q.coverage, 0)} | ${q.verdict ?? 'n/a'} |`);
    lines.push('');
  }
  if (leave.length) {
    lines.push('## Left alone: AI-answer shaped', '');
    lines.push(`Page one with a CTR of ${pct(AI_SHAPED_CTR)} or less. Answers above the result take these clicks; a new title won't win them.`, '');
    for (const r of leave) lines.push(`- ${r.page}: position ${r.position?.toFixed(1)}, ${int(r.impressions)} impressions, ${int(r.clicks)} clicks`);
    lines.push('');
  }
  return lines.join('\n');
}

const args = parseArgs(process.argv.slice(2));
const data = await loadRows(args);
let rows = data.rows.filter((r) => r.page && r.query);
if (args.brandRegex) rows = rows.filter((r) => !args.brandRegex.test(r.query));
if (!rows.length) fail('no rows with both a page and a query', 1);

const curve = buildCurve(rows);
const byPage = new Map();
for (const r of rows) {
  if (!byPage.has(r.page)) byPage.set(r.page, []);
  byPage.get(r.page).push(r);
}
const totals = new Map((data.pages ?? []).map((p) => [p.page, p.impressions]));
const candidates = [...byPage.keys()].filter(
  (page) => (totals.get(page) ?? byPage.get(page).reduce((s, r) => s + r.impressions, 0)) >= args.minImpressions,
);

const given = args.titles ? JSON.parse(readFileSync(args.titles, 'utf8')) : null;
const titles = await mapLimit(candidates, 3, async (page) =>
  given ? { title: given[page] ?? null } : fetchTitle(page),
);
const results = candidates.map((page, i) => ({
  ...scorePage(page, byPage.get(page), totals.get(page), titles[i].title, curve),
  h1: titles[i].h1 ?? null,
  ogTitle: titles[i].ogTitle ?? null,
  fetch: given ? undefined : titles[i],
}));
crossFlags(results);

const ctx = { ...data, ...args, rowCount: rows.length };
console.log(report(ctx, curve, results));
if (args.json) {
  writeFileSync(
    args.json,
    JSON.stringify({ version: VERSION, source: data.source, period: data.period ?? null, country: args.country, branded: data.branded, curve: Object.fromEntries(curve), results }, null, 2),
  );
}
