// Keyless checks anyone can run: manifest wiring, the test suite, the evidence run, and the two
// public links a judge uses. No Atlassian account, no API keys, no install beyond `npm ci`.
//
//   node scripts/evidence/verify.mjs              all checks (needs network for the live links)
//   node scripts/evidence/verify.mjs --offline    skip the network checks (CI build job)
//
// Prints one line per check and ends with "N passed, M failed". Exits non-zero on any failure.
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const offline = process.argv.includes('--offline');
const results = [];
const check = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };

// 1. Manifest wiring -------------------------------------------------------------------------
const YAML = require(join(ROOT, 'node_modules/yaml'));
const manifest = YAML.parse(readFileSync(join(ROOT, 'manifest.yml'), 'utf8'));
const mods = manifest.modules || {};
const appId = (manifest.app?.id || '').split('/').pop();
check('app is registered (real app id in manifest)', /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(appId), appId);
const required = ['jira', 'confluence'].filter((p) => manifest.app?.compatibility?.[p]?.required === true);
check('exactly one required product (Forge rule)', required.length === 1, `required: ${required.join(', ') || 'none'}`);

const fnByKey = Object.fromEntries((mods.function || []).map((f) => [f.key, f.handler]));
let handlersOk = 0;
for (const [key, handler] of Object.entries(fnByKey)) {
  const [file, name] = handler.split('.');
  try {
    const mod = require(join(ROOT, 'src', `${file}.js`));
    if (typeof mod[name] === 'function') handlersOk += 1;
    else console.log(`     handler missing: ${key} -> ${handler}`);
  } catch (e) { console.log(`     cannot load ${key} -> ${handler}: ${e.message}`); }
}
check('every function handler resolves to an exported function', handlersOk === Object.keys(fnByKey).length, `${handlersOk} of ${Object.keys(fnByKey).length}`);

const actionKeys = new Set((mods.action || []).map((a) => a.key));
const agent = (mods['rovo:agent'] || [])[0] || {};
const skill = (mods['rovo:skill'] || [])[0] || {};
const mcp = (mods['rovo:mcp'] || [])[0] || {};
const wired = [...(agent.actions || []), ...(skill.dependencies?.tools || []), ...(mcp.tools || [])];
const unknown = wired.filter((a) => !actionKeys.has(a));
check('Rovo agent, skill and MCP tools all reference declared actions', wired.length >= 4 && unknown.length === 0, `${new Set(wired).size} tools, ${actionKeys.size} actions`);
const surfaces = ['jira:projectPage', 'jira:issuePanel', 'confluence:contentBylineItem', 'trigger', 'scheduledTrigger', 'rovo:agent', 'rovo:skill', 'rovo:mcp', 'action'].filter((m) => (mods[m] || []).length);
check('all nine Forge module types are declared', surfaces.length === 9, `${surfaces.length} types, ${Object.values(mods).reduce((n, l) => n + l.length, 0)} entries`);

// 2. The test suite --------------------------------------------------------------------------
const tests = spawnSync(process.execPath, ['--test', ...['actions', 'endToEnd', 'engine', 'jira', 'ledger', 'resolver', 'specParsing', 'teamworkGraphAndDossier'].map((t) => join(ROOT, 'tests', `${t}.test.js`))], { encoding: 'utf8' });
const passM = /ℹ pass (\d+)/.exec(tests.stdout || '');
const failM = /ℹ fail (\d+)/.exec(tests.stdout || '');
const passed = Number(passM?.[1] ?? 0), failed = Number(failM?.[1] ?? 1);
check('test suite passes', tests.status === 0 && failed === 0 && passed > 0, `${passed} passed, ${failed} failed`);

// 3. The evidence run ------------------------------------------------------------------------
const stats = spawnSync(process.execPath, [join(ROOT, 'scripts/evidence/stats.mjs')], { encoding: 'utf8' });
let statsJson = null;
try { statsJson = JSON.parse(stats.stdout); } catch { /* reported below */ }
check('evidence scenarios pass (scripts/evidence/stats.mjs)', stats.status === 0 && statsJson && statsJson.scenariosPassed === statsJson.scenariosTotal, statsJson ? `${statsJson.scenariosPassed} of ${statsJson.scenariosTotal} scenarios` : 'no JSON output');
if (existsSync(join(ROOT, 'docs/evidence/stats.json')) && statsJson) {
  const saved = JSON.parse(readFileSync(join(ROOT, 'docs/evidence/stats.json'), 'utf8'));
  const same = JSON.stringify(saved.metrics) === JSON.stringify(statsJson.metrics);
  check('docs/evidence/stats.json matches a fresh run', same, same ? 'identical metrics' : 're-run: node scripts/evidence/stats.mjs > docs/evidence/stats.json');
}

// 4. Public links a judge uses (network) -----------------------------------------------------
if (offline) {
  console.log('skip network checks (--offline)');
} else {
  const SHORT = 'https://is.gd/dEtK8V';
  const PRIVACY = 'https://gist.github.com/mrnetwork0001/7d5422b3661f3893ac773021486c6678';
  try {
    const res = await fetch(SHORT, { redirect: 'manual' });
    const loc = res.headers.get('location') || '';
    const ok = [301, 302, 307, 308].includes(res.status) && loc.startsWith(`https://developer.atlassian.com/console/install/${appId}`);
    check('install short link redirects to the Atlassian install page for this app id', ok, `${SHORT} -> ${loc.slice(0, 70)}…`);
  } catch (e) { check('install short link redirects to the Atlassian install page for this app id', false, e.message); }
  try {
    const res = await fetch(PRIVACY, { redirect: 'follow' });
    check('privacy policy link resolves', res.status === 200, `${res.status} ${PRIVACY.slice(0, 44)}…`);
  } catch (e) { check('privacy policy link resolves', false, e.message); }
}

const okCount = results.filter((r) => r.pass).length;
const bad = results.length - okCount;
console.log(`\n${okCount} passed, ${bad} failed`);
process.exit(bad === 0 ? 0 : 1);
