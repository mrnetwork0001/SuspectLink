'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  extractRequirements,
  extractClauses,
  applySpecSnapshot,
  createEmptyGraph,
  createDefaultWorkspaceGraph,
  evaluateGraph,
  reverifyNode,
  verifyLedger,
} = require('../src/engine/taintEngine');

const SIGNER = { accountId: 'acc-1', via: 'test' };

test('extracts paragraph, list and table requirements with optional severity', () => {
  const html = [
    '<h1>Pump SRS</h1>',
    '<p>REQ-101: Flow MUST NOT exceed 120 mL/hr.</p>',
    '<ul><li>SRS-7 [CRITICAL] — Occlusion cutoff MUST trigger within 500&nbsp;ms.</li></ul>',
    '<table><tbody><tr><th>ID</th><th>Severity</th><th>Text</th></tr>',
    '<tr><td><strong>HAZ-3</strong></td><td>LOW</td><td>Alarm volume MUST be &ge; 65 dB.</td></tr></tbody></table>',
  ].join('');
  const { requirements, warnings } = extractRequirements(html);
  assert.deepEqual(
    requirements.map((r) => [r.id, r.severity, r.text]),
    [
      ['REQ-101', 'HIGH', 'Flow MUST NOT exceed 120 mL/hr.'],
      ['SRS-7', 'CRITICAL', 'Occlusion cutoff MUST trigger within 500 ms.'],
      ['HAZ-3', 'LOW', 'Alarm volume MUST be ≥ 65 dB.'],
    ]
  );
  assert.equal(warnings.length, 0);
});

test('ignores IDs mentioned mid-sentence, bare headings and code blocks; warns on duplicates', () => {
  const html = [
    '<p>See REQ-200 for background.</p>',
    '<h2>REQ-201</h2>',
    '<ac:structured-macro ac:name="code"><ac:plain-text-body><![CDATA[REQ-202: not a requirement]]></ac:plain-text-body></ac:structured-macro>',
    '<p>req-203: lower-case IDs are normalised.</p>',
    '<p>REQ-203: second definition is ignored.</p>',
  ].join('');
  const { requirements, warnings } = extractRequirements(html);
  assert.deepEqual(requirements.map((r) => r.id), ['REQ-203']);
  assert.equal(requirements[0].text, 'lower-case IDs are normalised.');
  assert.match(warnings[0], /defined more than once/);
});

test('extracts regulatory clause references', () => {
  assert.deepEqual(
    extractClauses('Per IEC 62304 §5.5.3, ISO 26262-6, 21 CFR 820.30(g), 21 CFR Part 11 and SOC2 CC8.1.'),
    ['IEC 62304 §5.5.3', 'ISO 26262-6', '21 CFR 820.30(g)', '21 CFR Part 11', 'SOC2 CC8.1']
  );
});

const page = (version) => ({ id: '42', title: 'Pump SRS', version, webui: '/spaces/ENG/pages/42' });

test('first snapshot imports and baselines requirements', () => {
  const { graph, changes } = applySpecSnapshot(createEmptyGraph('P'), page(1), [
    { id: 'REQ-1', text: 'The pump MUST stop within 500 ms.', severity: 'CRITICAL' },
  ]);
  assert.deepEqual(changes.map((c) => c.kind), ['added']);
  const req = graph.nodes[0];
  assert.equal(req.source, 'confluence');
  assert.equal(req.baselineHash, req.currentHash);
  assert.equal(graph.specSources[0].pageId, '42');
  assert.equal(graph.auditLedger.at(-1).action, 'BASELINE_LOCKED');
});

test('an edited requirement drifts and taints the demo items traced to it', () => {
  const demo = createDefaultWorkspaceGraph('MED');
  const text = demo.nodes.find((n) => n.id === 'REQ-101').currentText;
  // Same text: the page takes ownership of REQ-101 without any drift.
  let { graph, changes } = applySpecSnapshot(demo, page(1), [{ id: 'REQ-101', text }]);
  assert.equal(changes.length, 0);
  assert.equal(graph.nodes.find((n) => n.id === 'REQ-101').source, 'confluence');

  ({ graph, changes } = applySpecSnapshot(graph, page(2), [{ id: 'REQ-101', text: text.replace('120', '150') }]));
  assert.equal(changes[0].kind, 'changed');
  const evaluated = evaluateGraph(graph);
  assert.equal(evaluated.nodes.find((n) => n.id === 'REQ-101').status, 'DRIFTED');
  assert.equal(evaluated.releaseGate.suspectCount, 4);
  assert.equal(graph.auditLedger.at(-1).action, 'SPEC_CHANGED');

  ({ graph, changes } = applySpecSnapshot(graph, page(3), [{ id: 'REQ-101', text }]));
  assert.equal(changes[0].backToBaseline, true);
  assert.equal(evaluateGraph(graph).releaseGate.suspectCount, 0);
  assert.equal(graph.auditLedger.at(-1).action, 'SPEC_REVERTED');
});

test('a removed requirement drifts; once its items are re-verified it is retired', () => {
  const demo = createDefaultWorkspaceGraph('MED');
  const r102 = demo.nodes.find((n) => n.id === 'REQ-102').currentText;
  let { graph } = applySpecSnapshot(demo, page(1), [{ id: 'REQ-102', text: r102 }]);
  let changes;
  ({ graph, changes } = applySpecSnapshot(graph, page(2), []));
  assert.equal(changes[0].kind, 'removed');
  let evaluated = evaluateGraph(graph);
  assert.equal(evaluated.nodes.find((n) => n.id === 'REQ-102').status, 'DRIFTED');
  assert.match(evaluated.nodes.find((n) => n.id === 'REQ-102').taintReasons[0], /deleted from spec/);
  assert.deepEqual(evaluated.nodes.filter((n) => n.status === 'SUSPECT').map((n) => n.id).sort(), ['MED-203', 'TEST-303']);

  graph = reverifyNode(graph, 'MED-203', 'Decommission ticket MED-999', SIGNER);
  graph = reverifyNode(graph, 'TEST-303', 'Decommission ticket MED-999', SIGNER);
  evaluated = evaluateGraph(graph);
  assert.equal(evaluated.nodes.find((n) => n.id === 'REQ-102').status, 'RETIRED');
  assert.ok(verifyLedger(graph).valid);
});

test('the same requirement ID on a second page is reported as a conflict', () => {
  let { graph } = applySpecSnapshot(createEmptyGraph('P'), page(1), [{ id: 'REQ-1', text: 'Owner page text here.' }]);
  const other = { id: '43', title: 'Other', version: 1 };
  const result = applySpecSnapshot(graph, other, [{ id: 'REQ-1', text: 'Different text on another page.' }]);
  assert.deepEqual(result.changes.map((c) => c.kind), ['conflict']);
  assert.equal(result.graph.nodes.find((n) => n.id === 'REQ-1').currentText, 'Owner page text here.');
});

test('titles derived from requirement text follow edits; curated titles do not', () => {
  let { graph } = applySpecSnapshot(createEmptyGraph('P'), page(1), [{ id: 'REQ-1', text: 'Flow MUST NOT exceed 120 mL/hr.' }]);
  ({ graph } = applySpecSnapshot(graph, page(2), [{ id: 'REQ-1', text: 'Flow MUST NOT exceed 150 mL/hr.' }]));
  assert.equal(graph.nodes[0].title, 'Flow MUST NOT exceed 150 mL/hr.');

  const demo = createDefaultWorkspaceGraph('MED');
  const curated = demo.nodes.find((n) => n.id === 'REQ-101').title;
  ({ graph } = applySpecSnapshot(demo, page(1), [{ id: 'REQ-101', text: 'Completely new text for the pump.' }]));
  assert.equal(graph.nodes.find((n) => n.id === 'REQ-101').title, curated);
});

test('reads table rows whose cells are wrapped in paragraphs (Confluence editor save)', () => {
  // After a page is edited in the Confluence editor, every cell is wrapped in <p> tags.
  const html =
    '<p>Intro: REQ-999 is mentioned mid-sentence and ignored.</p>' +
    '<table><tbody>' +
    '<tr><th><p>ID</p></th><th><p>Severity</p></th><th><p>Requirement</p></th></tr>' +
    '<tr><td><p><strong>REQ-101</strong></p></td><td><p>CRITICAL</p></td><td><p>Maximum flow MUST NOT exceed 150 mL/hr (IEC 62304 §5.5.3).</p></td></tr>' +
    '<tr><td><p>REQ-102</p></td><td><p>HIGH</p></td><td><p>Logs MUST be signed.</p></td></tr>' +
    '</tbody></table><p>REQ-104: The system MUST log out.</p>';
  const { requirements } = extractRequirements(html);
  assert.deepEqual(
    requirements.map((r) => [r.id, r.severity, r.text]),
    [
      ['REQ-101', 'CRITICAL', 'Maximum flow MUST NOT exceed 150 mL/hr (IEC 62304 §5.5.3).'],
      ['REQ-102', 'HIGH', 'Logs MUST be signed.'],
      ['REQ-104', 'HIGH', 'The system MUST log out.'],
    ]
  );
  assert.deepEqual(requirements[0].clauses, ['IEC 62304 §5.5.3']);
});
