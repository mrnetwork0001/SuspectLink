'use strict';

/**
 * Local preview of the SuspectLink Custom UI without a Forge site.
 *
 *   npm run preview            → http://localhost:4173 (landing page), /demo (the app)
 *
 * Runs the real resolver, triggers and engine against in-memory storage and the same fake
 * Jira/Confluence APIs the tests use. The app shell (site/demo.html) has a sidebar to switch
 * surface (project page / issue panel / byline) and tab, simulate Confluence spec edits (which
 * fire the real page-update trigger), toggle the theme and see the comments posted to Jira. Use it to rehearse the demo video; the
 * submission itself must be shown running on a real Atlassian site.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const { useMemoryStorage, resetGraph, loadGraph } = require('../src/services/storage');
const { setForgeClientFactory } = require('../src/services/atlassian');
const { createSampleSpecPage } = require('../src/services/confluence');
const { createDemoJiraIssues } = require('../src/services/jira');
const triggers = require('../src/triggers');
const actions = require('../src/actions');
const { handler } = require('../src/index');
const { fakeAtlassian } = require('../tests/helpers/fakeAtlassian');

const PORT = Number(process.env.PORT || 4173);
const DIST = path.join(__dirname, '..', 'static', 'war-room', 'dist-preview');
const SITE = path.join(__dirname, '..', 'site');
const IMAGES = path.join(__dirname, '..', 'docs', 'images');
const PROJECT = 'MED';

const fake = fakeAtlassian({ displayName: 'Preview User' });
let specPageId = null;
let originalBody = null;

async function seed() {
  useMemoryStorage();
  setForgeClientFactory(() => fake);
  triggers.setClientFactory(() => fake);
  actions.setNotifyClientFactory(() => fake);

  if (process.env.PREVIEW_SEED === 'demo') {
    await loadGraph(PROJECT);
    return;
  }
  await resetGraph(PROJECT, { demo: false });
  const sample = await createSampleSpecPage(fake, PROJECT, { actor: 'Preview seed' });
  specPageId = sample.created.id;
  originalBody = fake.pages[specPageId].body;
  await createDemoJiraIssues(fake, PROJECT, { actor: 'Preview seed' });
}

async function editSpec(kind) {
  if (!specPageId) throw new Error('Spec editing needs the default seed (unset PREVIEW_SEED).');
  const page = fake.pages[specPageId];
  if (kind === 'revert') page.body = originalBody;
  if (kind === 'req101') page.body = page.body.replace('120 mL/hr', '150 mL/hr').replace('500 ms', '350 ms');
  if (kind === 'req102') page.body = page.body.replace('7 years', '10 years');
  if (kind === 'delete103') page.body = page.body.replace(/<tr><td><strong>REQ-103<\/strong>[\s\S]*?<\/tr>/, '');
  page.version = (page.version || 1) + 1;
  return triggers.onConfluencePageEvent({
    eventType: 'avi:confluence:updated:page',
    atlassianId: 'spec-editor',
    content: { id: specPageId },
  });
}

function extensionFor(surface, issue) {
  if (surface === 'issue') return { issue: { key: issue }, project: { key: PROJECT }, type: 'jira:issuePanel' };
  if (surface === 'byline') return { content: { id: specPageId || '0' }, type: 'confluence:contentBylineItem' };
  return { project: { key: PROJECT }, type: 'jira:projectPage' };
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => resolve(data ? JSON.parse(data) : {}));
  });
}

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

function adfText(node) {
  if (!node) return '';
  if (node.type === 'text') return node.text;
  return (node.content || []).map(adfText).join(node.type === 'doc' ? ' ' : '');
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (req.method === 'POST' && url.pathname === '/__invoke') {
      const { functionKey, payload, surface, issue } = await readBody(req);
      const out = await handler(
        { call: { functionKey, payload }, context: { moduleKey: `preview-${surface}`, extension: extensionFor(surface, issue) } },
        { principal: { accountId: 'preview-user' } }
      );
      return send(res, 200, out);
    }
    if (req.method === 'POST' && url.pathname.startsWith('/__edit/')) {
      return send(res, 200, await editSpec(url.pathname.split('/').pop()));
    }
    if (url.pathname === '/__issues') {
      const raw = await loadGraph(PROJECT);
      return send(res, 200, raw.nodes.filter((n) => n.type === 'STORY' || n.type === 'TEST').map((n) => n.key));
    }
    if (url.pathname === '/__comments') {
      return send(res, 200, fake.comments.map((c) => {
        const text = adfText(c.body);
        return { key: c.key, text: text.length > 360 ? `${text.slice(0, 360).replace(/\s+\S*$/, '')}…` : text };
      }));
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return send(res, 200, fs.readFileSync(path.join(SITE, 'index.html')), 'text/html');
    }
    if (url.pathname === '/demo' || url.pathname === '/demo/') {
      return send(res, 200, fs.readFileSync(path.join(SITE, 'demo.html')), 'text/html');
    }
    if (url.pathname.startsWith('/images/')) {
      const file = path.normalize(path.join(IMAGES, url.pathname.slice('/images/'.length)));
      if (!file.startsWith(IMAGES) || !fs.existsSync(file)) return send(res, 404, 'Not found', 'text/plain');
      return send(res, 200, fs.readFileSync(file), 'image/png');
    }
    if (url.pathname.startsWith('/app/')) {
      const file = path.normalize(path.join(DIST, url.pathname.slice('/app/'.length)));
      if (!file.startsWith(DIST) || !fs.existsSync(file)) return send(res, 404, 'Not found', 'text/plain');
      return send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
    }
    return send(res, 404, 'Not found', 'text/plain');
  } catch (err) {
    console.error(err);
    return send(res, 500, { ok: false, error: err.message });
  }
});

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('Build the preview bundle first: npm run preview (or npm --prefix static/war-room run build -- --mode preview)');
  process.exit(1);
}

seed().then(() => {
  server.listen(PORT, '127.0.0.1', () =>
    console.log(`SuspectLink preview on http://localhost:${PORT} (landing page) · app at http://localhost:${PORT}/demo`)
  );
});
