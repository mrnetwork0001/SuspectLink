'use strict';

/** Exercises the Custom UI resolver exactly as Forge invokes it, with fake product APIs. */

const test = require('node:test');
const assert = require('node:assert/strict');

const { useMemoryStorage, listProjects, loadGraph } = require('../src/services/storage');
const { setForgeClientFactory } = require('../src/services/atlassian');
const { handler } = require('../src/index');
const { fakeAtlassian, issue, specBody } = require('./helpers/fakeAtlassian');

let fake;
test.beforeEach(() => {
  useMemoryStorage();
  fake = fakeAtlassian({
    displayName: 'Vera V&V',
    pages: { 321: { title: 'Pump SRS', version: 1, body: specBody([['REQ-1', 'CRITICAL', 'Stop within 500 ms of occlusion.']]) } },
    issues: [issue('MED-7', { labels: ['REQ-1'] }), issue('MED-8', { type: 'Test', labels: ['REQ-1'] })],
  });
  setForgeClientFactory(() => fake);
});

const call = (functionKey, payload = {}, extension = { project: { key: 'MED' } }, accountId = 'acc-1') =>
  handler({ call: { functionKey, payload }, context: { extension } }, { principal: { accountId } });

test('viewing an issue in an untracked project does not create a graph', async () => {
  const r = await call('getGraphState', {}, { issue: { key: 'OPS-1' }, project: { key: 'OPS' } });
  assert.equal(r.ok, true);
  assert.equal(r.data.untrackedProject, true);
  assert.deepEqual(await listProjects(), []);
});

test('the project page creates the demo workspace on first open', async () => {
  const r = await call('getGraphState');
  assert.equal(r.ok, true);
  assert.equal(r.data.demo, true);
  assert.deepEqual(await listProjects(), ['MED']);
});

test('demo nodes are never shown as the status of a real issue with the same key', async () => {
  await call('getGraphState');
  const r = await call('getGraphState', {}, { issue: { key: 'MED-201' }, project: { key: 'MED' } });
  assert.equal(r.data.activeIssueInspection.found, false);
});

test('link a spec, sync Jira, edit the spec, then sign a re-verification with the user name', async () => {
  await call('resetWorkspace', { demo: false });
  const linked = await call('linkSpecPage', { page: 'https://x.atlassian.net/wiki/spaces/E/pages/321/Pump+SRS' });
  assert.equal(linked.ok, true, linked.error);
  assert.match(linked.data.message, /1 requirement\(s\) tracked/);

  const synced = await call('syncAll');
  assert.equal(synced.ok, true, synced.error);
  assert.equal(synced.data.telemetry.jira.traced, 2);

  fake.pages[321].body = specBody([['REQ-1', 'CRITICAL', 'Stop within 300 ms of occlusion.']]);
  const resynced = await call('syncAll');
  assert.deepEqual(resynced.data.telemetry.notifications.commented.sort(), ['MED-7', 'MED-8']);

  const weak = await call('clearSuspectNode', { nodeId: 'MED-8', verificationEvidence: 'fine' });
  assert.equal(weak.ok, false);
  assert.match(weak.error, /Verification evidence/);

  const signed = await call('clearSuspectNode', { nodeId: 'MED-8', verificationEvidence: 'Bench run #77 at 300 ms' });
  assert.equal(signed.ok, true, signed.error);
  const node = (await loadGraph('MED')).nodes.find((n) => n.id === 'MED-8');
  assert.equal(node.signatures.at(-1).signerName, 'Vera V&V');
  assert.equal(node.signatures.at(-1).via, 'SuspectLink war room');
});

test('errors come back as { ok: false, error } with the real message', async () => {
  const r = await call('linkSpecPage', { page: 'not a page' });
  assert.equal(r.ok, false);
  assert.match(r.error, /Paste a Confluence page URL/);
});

test('dossier and MCP preview use the same data as the Rovo tools', async () => {
  await call('getGraphState');
  const d = await call('generateAuditDossier');
  assert.match(d.data.title, /SuspectLink Traceability Dossier: MED/);
  assert.equal(d.data.storageHtml, undefined);
  const m = await call('inspectNode', { targetKey: 'REQ-103' });
  assert.equal(m.data.output.node.status, 'UNVERIFIED');
  assert.equal(m.data.output.codeChangeBlocked, true);
});
