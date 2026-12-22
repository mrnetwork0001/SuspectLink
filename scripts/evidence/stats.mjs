// Evidence: a deterministic, read-only run of the SuspectLink engine and services against the
// in-memory fake Jira/Confluence APIs (the same fakes the test suite uses). No network, no keys.
//
//   node scripts/evidence/stats.mjs            prints JSON
//   node scripts/evidence/stats.mjs > docs/evidence/stats.json
//
// Every number in the README's "Measured" table comes from this output.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
const { useMemoryStorage, resetGraph, loadGraph } = require('../../src/services/storage');
const { syncSpecPage } = require('../../src/services/confluence');
const { syncJiraTraceability, SUSPECT_LABEL } = require('../../src/services/jira');
const triggers = require('../../src/triggers');
const actions = require('../../src/actions');
const { verifyLedger, validateEvidence, evaluateGraph, createEmptyGraph, appendLedger } = require('../../src/engine/taintEngine');
const { fakeAtlassian, issue, link, specBody } = require('../../tests/helpers/fakeAtlassian');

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

const log = console.log.bind(console);
console.log = (...a) => console.error(...a); // keep stdout pure JSON (services log progress)
const out = { generatedAt: new Date().toISOString(), mode: 'deterministic local run against fake Atlassian APIs (no network)', metrics: {}, scenarios: [] };
const metric = (k, v) => { out.metrics[k] = v; };
const scenario = (name, pass, detail) => out.scenarios.push({ name, pass: !!pass, detail });

// ---------------------------------------------------------------- the full loop
{
  const client = setup();
  await resetGraph('PUMP', { demo: false });
  const linked = await syncSpecPage(client, 'PUMP', '777', { link: true, actor: 'evidence' });
  const traced = await syncJiraTraceability(client, 'PUMP');
  metric('requirementsLinked', linked.requirementCount);
  metric('jiraIssuesTraced', traced.summary.traced);
  metric('gateBeforeEdit', traced.evaluated.releaseGate.decision);
  metric('coverageGapBlocksRelease', traced.evaluated.releaseGate.decision === 'REFUSED' && traced.evaluated.nodes.find((n) => n.id === 'REQ-2').status === 'UNVERIFIED');

  // Edit one requirement in Confluence and publish.
  client.pages[777].body = specBody([['REQ-1', 'CRITICAL', REQ_1.replace('500 ms', '300 ms')], ['REQ-2', 'HIGH', REQ_2]]);
  client.pages[777].version = 5;
  const event = await triggers.onConfluencePageEvent({ eventType: 'avi:confluence:updated:page', atlassianId: 'editor-1', content: { id: '777' } });
  const r = event.results[0];
  metric('driftedAfterEdit', r.changes.includes('REQ-1:changed'));
  metric('newlySuspect', r.newlySuspect.sort());
  metric('jiraIssuesNotified', r.notified.sort());
  metric('suspectLabelApplied', client.issues.find((i) => i.key === 'PUMP-1').fields.labels.includes(SUSPECT_LABEL));
  scenario('spec edit turns exactly the old-text work SUSPECT', r.newlySuspect.length === 2 && r.notified.length === 2, r.newlySuspect);

  const g1 = evaluateGraph(await loadGraph('PUMP'));
  metric('unrelatedBranchAfterEdit', g1.nodes.find((n) => n.id === 'PUMP-3').status);
  scenario('unrelated branch stays VERIFIED', g1.nodes.find((n) => n.id === 'PUMP-3').status === 'VERIFIED', 'PUMP-3 traces to REQ-2, which did not change');
  metric('gateAfterEdit', g1.releaseGate.decision);

  const impact = await actions.checkComplianceImpact({ issueKey: 'PUMP-1' });
  metric('codeChangeBlockedForSuspectStory', impact.codeChangeBlocked);
  scenario('MCP / Rovo action blocks code changes on a SUSPECT story', impact.codeChangeBlocked === true, impact.verdict?.slice(0, 60));

  // Evidence rules.
  const weak = ['ok', 'looks fine', 'done', 'n/a', 'yes', 'tested'];
  const strong = ['HiL run #4821', 'https://ci.example.com/builds/1042', 'CI run #4821 green', 'Bench record VV-1042 passed', 'build 9f3a2c on main'];
  const weakRejected = weak.filter((e) => { try { validateEvidence(e); return false; } catch { return true; } }).length;
  const strongAccepted = strong.filter((e) => { try { validateEvidence(e); return true; } catch { return false; } }).length;
  metric('vagueEvidenceRejected', `${weakRejected} of ${weak.length}`);
  metric('lookupableEvidenceAccepted', `${strongAccepted} of ${strong.length}`);
  scenario('vague evidence is rejected, lookup-able evidence is accepted', weakRejected === weak.length && strongAccepted === strong.length, '');

  const anon = await actions.clearSuspectLink({ nodeId: 'PUMP-2', verificationEvidence: 'HiL run #812' });
  const vague = await actions.clearSuspectLink({ nodeId: 'PUMP-2', verificationEvidence: 'ok', context: { accountId: 'vv-lead' } });
  metric('anonymousClearRefused', anon.ok === false);
  metric('vagueClearRefused', vague.ok === false);
  scenario('clearing needs an identity and real evidence', anon.ok === false && vague.ok === false, anon.error?.slice(0, 50));

  for (const nodeId of ['PUMP-2', 'PUMP-1']) {
    await actions.clearSuspectLink({ nodeId, verificationEvidence: 'HiL run #812 at 300 ms', context: { accountId: 'vv-lead' } });
  }
  const g2 = evaluateGraph(await loadGraph('PUMP'));
  const req1 = g2.nodes.find((n) => n.id === 'REQ-1');
  const promoted = req1.baselineHash === req1.currentHash;
  const labelRemoved = !client.issues.find((i) => i.key === 'PUMP-1').fields.labels.includes(SUSPECT_LABEL);
  const reverifyComment = client.comments.some((c) => c.key === 'PUMP-1' && /re-verified/.test(JSON.stringify(c.body)));
  const trail = verifyLedger(g2);
  metric('baselinePromotedAfterAllCleared', promoted);
  metric('suspectLabelRemovedOnClear', labelRemoved);
  metric('reverifyCommentPosted', reverifyComment);
  metric('commentsPostedDuringLoop', client.comments.length);
  metric('ledgerEntriesAfterLoop', g2.auditLedger.length);
  metric('ledgerValidAfterLoop', trail.valid);
  metric('gateAfterReverify', g2.releaseGate.decision);
  scenario('signed re-verification promotes the new text and keeps the ledger intact', promoted && labelRemoved && reverifyComment && trail.valid, `${g2.auditLedger.length} ledger entries`);
}

// ---------------------------------------------------------------- whitespace is not drift
{
  useMemoryStorage();
  await resetGraph('W', { demo: false });
  const body = specBody([['REQ-1', 'HIGH', REQ_1]]);
  const client = fakeAtlassian({ pages: { 1: { title: 'Spec', version: 1, body } } });
  triggers.setClientFactory(() => client);
  await syncSpecPage(client, 'W', '1', { link: true, actor: 'evidence' });
  client.pages[1].body = body.replace('The pump', 'The  pump\n ').replace(' (IEC', '\u00a0(IEC');
  client.pages[1].version = 2;
  const ev = await triggers.onConfluencePageEvent({ content: { id: '1' } });
  const g = evaluateGraph(await loadGraph('W'));
  const n1 = g.nodes.find((n) => n.id === 'REQ-1');
  const noDrift = ev.results[0].changes.length === 0 && n1.baselineHash === n1.currentHash;
  metric('whitespaceEditIsNotDrift', noDrift);
  scenario('re-wrapping or non-breaking spaces are not drift', noDrift, 'SHA-256 is computed after whitespace normalisation');
}

// ---------------------------------------------------------------- tamper detection
{
  const mk = () => { const g = createEmptyGraph('T'); for (let i = 0; i < 5; i += 1) appendLedger(g, { action: 'TEST', actor: 'a', detail: `entry ${i}`, timestamp: `2026-12-01T00:00:0${i}Z` }); return g; };
  const cases = {
    'edit a past entry': (g) => { g.auditLedger[2].detail = 'rewritten'; },
    'edit and re-hash the entry': (g) => { const e = g.auditLedger[2]; e.detail = 'rewritten'; e.entryHash = createHash('sha256').update(JSON.stringify([e.seq, e.timestamp, e.action, e.actor, e.actorAccountId, e.nodeId, e.detail, e.prevHash])).digest('hex'); },
    'delete an entry': (g) => { g.auditLedger.splice(1, 1); },
    'change the actor': (g) => { g.auditLedger[0].actor = 'someone else'; },
    'break the first link': (g) => { g.auditLedger[0].prevHash = 'f'.repeat(64); },
  };
  let detected = 0;
  for (const [name, mutate] of Object.entries(cases)) {
    const g = mk(); mutate(g);
    const v = verifyLedger(g);
    if (!v.valid) detected += 1;
    scenario(`ledger tamper detected: ${name}`, !v.valid, v.brokenAt ? `broken at seq ${v.brokenAt.seq}: ${v.brokenAt.reason}` : 'not detected');
  }
  metric('tamperCasesDetected', `${detected} of ${Object.keys(cases).length}`);
  const intact = mk();
  scenario('untouched ledger verifies', verifyLedger(intact).valid, `head seq ${verifyLedger(intact).headSeq}`);
}

out.scenariosPassed = out.scenarios.filter((s) => s.pass).length;
out.scenariosTotal = out.scenarios.length;
log(JSON.stringify(out, null, 2));
process.exit(out.scenariosPassed === out.scenariosTotal ? 0 : 1);
