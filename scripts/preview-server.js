'use strict';

/**
 * Local preview of the SuspectLink Custom UI without a Forge site.
 *
 *   npm run preview            → http://localhost:4173
 *
 * Runs the real resolver, triggers and engine against in-memory storage and the same fake
 * Jira/Confluence APIs the tests use. The control bar lets you edit the Confluence spec (which
 * fires the real page-update trigger), switch surface (project page / issue panel / byline) and
 * theme, and see the comments SuspectLink posts to Jira. Use it to rehearse the demo video; the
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

const CONTROL_PAGE = () => `<!doctype html>
<html><head><meta charset="utf-8"><title>SuspectLink local preview</title>
<style>
 body{margin:0;font:13px -apple-system,Segoe UI,sans-serif;background:#091e42;color:#fff}
 .bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 12px}
 .bar b{margin-right:6px} button,select{font:inherit;padding:4px 9px;border-radius:4px;border:1px solid #44546f;background:#172b4d;color:#fff;cursor:pointer}
 button.warn{background:#ae2e24;border-color:#ae2e24} iframe{width:100%;height:calc(100vh - 92px);border:0;background:#fff;display:block}
 #log{font:11px ui-monospace,monospace;color:#b3d4ff;padding:0 12px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
</style></head><body>
<div class="bar"><b>SuspectLink preview</b>
 <select id="surface"><option value="project">Jira project page</option><option value="issue">Jira issue panel</option><option value="byline">Confluence byline</option></select>
 <select id="issue"></select>
 <select id="theme"><option>light</option><option>dark</option></select>
 <span style="margin-left:12px">Confluence spec:</span>
 <button class="warn" data-edit="req101">Edit REQ-101 (120→150 mL/hr)</button>
 <button class="warn" data-edit="req102">Edit REQ-102 (7→10 years)</button>
 <button class="warn" data-edit="delete103">Delete REQ-103</button>
 <button data-edit="revert">Revert page</button>
 <button id="comments">Jira comments</button>
</div>
<div id="log">Ready.</div>
<iframe id="app"></iframe>
<script>
 const $=s=>document.querySelector(s);
 function load(){const q=new URLSearchParams({surface:$('#surface').value,issue:$('#issue').value,theme:$('#theme').value});$('#app').src='/app/index.html?'+q;}
 fetch('/__issues').then(r=>r.json()).then(keys=>{$('#issue').innerHTML=keys.map(k=>'<option>'+k+'</option>').join('');load();});
 for(const id of ['surface','issue','theme']) $('#'+id).onchange=load;
 document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=async()=>{const r=await fetch('/__edit/'+b.dataset.edit,{method:'POST'}).then(r=>r.json());$('#log').textContent='Confluence page event → '+JSON.stringify(r);load();});
 $('#comments').onclick=async()=>{const c=await fetch('/__comments').then(r=>r.json());$('#log').textContent=c.length?c.map(x=>x.key+': '+x.text).join('  |  '):'No Jira comments yet.';};
 window.addEventListener('message',e=>{if(e.data&&e.data.type==='suspectlink-preview-open')$('#log').textContent='Would open '+e.data.url+' in the Atlassian site';});
</script></body></html>`;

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
      return send(res, 200, fake.comments.map((c) => ({ key: c.key, text: adfText(c.body).slice(0, 160) })));
    }
    if (url.pathname === '/' || url.pathname === '/index.html') return send(res, 200, CONTROL_PAGE(), 'text/html');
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
  server.listen(PORT, '127.0.0.1', () => console.log(`SuspectLink preview on http://localhost:${PORT}`));
});
