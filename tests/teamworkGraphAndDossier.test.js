'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { issueIdFromAri, fetchAssignedIssueIds, buildMyQueue } = require('../src/services/teamworkGraph');
const { buildDossier } = require('../src/services/dossier');
const { applyJiraTrace, buildJiraTrace } = require('../src/services/jira');
const { createDefaultWorkspaceGraph, mutateRequirement, evaluateGraph } = require('../src/engine/taintEngine');
const { issue, res } = require('./helpers/fakeAtlassian');

function taintedJiraGraph() {
  const trace = buildJiraTrace([
    issue('APP-1', { labels: ['REQ-101'], assignee: { accountId: 'me', displayName: 'Me' }, id: '1001' }),
    issue('APP-2', { labels: ['REQ-101'], assignee: { accountId: 'other', displayName: 'Other' }, id: '1002' }),
  ]);
  const { graph } = applyJiraTrace(createDefaultWorkspaceGraph('APP'), trace);
  return evaluateGraph(mutateRequirement(graph, 'REQ-101'));
}

test('issue IDs are read from Teamwork Graph ARIs', () => {
  assert.equal(issueIdFromAri('ari:cloud:jira:abc-123:issue/1001'), '1001');
  assert.equal(issueIdFromAri('ari:cloud:jira:abc:project/7'), '7');
  assert.equal(issueIdFromAri('garbage'), null);
});

test('my queue uses the Teamwork Graph when it answers', async () => {
  const client = {
    teamworkGraph: async (query, vars) => {
      assert.match(query, /atlassianUserAssignedJiraWorkItems/);
      assert.equal(vars.userId, 'ari:cloud:identity::user/me');
      return res(200, { data: { atlassianUserAssignedJiraWorkItems: { edges: [{ node: { id: 'ari:cloud:jira:c:issue/1002' } }] } } });
    },
  };
  const assigned = await fetchAssignedIssueIds(client, 'me');
  const queue = buildMyQueue(taintedJiraGraph(), 'me', assigned);
  assert.equal(queue.source, 'TEAMWORK_GRAPH');
  assert.deepEqual(queue.items.map((i) => i.key), ['APP-2']);
});

test('my queue falls back to the Jira assignee and says so', async () => {
  const failing = { teamworkGraph: async () => res(403, {}) };
  const assigned = await fetchAssignedIssueIds(failing, 'me');
  assert.equal(assigned.status, 'HTTP_403');
  const queue = buildMyQueue(taintedJiraGraph(), 'me', assigned);
  assert.equal(queue.source, 'JIRA_ASSIGNEE_AT_LAST_SYNC');
  assert.deepEqual(queue.items.map((i) => i.key), ['APP-1']);
  assert.equal((await fetchAssignedIssueIds(null, 'me')).status, 'UNAVAILABLE');
});

test('dossier quotes the ledger head hash, findings and escapes HTML', () => {
  const raw = mutateRequirement(createDefaultWorkspaceGraph('MED'), 'REQ-101', 'Flow MUST be < 150 mL/hr & logged.');
  raw.nodes.find((n) => n.id === 'REQ-101').title = 'Flow cap <script>alert(1)</script>';
  const evaluated = evaluateGraph(raw);
  const d = buildDossier(evaluated, 'MED', '2026-12-16T10:00:00.000Z');
  assert.match(d.title, /MED, 2026-12-16 10:00 UTC, REFUSED/);
  assert.ok(d.markdown.includes(evaluated.ledgerIntegrity.headHash));
  assert.ok(d.storageHtml.includes(evaluated.ledgerIntegrity.headHash));
  assert.match(d.markdown, /\*\*TEST-301\*\* \[SUSPECT/);
  assert.equal(d.storageHtml.includes('<script>'), false);
  assert.ok(d.storageHtml.includes('&lt;script&gt;'));
});
