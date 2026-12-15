'use strict';

const Resolver = require('@forge/resolver');
const {
  evaluateGraph,
  mutateRequirement,
  reverifyNode,
  inspectComplianceTarget,
} = require('./engine/taintEngine');
const { loadGraph, saveGraph, resetGraph } = require('./services/storage');
const { syncLiveTeamworkGraph } = require('./services/teamworkGraph');

const resolver = new Resolver();

function resolveProjectKey(req) {
  return (
    req?.payload?.projectKey ||
    req?.context?.extension?.project?.key ||
    'MED'
  );
}

resolver.define('getGraphState', async (req) => {
  const projectKey = resolveProjectKey(req);
  const raw = await loadGraph(projectKey);
  const evaluated = evaluateGraph(raw);
  const issueKey = req?.context?.extension?.issue?.key || null;

  return {
    ...evaluated,
    activeContext: {
      projectKey,
      issueKey,
      moduleKey: req?.context?.moduleKey || 'suspectlink-war-room',
    },
    activeIssueInspection: issueKey
      ? inspectComplianceTarget(evaluated, issueKey)
      : null,
  };
});

resolver.define('simulateSpecDrift', async (req) => {
  const projectKey = resolveProjectKey(req);
  const requirementId = req?.payload?.requirementId || 'REQ-101';
  const newText = req?.payload?.newText || null;
  const raw = await loadGraph(projectKey);
  const mutated = mutateRequirement(
    raw,
    requirementId,
    newText,
    req?.context?.accountId ? `User ${req.context.accountId}` : 'Confluence Spec Edit (Demo Trigger)'
  );
  await saveGraph(projectKey, mutated);
  return evaluateGraph(mutated);
});

resolver.define('clearSuspectNode', async (req) => {
  const projectKey = resolveProjectKey(req);
  const { nodeId, verificationEvidence } = req?.payload || {};
  const raw = await loadGraph(projectKey);
  const updated = reverifyNode(
    raw,
    nodeId,
    verificationEvidence,
    req?.context?.accountId ? `Engineer ${req.context.accountId}` : 'V&V Lead'
  );
  await saveGraph(projectKey, updated);
  return evaluateGraph(updated);
});

resolver.define('resetBaseline', async (req) => {
  const projectKey = resolveProjectKey(req);
  const fresh = await resetGraph(projectKey);
  return evaluateGraph(fresh);
});

resolver.define('syncLiveAtlassianGraph', async (req) => {
  const projectKey = resolveProjectKey(req);
  const raw = await loadGraph(projectKey);
  const { graph, telemetry } = await syncLiveTeamworkGraph(raw, {
    projectKey,
    accountId: req?.context?.accountId,
  });
  await saveGraph(projectKey, graph);
  return {
    ...evaluateGraph(graph),
    syncTelemetry: telemetry,
  };
});

resolver.define('inspectNode', async (req) => {
  const projectKey = resolveProjectKey(req);
  const { targetKey } = req?.payload || {};
  const raw = await loadGraph(projectKey);
  const evaluated = evaluateGraph(raw);
  return inspectComplianceTarget(evaluated, targetKey);
});

resolver.define('generateAuditDossier', async (req) => {
  const projectKey = resolveProjectKey(req);
  const raw = await loadGraph(projectKey);
  const evaluated = evaluateGraph(raw);

  const lines = [
    `# SuspectLink Regulatory Traceability Dossier (${projectKey})`,
    `Generated: ${new Date().toISOString()}`,
    `Data Source: ${evaluated.dataSource}`,
    `Release Gate Decision: **${evaluated.releaseGate.decision}** (Compliance Score: ${evaluated.releaseGate.complianceScore}%)`,
    '',
    '## Blocking Compliance Receipts',
    ...(evaluated.releaseGate.blockingReceipts.length === 0
      ? ['- None. 100% of requirements and downstream verification tests match SHA-256 baselines.']
      : evaluated.releaseGate.blockingReceipts.map(
          (r) =>
            `- **${r.key}** [${r.status} | ${r.severity}] (${(r.clauses || []).join(', ') || 'General'}): ${r.reason}`
        )),
    '',
    '## Cryptographic Baseline Registry',
    ...evaluated.nodes
      .filter((n) => n.type === 'REQUIREMENT')
      .map(
        (n) =>
          `- **${n.key}** (${n.status}): baseline=\`${n.baselineHash.slice(0, 12)}\`, current=\`${n.currentHash.slice(0, 12)}\``
      ),
  ];

  return {
    title: `SuspectLink Audit Dossier — ${projectKey} — ${evaluated.releaseGate.decision}`,
    markdown: lines.join('\n'),
    releaseGate: evaluated.releaseGate,
  };
});

exports.handler = resolver.getDefinitions();
