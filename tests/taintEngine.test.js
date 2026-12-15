'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createDefaultWorkspaceGraph,
  evaluateGraph,
  mutateRequirement,
  reverifyNode,
  inspectComplianceTarget,
} = require('../src/engine/taintEngine');

const {
  checkComplianceImpact,
  getTraceabilityGaps,
  clearSuspectLink,
} = require('../src/actions');

const { resetGraph, saveGraph } = require('../src/services/storage');

test('Baseline graph detects UNVERIFIED coverage gap (REQ-103) and blocks release', () => {
  const raw = createDefaultWorkspaceGraph('MED');
  const evaluated = evaluateGraph(raw);

  const req103 = evaluated.nodes.find((n) => n.id === 'REQ-103');
  assert.equal(req103.status, 'UNVERIFIED');
  assert.equal(evaluated.releaseGate.unverifiedCount, 1);
  assert.equal(evaluated.releaseGate.suspectCount, 0);
  assert.equal(evaluated.releaseGate.decision, 'REFUSED');
});

test('Mutating REQ-101 propagates SUSPECT taint 2 hops downstream to stories and tests', () => {
  const raw = createDefaultWorkspaceGraph('MED');
  const mutated = mutateRequirement(raw, 'REQ-101');
  const evaluated = evaluateGraph(mutated);

  const req101 = evaluated.nodes.find((n) => n.id === 'REQ-101');
  const med201 = evaluated.nodes.find((n) => n.id === 'MED-201');
  const med202 = evaluated.nodes.find((n) => n.id === 'MED-202');
  const test301 = evaluated.nodes.find((n) => n.id === 'TEST-301');
  const test302 = evaluated.nodes.find((n) => n.id === 'TEST-302');
  const test303 = evaluated.nodes.find((n) => n.id === 'TEST-303');

  assert.equal(req101.status, 'DRIFTED');
  assert.equal(req101.textDelta.changed, true);
  assert.equal(med201.status, 'SUSPECT');
  assert.equal(med201.taintDepth, 1);
  assert.equal(med202.status, 'SUSPECT');
  assert.equal(test301.status, 'SUSPECT');
  assert.equal(test301.taintDepth, 2);
  assert.equal(test302.status, 'SUSPECT');
  assert.equal(test303.status, 'VERIFIED'); // Unrelated branch stays clean!
  assert.equal(evaluated.releaseGate.suspectCount, 4);
  assert.equal(evaluated.releaseGate.decision, 'REFUSED');
});

test('Adversarial tamper test: refuses clearing SUSPECT node with weak/empty evidence', () => {
  const raw = mutateRequirement(createDefaultWorkspaceGraph('MED'), 'REQ-101');
  assert.throws(
    () => reverifyNode(raw, 'TEST-301', 'ok'),
    /Verification evidence is required/
  );
});

test('Adversarial tamper test: refuses clearing parent REQ-101 while downstream tests remain SUSPECT', () => {
  const raw = mutateRequirement(createDefaultWorkspaceGraph('MED'), 'REQ-101');
  assert.throws(
    () => reverifyNode(raw, 'REQ-101', 'QA signed off manually without re-testing'),
    /downstream node\(s\).*still SUSPECT/
  );
});

test('Re-verifying all 4 downstream nodes auto-promotes REQ-101 cryptographic baseline', () => {
  let graph = mutateRequirement(createDefaultWorkspaceGraph('MED'), 'REQ-101');
  for (const nodeId of ['MED-201', 'MED-202', 'TEST-301', 'TEST-302']) {
    graph = reverifyNode(graph, nodeId, `CI Bench Run #501 verified ${nodeId} @ 150 mL/hr`);
  }

  const evaluated = evaluateGraph(graph);
  const req101 = evaluated.nodes.find((n) => n.id === 'REQ-101');
  const test301 = evaluated.nodes.find((n) => n.id === 'TEST-301');

  assert.equal(req101.status, 'VERIFIED');
  assert.equal(req101.baselineHash, req101.currentHash);
  assert.equal(test301.status, 'VERIFIED');
  assert.equal(evaluated.releaseGate.suspectCount, 0);
  assert.equal(evaluated.releaseGate.driftedCount, 0);
});

test('Rovo & MCP actions block tainted issues and clear them after valid evidence', async () => {
  const fresh = await resetGraph('MED');
  const mutated = mutateRequirement(fresh, 'REQ-101');
  await saveGraph('MED', mutated);

  const impact = await checkComplianceImpact({ issueKey: 'TEST-301', projectKey: 'MED' });
  assert.equal(impact.found, true);
  assert.equal(impact.codeChangeBlocked, true);
  assert.equal(impact.node.status, 'SUSPECT');

  const gaps = await getTraceabilityGaps({ projectKey: 'MED' });
  assert.equal(gaps.suspectArtifacts.length, 4);
  assert.equal(gaps.releaseGate.decision, 'REFUSED');

  const cleared = await clearSuspectLink({
    projectKey: 'MED',
    nodeId: 'TEST-301',
    verificationEvidence: 'HiL Oscilloscope Run #998 passed @ 150 mL/hr',
  });
  assert.equal(cleared.ok, true);

  const afterImpact = await checkComplianceImpact({ issueKey: 'TEST-301', projectKey: 'MED' });
  assert.equal(afterImpact.codeChangeBlocked, false);
  assert.equal(afterImpact.node.status, 'VERIFIED');
});

test('Inspecting unknown key returns structured not-found response without crashing', () => {
  const evaluated = evaluateGraph(createDefaultWorkspaceGraph('MED'));
  const res = inspectComplianceTarget(evaluated, 'UNKNOWN-999');
  assert.equal(res.found, false);
  assert.match(res.message, /No compliance node matched/);
});
