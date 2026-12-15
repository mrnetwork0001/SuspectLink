'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { useMemoryStorage, loadGraph, saveGraph, resetGraph } = require('../src/services/storage');
const { mutateRequirement } = require('../src/engine/taintEngine');
const actions = require('../src/actions');

test.beforeEach(() => {
  useMemoryStorage();
  actions.setNotifyClientFactory(() => null);
});

test('actions read user and Jira context from the Rovo payload', () => {
  const inv = actions._invocation({ context: { accountId: 'a1', jira: { issueKey: 'MED-201', projectKey: 'MED' } } });
  assert.deepEqual(inv, { accountId: 'a1', contextProjectKey: 'MED', contextIssueKey: 'MED-201' });
  assert.equal(actions._invocation({}, { principal: { accountId: 'p1' } }).accountId, 'p1');
});

test('check-compliance-impact falls back to the issue in Rovo context', async () => {
  await saveGraph('MED', mutateRequirement(await loadGraph('MED'), 'REQ-101'));
  const r = await actions.checkComplianceImpact({ context: { jira: { issueKey: 'MED-202', projectKey: 'MED' } } });
  assert.equal(r.ok, true);
  assert.equal(r.node.key, 'MED-202');
  assert.equal(r.codeChangeBlocked, true);
  assert.equal(r.releaseGateDecision, 'REFUSED');
});

test('requirement IDs resolve to the project that traces them', async () => {
  await resetGraph('AAA');
  await resetGraph('BBB', { demo: false });
  const r = await actions.checkComplianceImpact({ issueKey: 'REQ-102' });
  assert.equal(r.ok, true);
  assert.equal(r.projectKey, 'AAA');
});

test('ambiguous or missing projects produce explicit errors, not guesses', async () => {
  const none = await actions.getTraceabilityGaps({});
  assert.equal(none.ok, false);
  assert.match(none.error, /no projects yet/);

  await resetGraph('AAA');
  await resetGraph('BBB');
  const many = await actions.getTraceabilityGaps({});
  assert.equal(many.ok, false);
  assert.match(many.error, /Several projects are tracked \(AAA, BBB\)/);

  const missing = await actions.checkComplianceImpact({ projectKey: 'AAA' });
  assert.match(missing.error, /Give an issueKey/);
});

test('get-traceability-gaps lists drift with before/after text and owners', async () => {
  await saveGraph('MED', mutateRequirement(await loadGraph('MED'), 'REQ-101'));
  const r = await actions.getTraceabilityGaps({ projectKey: 'med' });
  assert.equal(r.ok, true);
  assert.equal(r.releaseGate.decision, 'REFUSED');
  assert.equal(r.driftedRequirements[0].key, 'REQ-101');
  assert.match(r.driftedRequirements[0].after, /150 mL\/hr/);
  assert.equal(r.suspectArtifacts.length, 4);
  assert.equal(r.unverifiedRequirements[0].key, 'REQ-103');
});

test('clear-suspect-link validates inputs, identity and evidence', async () => {
  await saveGraph('MED', mutateRequirement(await loadGraph('MED'), 'REQ-101'));
  const missing = await actions.clearSuspectLink({ nodeId: 'TEST-301' });
  assert.match(missing.error, /required/);
  const weak = await actions.clearSuspectLink({ nodeId: 'TEST-301', verificationEvidence: 'all good', context: { accountId: 'a1' } });
  assert.equal(weak.ok, false);
  assert.match(weak.error, /look up/);
  const ok = await actions.clearSuspectLink({ nodeId: 'TEST-301', verificationEvidence: 'HiL run #998 at 150 mL/hr', context: { accountId: 'a1' } });
  assert.equal(ok.ok, true);
  assert.equal(ok.releaseGate.suspectCount, 3);
});

test('verify-audit-trail reports a tampered ledger', async () => {
  const raw = await loadGraph('MED');
  raw.auditLedger[0].detail = 'edited';
  await saveGraph('MED', raw);
  const r = await actions.verifyAuditTrail({ projectKey: 'MED' });
  assert.equal(r.ok, true);
  assert.equal(r.integrity.valid, false);
  assert.equal(r.integrity.brokenAt.seq, 1);
});
