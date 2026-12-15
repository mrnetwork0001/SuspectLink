'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createDefaultWorkspaceGraph,
  createEmptyGraph,
  evaluateGraph,
  mutateRequirement,
  reverifyNode,
  inspectComplianceTarget,
  diffStatuses,
  validateEvidence,
  sha256,
  clone,
} = require('../src/engine/taintEngine');

const SIGNER = { accountId: 'acc-vv-lead', displayName: 'V&V Lead', via: 'test' };
const status = (evaluated, id) => evaluated.nodes.find((n) => n.id === id).status;

test('demo baseline: REQ-103 has no test, so it is UNVERIFIED and the release is refused', () => {
  const evaluated = evaluateGraph(createDefaultWorkspaceGraph('MED'));
  assert.equal(status(evaluated, 'REQ-103'), 'UNVERIFIED');
  assert.equal(evaluated.releaseGate.unverifiedCount, 1);
  assert.equal(evaluated.releaseGate.suspectCount, 0);
  assert.equal(evaluated.releaseGate.decision, 'REFUSED');
  assert.equal(evaluated.ledgerIntegrity.valid, true);
  assert.equal(evaluated.dataSource, 'DEMO');
});

test('empty graph is approved with a "nothing traced" summary', () => {
  const evaluated = evaluateGraph(createEmptyGraph('EMPTY'));
  assert.equal(evaluated.releaseGate.decision, 'APPROVED');
  assert.match(evaluated.releaseGate.summary, /No requirements traced/);
});

test('changing REQ-101 marks its 2 stories and 2 tests SUSPECT and leaves the REQ-102 branch alone', () => {
  const evaluated = evaluateGraph(mutateRequirement(createDefaultWorkspaceGraph('MED'), 'REQ-101'));
  assert.equal(status(evaluated, 'REQ-101'), 'DRIFTED');
  for (const id of ['MED-201', 'MED-202', 'TEST-301', 'TEST-302']) assert.equal(status(evaluated, id), 'SUSPECT', id);
  assert.equal(status(evaluated, 'TEST-303'), 'VERIFIED');
  assert.equal(evaluated.nodes.find((n) => n.id === 'MED-201').taintDepth, 1);
  assert.equal(evaluated.nodes.find((n) => n.id === 'TEST-301').taintDepth, 2);
  assert.equal(evaluated.releaseGate.suspectCount, 4);
  assert.ok(evaluated.edges.find((e) => e.from === 'REQ-101' && e.to === 'MED-201').tainted);
  assert.equal(evaluated.nodes.find((n) => n.id === 'REQ-101').textDelta.changed, true);
});

test('whitespace-only edits are not drift', () => {
  const raw = createDefaultWorkspaceGraph('MED');
  const req = raw.nodes.find((n) => n.id === 'REQ-101');
  const reflowed = `  ${req.currentText.replace(/ /g, '\n   ')}  `;
  assert.equal(sha256(reflowed), req.baselineHash);
  const evaluated = evaluateGraph(mutateRequirement(raw, 'REQ-101', reflowed));
  assert.equal(status(evaluated, 'REQ-101'), 'VERIFIED');
  assert.equal(evaluated.releaseGate.suspectCount, 0);
});

test('reverting a change after items were re-verified against it makes them SUSPECT again', () => {
  let raw = mutateRequirement(createDefaultWorkspaceGraph('MED'), 'REQ-101');
  raw = reverifyNode(raw, 'MED-201', 'HiL run #501 at new limit', SIGNER);
  const original = createDefaultWorkspaceGraph('MED').nodes.find((n) => n.id === 'REQ-101').currentText;
  const evaluated = evaluateGraph(mutateRequirement(raw, 'REQ-101', original));
  assert.equal(status(evaluated, 'REQ-101'), 'VERIFIED'); // back to the approved text
  assert.equal(status(evaluated, 'MED-201'), 'SUSPECT'); // but MED-201 was verified against the other text
  assert.equal(status(evaluated, 'MED-202'), 'VERIFIED');
});

test('evidence must be something an auditor can look up', () => {
  for (const weak of ['ok', 'looks fine', 'QA signed off manually without re-testing']) {
    assert.throws(() => validateEvidence(weak), /Verification evidence/, weak);
  }
  for (const good of ['CI run #4821 green', 'https://ci.example.com/runs/77', 'Bench record VV-1042 passed', 'build 9f3a2c on main']) {
    assert.doesNotThrow(() => validateEvidence(good), good);
  }
});

test('re-verification requires an authenticated signer', () => {
  const raw = mutateRequirement(createDefaultWorkspaceGraph('MED'), 'REQ-101');
  assert.throws(() => reverifyNode(raw, 'TEST-301', 'CI run #4821', null), /signed by an authenticated/);
  assert.throws(() => reverifyNode(raw, 'TEST-301', 'CI run #4821', { displayName: 'x' }), /signed by an authenticated/);
});

test('a changed requirement cannot be approved while downstream items are SUSPECT', () => {
  const raw = mutateRequirement(createDefaultWorkspaceGraph('MED'), 'REQ-101');
  assert.throws(() => reverifyNode(raw, 'REQ-101', 'CCB ticket CCB-12 approved', SIGNER), /still SUSPECT/);
});

test('only SUSPECT items can be cleared and coverage gaps cannot be signed away', () => {
  const raw = createDefaultWorkspaceGraph('MED');
  assert.throws(() => reverifyNode(raw, 'TEST-303', 'CI run #1234', SIGNER), /only SUSPECT items/);
  assert.throws(() => reverifyNode(raw, 'REQ-103', 'CI run #1234', SIGNER), /cannot close a coverage gap/);
  assert.throws(() => reverifyNode(raw, 'REQ-102', 'CI run #1234', SIGNER), /no spec change to approve/);
  assert.throws(() => reverifyNode(raw, 'NOPE-1', 'CI run #1234', SIGNER), /not found/);
});

test('re-verifying every SUSPECT item promotes the new requirement text and records signatures', () => {
  let raw = mutateRequirement(createDefaultWorkspaceGraph('MED'), 'REQ-101');
  for (const id of ['MED-201', 'MED-202', 'TEST-301', 'TEST-302']) {
    raw = reverifyNode(raw, id, `CI bench run #501 verified ${id} at 150 mL/hr`, SIGNER);
  }
  const evaluated = evaluateGraph(raw);
  const req = evaluated.nodes.find((n) => n.id === 'REQ-101');
  assert.equal(req.status, 'VERIFIED');
  assert.equal(req.baselineHash, req.currentHash);
  assert.equal(evaluated.releaseGate.suspectCount, 0);
  assert.equal(evaluated.releaseGate.driftedCount, 0);

  const sig = evaluated.nodes.find((n) => n.id === 'TEST-301').signatures.at(-1);
  assert.equal(sig.signerAccountId, 'acc-vv-lead');
  assert.match(sig.meaning, /Re-verified TEST-301 against REQ-101@/);

  const actions = raw.auditLedger.map((e) => e.action);
  assert.equal(actions.filter((a) => a === 'SUSPECT_CLEARED').length, 4);
  assert.equal(actions.at(-1), 'BASELINE_PROMOTED');
  assert.equal(raw.auditLedger.find((e) => e.action === 'SUSPECT_CLEARED').actorAccountId, 'acc-vv-lead');
  assert.equal(evaluated.ledgerIntegrity.valid, true);
});

test('a changed requirement with no downstream items can be approved directly', () => {
  const raw = createDefaultWorkspaceGraph('MED');
  raw.edges = raw.edges.filter((e) => e.from !== 'REQ-103');
  const changed = mutateRequirement(raw, 'REQ-103', 'Session tokens MUST expire after 10 minutes of inactivity.');
  const approved = reverifyNode(changed, 'REQ-103', 'Change board record CCB-77', SIGNER);
  const req = evaluateGraph(approved).nodes.find((n) => n.id === 'REQ-103');
  assert.equal(req.baselineHash, req.currentHash);
  assert.equal(approved.auditLedger.at(-1).action, 'SPEC_CHANGE_APPROVED');
});

test('inspectComplianceTarget blocks code changes on SUSPECT items and gives remediation', () => {
  const evaluated = evaluateGraph(mutateRequirement(createDefaultWorkspaceGraph('MED'), 'REQ-101'));
  const report = inspectComplianceTarget(evaluated, 'test-301');
  assert.equal(report.found, true);
  assert.equal(report.codeChangeBlocked, true);
  assert.equal(report.node.status, 'SUSPECT');
  assert.deepEqual(report.upstream.map((u) => u.key), ['MED-201']);
  assert.ok(report.remediation.length >= 1);

  const unknown = inspectComplianceTarget(evaluated, 'UNKNOWN-999');
  assert.equal(unknown.found, false);
  assert.match(unknown.message, /not traced/);
});

test('diffStatuses reports newly SUSPECT and newly cleared items', () => {
  const base = createDefaultWorkspaceGraph('MED');
  const drifted = mutateRequirement(base, 'REQ-101');
  const d1 = diffStatuses(evaluateGraph(base), evaluateGraph(drifted));
  assert.deepEqual(d1.newlySuspect.map((n) => n.id).sort(), ['MED-201', 'MED-202', 'TEST-301', 'TEST-302']);
  const cleared = reverifyNode(drifted, 'TEST-301', 'CI run #4821', SIGNER);
  const d2 = diffStatuses(evaluateGraph(drifted), evaluateGraph(cleared));
  assert.deepEqual(d2.cleared.map((n) => n.id), ['TEST-301']);
  assert.equal(d2.newlySuspect.length, 0);
});

test('evaluateGraph does not mutate its input', () => {
  const raw = mutateRequirement(createDefaultWorkspaceGraph('MED'), 'REQ-101');
  const snapshot = JSON.stringify(raw);
  evaluateGraph(raw);
  evaluateGraph(clone(raw));
  assert.equal(JSON.stringify(raw), snapshot);
});

test('orphaned items are warnings, not release blockers', () => {
  const raw = createDefaultWorkspaceGraph('MED');
  raw.edges = raw.edges.filter((e) => e.from !== 'REQ-103');
  raw.nodes = raw.nodes.filter((n) => n.id !== 'REQ-103');
  const evaluated = evaluateGraph(raw);
  assert.equal(status(evaluated, 'MED-204'), 'ORPHANED');
  assert.equal(evaluated.releaseGate.decision, 'APPROVED');
  assert.equal(evaluated.releaseGate.warnings[0].key, 'MED-204');
});
