'use strict';

/**
 * The full loop a judge sees, run against fake Jira and Confluence APIs:
 * link a spec page → trace Jira issues → edit the page → Confluence event → Jira issues flagged →
 * re-verify through the Rovo/MCP action → requirement promoted → ledger intact.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { useMemoryStorage, resetGraph, getPageProjects, loadGraph } = require('../src/services/storage');
const { syncSpecPage, createSampleSpecPage, unlinkSpecPage, parsePageId } = require('../src/services/confluence');
const { syncJiraTraceability, SUSPECT_LABEL } = require('../src/services/jira');
const triggers = require('../src/triggers');
const actions = require('../src/actions');
const { verifyLedger } = require('../src/engine/taintEngine');
const { fakeAtlassian, issue, link, specBody } = require('./helpers/fakeAtlassian');

const REQ_1 = 'The pump MUST stop infusion within 500 ms of an occlusion (IEC 62304 §5.5.3).';
const REQ_2 = 'Dosing logs MUST be retained for 7 years (21 CFR Part 11).';

function setup() {
  useMemoryStorage();
  const story = issue('PUMP-1', { labels: ['REQ-1'], assignee: { accountId: 'dev-1', displayName: 'Dev' } });
  const bench = issue('PUMP-2', { type: 'Test' });
  const logStory = issue('PUMP-3', { labels: ['REQ-2'] });
  link(story, bench, 'Tests');
  const client = fakeAtlassian({
    pages: { 777: { title: 'Pump SRS', version: 4, body: specBody([['REQ-1', 'CRITICAL', REQ_1], ['REQ-2', 'HIGH', REQ_2]]) } },
    issues: [story, bench, logStory],
  });
  triggers.setClientFactory(() => client);
  actions.setNotifyClientFactory(() => client);
  return client;
}

test('parsePageId accepts IDs and page URLs and rejects tiny links', () => {
  assert.equal(parsePageId('123456'), '123456');
  assert.equal(parsePageId('https://acme.atlassian.net/wiki/spaces/ENG/pages/98765/Pump+SRS'), '98765');
  assert.equal(parsePageId('https://acme.atlassian.net/wiki/pages/viewpage.action?pageId=555'), '555');
  assert.throws(() => parsePageId('https://acme.atlassian.net/wiki/x/AbCd'), /Short \/x\/ links/);
});

test('linking a page with no requirements explains the expected format', async () => {
  useMemoryStorage();
  const client = fakeAtlassian({ pages: { 1: { title: 'Notes', body: '<p>Nothing here</p>' } } });
  await assert.rejects(syncSpecPage(client, 'PUMP', '1', { link: true }), /No requirements found on "Notes"/);
});

test('spec edit in Confluence flags Jira work, re-verification clears it, ledger stays intact', async () => {
  const client = setup();
  await resetGraph('PUMP', { demo: false });

  const linked = await syncSpecPage(client, 'PUMP', '777', { link: true, actor: 'tester' });
  assert.equal(linked.requirementCount, 2);
  assert.deepEqual(await getPageProjects('777'), ['PUMP']);

  const traced = await syncJiraTraceability(client, 'PUMP');
  assert.equal(traced.summary.traced, 3);
  // REQ-2 has a story but no test: coverage gap.
  assert.equal(traced.evaluated.releaseGate.decision, 'REFUSED');
  assert.equal(traced.evaluated.nodes.find((n) => n.id === 'REQ-2').status, 'UNVERIFIED');

  // Someone tightens REQ-1 in Confluence and publishes.
  client.pages[777].body = specBody([['REQ-1', 'CRITICAL', REQ_1.replace('500 ms', '300 ms')], ['REQ-2', 'HIGH', REQ_2]]);
  client.pages[777].version = 5;
  const event = await triggers.onConfluencePageEvent({ eventType: 'avi:confluence:updated:page', atlassianId: 'editor-1', content: { id: '777' } });
  assert.equal(event.handled, true);
  assert.deepEqual(event.results[0].changes, ['REQ-1:changed']);
  assert.deepEqual(event.results[0].newlySuspect.sort(), ['PUMP-1', 'PUMP-2']);
  assert.deepEqual(event.results[0].notified.sort(), ['PUMP-1', 'PUMP-2']);
  assert.ok(client.issues.find((i) => i.key === 'PUMP-1').fields.labels.includes(SUSPECT_LABEL));

  // The IDE / Rovo gate now blocks the story.
  const impact = await actions.checkComplianceImpact({ issueKey: 'PUMP-1' });
  assert.equal(impact.ok, true);
  assert.equal(impact.projectKey, 'PUMP');
  assert.equal(impact.codeChangeBlocked, true);
  assert.equal(impact.node.textDelta, null);

  // Without an identity, nothing can be cleared.
  const anon = await actions.clearSuspectLink({ nodeId: 'PUMP-2', verificationEvidence: 'HiL run #812' });
  assert.equal(anon.ok, false);
  assert.match(anon.error, /signed-in Atlassian user/);

  // With identity and evidence, both items are cleared and REQ-1's new text is promoted.
  for (const nodeId of ['PUMP-2', 'PUMP-1']) {
    const cleared = await actions.clearSuspectLink({ nodeId, verificationEvidence: 'HiL run #812 at 300 ms', context: { accountId: 'vv-lead' } });
    assert.equal(cleared.ok, true, cleared.error);
    assert.equal(cleared.signedBy, 'vv-lead');
  }
  const raw = await loadGraph('PUMP');
  const req1 = raw.nodes.find((n) => n.id === 'REQ-1');
  assert.equal(req1.baselineHash, req1.currentHash);
  assert.equal(client.issues.find((i) => i.key === 'PUMP-1').fields.labels.includes(SUSPECT_LABEL), false);
  assert.ok(client.comments.some((c) => c.key === 'PUMP-1' && /re-verified/.test(JSON.stringify(c.body))));

  const trail = await actions.verifyAuditTrail({ projectKey: 'PUMP' });
  assert.equal(trail.integrity.valid, true);
  assert.ok(trail.recentEntries.some((e) => e.action === 'BASELINE_PROMOTED'));
  assert.ok(verifyLedger(raw).valid);
});

test('page events for untracked pages are ignored', async () => {
  setup();
  const r = await triggers.onConfluencePageEvent({ content: { id: '999' } });
  assert.deepEqual(r, { handled: false, reason: 'page not tracked' });
});

test('Jira events re-trace only on relevant changes and ignore our own label', async () => {
  const client = setup();
  assert.equal(triggers.isTraceRelevant({ changelog: { items: [{ field: 'labels', fromString: 'REQ-1', toString: `REQ-1 ${SUSPECT_LABEL}` }] } }), false);
  assert.equal(triggers.isTraceRelevant({ changelog: { items: [{ field: 'labels', fromString: '', toString: 'REQ-1' }] } }), true);
  assert.equal(triggers.isTraceRelevant({ changelog: { items: [{ field: 'description' }] } }), false);
  assert.equal(triggers.isTraceRelevant({}), true);

  const untracked = await triggers.onJiraIssueEvent({ issue: { fields: { project: { key: 'PUMP' } } } });
  assert.equal(untracked.handled, false);

  await resetGraph('PUMP', { demo: false });
  await syncSpecPage(client, 'PUMP', '777', { link: true });
  const r = await triggers.onJiraIssueEvent({ issue: { fields: { project: { key: 'PUMP' } } }, changelog: { items: [{ field: 'labels', toString: 'REQ-1' }] } });
  assert.equal(r.handled, true);
  assert.equal(r.summary.traced, 3);
});

test('hourly re-check picks up edits that never produced an event', async () => {
  const client = setup();
  await resetGraph('PUMP', { demo: false });
  await syncSpecPage(client, 'PUMP', '777', { link: true });
  await syncJiraTraceability(client, 'PUMP');
  client.pages[777].body = specBody([['REQ-1', 'CRITICAL', REQ_1], ['REQ-2', 'HIGH', REQ_2.replace('7 years', '10 years')]]);
  const report = await triggers.scheduledResync();
  const pump = report.find((p) => p.projectKey === 'PUMP');
  assert.equal(pump.gate, 'REFUSED');
  assert.deepEqual(pump.notified, ['PUMP-3']);
  assert.deepEqual(pump.errors, []);
});

test('sample spec page is created, linked and can be unlinked', async () => {
  const client = setup();
  const r = await createSampleSpecPage(client, 'DEMO');
  assert.equal(r.requirementCount, 3);
  assert.equal(r.changes.length, 0); // same text as the demo requirements: takes them over, no drift
  const raw = await loadGraph('DEMO');
  assert.equal(raw.nodes.find((n) => n.id === 'REQ-101').source, 'confluence');

  const evaluated = await unlinkSpecPage('DEMO', r.created.id);
  assert.equal(evaluated.nodes.some((n) => n.id === 'REQ-101'), false);
  assert.deepEqual(await getPageProjects(r.created.id), []);
  assert.ok(verifyLedger(await loadGraph('DEMO')).valid);
});

test('reset keeps the audit trail and records itself', async () => {
  setup();
  const first = await loadGraph('KEEP');
  const firstHead = first.auditLedger.at(-1).entryHash;
  const fresh = await resetGraph('KEEP', { demo: false, actorAccountId: 'admin-1' });
  assert.equal(fresh.nodes.length, 0);
  assert.equal(fresh.auditLedger[0].entryHash, firstHead);
  assert.equal(fresh.auditLedger.at(-1).action, 'WORKSPACE_RESET');
  assert.ok(verifyLedger(fresh).valid);
});
