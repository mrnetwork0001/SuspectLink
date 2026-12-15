'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  appendLedger,
  verifyLedger,
  createEmptyGraph,
  createDefaultWorkspaceGraph,
  evaluateGraph,
  LEDGER_MAX_ENTRIES,
  GENESIS_HASH,
} = require('../src/engine/taintEngine');

function ledgerOf(n) {
  const g = createEmptyGraph('L');
  for (let i = 0; i < n; i += 1) {
    appendLedger(g, { action: 'TEST', actor: 'tester', detail: `entry ${i}`, timestamp: `2026-12-01T00:00:${String(i % 60).padStart(2, '0')}Z` });
  }
  return g;
}

test('entries chain from the genesis hash and verify', () => {
  const g = ledgerOf(5);
  assert.equal(g.auditLedger[0].prevHash, GENESIS_HASH);
  assert.equal(g.auditLedger[1].prevHash, g.auditLedger[0].entryHash);
  const v = verifyLedger(g);
  assert.equal(v.valid, true);
  assert.equal(v.headHash, g.auditLedger[4].entryHash);
  assert.equal(v.headSeq, 5);
});

test('editing an entry breaks the chain at that entry', () => {
  const g = ledgerOf(5);
  g.auditLedger[2].detail = 'rewritten history';
  const v = verifyLedger(g);
  assert.equal(v.valid, false);
  assert.equal(v.brokenAt.seq, 3);
  assert.match(v.brokenAt.reason, /does not match its hash/);
});

test('re-hashing an edited entry is still detected by the next link', () => {
  const g = ledgerOf(5);
  const { createHash } = require('crypto');
  const e = g.auditLedger[2];
  e.detail = 'rewritten history';
  e.entryHash = createHash('sha256')
    .update(JSON.stringify([e.seq, e.timestamp, e.action, e.actor, e.actorAccountId, e.nodeId, e.detail, e.prevHash]))
    .digest('hex');
  const v = verifyLedger(g);
  assert.equal(v.valid, false);
  assert.equal(v.brokenAt.seq, 4);
  assert.match(v.brokenAt.reason, /previous-hash link/);
});

test('deleting an entry is detected as a sequence gap', () => {
  const g = ledgerOf(5);
  g.auditLedger.splice(1, 1);
  const v = verifyLedger(g);
  assert.equal(v.valid, false);
  assert.match(v.brokenAt.reason, /sequence gap/);
});

test('trimming keeps an anchor so the retained chain still verifies', () => {
  const g = ledgerOf(LEDGER_MAX_ENTRIES + 25);
  assert.equal(g.auditLedger.length, LEDGER_MAX_ENTRIES);
  assert.equal(g.ledgerAnchor.seq, 25);
  assert.equal(verifyLedger(g).valid, true);
});

test('a tampered ledger refuses the release even when traceability is clean', () => {
  const g = createDefaultWorkspaceGraph('MED');
  g.edges.push({ from: 'REQ-103', to: 'TEST-303', relation: 'VERIFIED_BY', source: 'demo' });
  g.nodes.find((n) => n.id === 'TEST-303').verifiedParentHashes['REQ-103'] = g.nodes.find((n) => n.id === 'REQ-103').baselineHash;
  assert.equal(evaluateGraph(g).releaseGate.decision, 'APPROVED');

  g.auditLedger[0].actor = 'someone else';
  const evaluated = evaluateGraph(g);
  assert.equal(evaluated.releaseGate.decision, 'REFUSED');
  assert.equal(evaluated.releaseGate.blockingReceipts[0].status, 'TAMPERED');
  assert.match(evaluated.releaseGate.summary, /audit ledger integrity broken/);
});
