'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { useMemoryStorage, loadGraph, resetGraph } = require('../src/services/storage');
const {
  buildJiraTrace,
  applyJiraTrace,
  syncJiraTraceability,
  notifyTransitions,
  createDemoJiraIssues,
  SUSPECT_LABEL,
} = require('../src/services/jira');
const { evaluateGraph, mutateRequirement, diffStatuses, createDefaultWorkspaceGraph, verifyLedger } = require('../src/engine/taintEngine');
const { fakeAtlassian, issue, link } = require('./helpers/fakeAtlassian');

test.beforeEach(() => useMemoryStorage());

test('labels trace stories and tests to requirements; links trace tests to stories', () => {
  const story = issue('APP-1', { labels: ['REQ-101', 'frontend'] });
  const test1 = issue('APP-2', { type: 'Test' });
  const test2 = issue('APP-3', { type: 'Task', labels: ['verification-test', 'req-102'] });
  const linkOnlyTest = issue('APP-4', { type: 'Xray Test' });
  const unrelated = issue('APP-5', { labels: ['backend'] });
  link(story, test1);
  link(story, linkOnlyTest, 'Tests');
  link(story, unrelated);

  const trace = buildJiraTrace([story, test1, test2, unrelated]); // APP-4 is only seen through the link
  assert.deepEqual(trace.nodes.map((n) => [n.key, n.type]).sort(), [
    ['APP-1', 'STORY'],
    ['APP-2', 'TEST'],
    ['APP-3', 'TEST'],
    ['APP-4', 'TEST'],
  ]);
  assert.deepEqual(trace.edges.map((e) => `${e.from}>${e.to}:${e.relation}`).sort(), [
    'APP-1>APP-2:VERIFIED_BY',
    'APP-1>APP-4:VERIFIED_BY',
    'REQ-101>APP-1:IMPLEMENTED_BY',
    'REQ-102>APP-3:VERIFIED_BY',
  ]);
  assert.deepEqual(trace.referencedRequirementIds.sort(), ['REQ-101', 'REQ-102']);
});

test('newly traced items are baselined against the APPROVED requirement text', () => {
  const drifted = mutateRequirement(createDefaultWorkspaceGraph('APP'), 'REQ-101');
  const trace = buildJiraTrace([issue('APP-7', { labels: ['REQ-101'] })]);
  const { graph } = applyJiraTrace(drifted, trace, { issuesScanned: 1 });
  const evaluated = evaluateGraph(graph);
  // The spec had already changed when the link was made, so the new item is SUSPECT straight away.
  assert.equal(evaluated.nodes.find((n) => n.id === 'APP-7').status, 'SUSPECT');
  assert.ok(graph.auditLedger.some((e) => e.action === 'TRACE_BASELINED' && e.nodeId === 'APP-7'));
});

test('re-syncing preserves verification history and untraces removed issues', () => {
  const base = createDefaultWorkspaceGraph('APP');
  let { graph } = applyJiraTrace(base, buildJiraTrace([issue('APP-7', { labels: ['REQ-101'] }), issue('APP-8', { labels: ['REQ-102'] })]));
  graph.nodes.find((n) => n.id === 'APP-7').signatures = [{ meaning: 'kept' }];
  const hashBefore = graph.nodes.find((n) => n.id === 'APP-7').verifiedParentHashes['REQ-101'];

  let summary;
  ({ graph, summary } = applyJiraTrace(graph, buildJiraTrace([issue('APP-7', { labels: ['REQ-101'] }), issue('APP-9', { labels: ['REQ-404'] })])));
  const app7 = graph.nodes.find((n) => n.id === 'APP-7');
  assert.equal(app7.verifiedParentHashes['REQ-101'], hashBefore);
  assert.deepEqual(app7.signatures, [{ meaning: 'kept' }]);
  assert.equal(graph.nodes.some((n) => n.id === 'APP-8'), false);
  assert.deepEqual(summary.removed, ['APP-8']);
  assert.deepEqual(summary.unknownRequirements, ['REQ-404']);
  assert.ok(verifyLedger(graph).valid);
});

test('a real Jira issue with the same key replaces the demo node', () => {
  const base = createDefaultWorkspaceGraph('MED');
  const { graph } = applyJiraTrace(base, buildJiraTrace([issue('MED-201', { labels: ['REQ-101'], summary: 'Real story' })]));
  const node = graph.nodes.find((n) => n.id === 'MED-201');
  assert.equal(node.source, 'jira');
  assert.equal(node.title, 'Real story');
  assert.equal(graph.edges.filter((e) => e.to === 'MED-201').length, 1);
  assert.equal(graph.edges.some((e) => e.from === 'MED-201' && e.to === 'TEST-301'), false);
});

test('syncJiraTraceability searches the project and saves the trace', async () => {
  const story = issue('APP-1', { labels: ['REQ-101'] });
  const t = issue('APP-2', { type: 'Test' });
  link(story, t);
  const client = fakeAtlassian({ issues: [story, t, issue('OTHER-1', { labels: ['REQ-101'] })] });
  const r = await syncJiraTraceability(client, 'APP');
  assert.equal(r.summary.traced, 2);
  const saved = await loadGraph('APP');
  assert.equal(saved.jiraSync.traced, 2);
  assert.equal(r.evaluated.dataSource, 'DEMO + JIRA');
  const search = client.calls.find((c) => c.path === '/rest/api/3/search/jql');
  assert.match(search.body.jql, /^project = "APP" AND labels is not EMPTY/);
});

test('rejects project keys that could inject JQL', async () => {
  await assert.rejects(syncJiraTraceability(fakeAtlassian(), 'APP" OR project = "X'), /Invalid Jira project key/);
});

test('notifyTransitions comments and labels Jira issues, and never throws', async () => {
  const issues = [issue('APP-1', { labels: ['REQ-101'] })];
  const client = fakeAtlassian({ issues });
  const before = createDefaultWorkspaceGraph('APP');
  const { graph } = applyJiraTrace(before, buildJiraTrace(issues));
  const drifted = mutateRequirement(graph, 'REQ-101');
  const evaluated = evaluateGraph(drifted);
  const transitions = diffStatuses(evaluateGraph(graph), evaluated);

  const result = await notifyTransitions(client, transitions, evaluated);
  assert.deepEqual(result.commented, ['APP-1']); // demo nodes are never commented on
  assert.ok(issues[0].fields.labels.includes(SUSPECT_LABEL));
  const text = JSON.stringify(client.comments[0].body);
  assert.match(text, /verification is now SUSPECT/);
  assert.match(text, /REQ-101 was: /);

  const broken = { ...client, jira: async () => ({ ok: false, status: 500, text: async () => 'boom' }) };
  const failed = await notifyTransitions(broken, transitions, evaluated);
  assert.equal(failed.commented.length, 0);
  assert.match(failed.errors[0], /HTTP 500/);
});

test('createDemoJiraIssues creates, links and traces a story/test set', async () => {
  await resetGraph('APP');
  const client = fakeAtlassian();
  const r = await createDemoJiraIssues(client, 'APP');
  assert.equal(r.created.length, 5);
  assert.equal(r.linkType, 'Relates');
  const evaluated = r.evaluated;
  const traced = evaluated.nodes.filter((n) => n.source === 'jira');
  assert.equal(traced.length, 5);
  assert.equal(traced.filter((n) => n.type === 'TEST').length, 2);
  assert.ok(traced.every((n) => n.status === 'VERIFIED'));
});
