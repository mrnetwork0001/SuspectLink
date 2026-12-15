'use strict';
/**
 * Offline manifest validation against the JSON schema bundled with the installed @forge/cli.
 * Complements `forge lint` (which needs a supported Node.js version and network access).
 */
const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const Ajv = require('ajv');

const root = path.resolve(__dirname, '..');
const schemaPath = [
  'node_modules/@forge/cli/node_modules/@forge/manifest/out/schema/manifest-schema.json',
  'node_modules/@forge/manifest/out/schema/manifest-schema.json',
]
  .map((p) => path.join(root, p))
  .find((p) => fs.existsSync(p));
const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
const manifest = YAML.parse(fs.readFileSync(path.join(root, 'manifest.yml'), 'utf8'));

const ajv = new Ajv({ allErrors: true, strict: false, logger: false });
const validate = ajv.compile(schema);
const ok = validate(manifest);

// Cross-reference checks the schema cannot express
const problems = [];
const mods = manifest.modules || {};
const fnKeys = new Set((mods.function || []).map((f) => f.key));
const actionKeys = new Set((mods.action || []).map((a) => a.key));
const skillKeys = new Set((mods['rovo:skill'] || []).map((s) => s.key));
const resourceKeys = new Set((manifest.resources || []).map((r) => r.key));
for (const [type, list] of Object.entries(mods)) {
  for (const m of list) {
    if (m.function && !fnKeys.has(m.function)) problems.push(`${type}/${m.key}: unknown function ${m.function}`);
    if (m.resolver?.function && !fnKeys.has(m.resolver.function)) problems.push(`${type}/${m.key}: unknown resolver ${m.resolver.function}`);
    if (m.resource && !resourceKeys.has(m.resource)) problems.push(`${type}/${m.key}: unknown resource ${m.resource}`);
    for (const a of m.actions || m.tools || m.dependencies?.tools || []) {
      if (!actionKeys.has(a)) problems.push(`${type}/${m.key}: unknown action ${a}`);
    }
    for (const s of m.skills || []) if (!skillKeys.has(s)) problems.push(`${type}/${m.key}: unknown skill ${s}`);
    if (type === 'rovo:skill' && !fs.existsSync(path.join(root, m.source.dir, 'SKILL.md'))) {
      problems.push(`rovo:skill/${m.key}: missing ${m.source.dir}/SKILL.md`);
    }
  }
}
for (const f of mods.function || []) {
  const [file, exp] = f.handler.split('.');
  let mod;
  try {
    mod = require(path.join(root, 'src', file));
  } catch (err) {
    problems.push(`function/${f.key}: src/${file}.js failed to load: ${err.message}`);
    continue;
  }
  if (typeof mod[exp] !== 'function' && typeof mod[exp] !== 'object') problems.push(`function/${f.key}: src/${file}.js does not export ${exp}`);
}

if (!ok) {
  // Collapse oneOf noise into the most specific messages
  const seen = new Set();
  for (const e of validate.errors) {
    const msg = `${e.instancePath || '/'} ${e.message}${e.params?.additionalProperty ? ` (${e.params.additionalProperty})` : ''}`;
    if (!seen.has(msg)) { seen.add(msg); console.error('SCHEMA:', msg); }
  }
}
for (const p of problems) console.error('XREF:', p);
if (!ok || problems.length) process.exit(1);
console.log(`manifest.yml valid against @forge/manifest schema (${path.relative(root, schemaPath)})`);
