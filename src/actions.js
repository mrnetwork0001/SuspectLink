'use strict';

const {
  evaluateGraph,
  reverifyNode,
  inspectComplianceTarget,
} = require('./engine/taintEngine');
const { loadGraph, saveGraph } = require('./services/storage');

/**
 * Rovo Agent & MCP Action: check-compliance-impact
 * Invoked by Rovo Studio Agents, Rovo Chat, or external IDE clients (Cursor / Claude Code) via rovo:mcp.
 */
exports.checkComplianceImpact = async (payload = {}, context = {}) => {
  const issueKey = payload.issueKey || context?.extension?.issue?.key || 'REQ-101';
  const projectKey =
    payload.projectKey ||
    (issueKey.includes('-') && !issueKey.startsWith('REQ-') && !issueKey.startsWith('TEST-')
      ? issueKey.split('-')[0]
      : 'MED');

  const raw = await loadGraph(projectKey);
  const evaluated = evaluateGraph(raw);
  const inspection = inspectComplianceTarget(evaluated, issueKey);

  return {
    tool: 'check-compliance-impact',
    projectKey,
    dataSource: evaluated.dataSource,
    releaseGateDecision: evaluated.releaseGate.decision,
    complianceScore: evaluated.releaseGate.complianceScore,
    ...inspection,
  };
};

/**
 * Rovo Agent & MCP Action: get-traceability-gaps
 * Returns all SUSPECT links, drifted requirements, unverified coverage gaps, and release verdict.
 */
exports.getTraceabilityGaps = async (payload = {}) => {
  const projectKey = payload.projectKey || 'MED';
  const raw = await loadGraph(projectKey);
  const evaluated = evaluateGraph(raw);

  return {
    tool: 'get-traceability-gaps',
    projectKey,
    dataSource: evaluated.dataSource,
    releaseGate: evaluated.releaseGate,
    driftedRequirements: evaluated.nodes
      .filter((n) => n.status === 'DRIFTED')
      .map((n) => ({
        key: n.key,
        title: n.title,
        baselineHash: n.baselineHash.slice(0, 12),
        currentHash: n.currentHash.slice(0, 12),
        clauses: n.clauses,
        textDelta: n.textDelta,
      })),
    suspectArtifacts: evaluated.nodes
      .filter((n) => n.status === 'SUSPECT')
      .map((n) => ({
        key: n.key,
        type: n.type,
        title: n.title,
        owner: n.owner,
        taintSources: n.taintSources,
        taintDepth: n.taintDepth,
        clauses: n.clauses,
      })),
    unverifiedRequirements: evaluated.nodes
      .filter((n) => n.status === 'UNVERIFIED')
      .map((n) => ({
        key: n.key,
        title: n.title,
        clauses: n.clauses,
        reason: n.taintReasons[0],
      })),
  };
};

/**
 * Rovo Agent & MCP Action: clear-suspect-link
 * Records engineer verification evidence and updates cryptographic baseline hashes.
 */
exports.clearSuspectLink = async (payload = {}, context = {}) => {
  const { nodeId, verificationEvidence, projectKey = 'MED' } = payload;
  if (!nodeId || !verificationEvidence) {
    return {
      ok: false,
      error: 'Both nodeId and verificationEvidence are required to clear a SUSPECT link.',
    };
  }

  try {
    const raw = await loadGraph(projectKey);
    const updated = reverifyNode(
      raw,
      nodeId,
      verificationEvidence,
      context?.accountId ? `Rovo/MCP User ${context.accountId}` : 'Rovo/MCP Verified Engineer'
    );
    await saveGraph(projectKey, updated);
    const evaluated = evaluateGraph(updated);

    return {
      ok: true,
      clearedNodeId: nodeId,
      verificationEvidence,
      releaseGate: evaluated.releaseGate,
    };
  } catch (err) {
    return {
      ok: false,
      error: err.message,
    };
  }
};
