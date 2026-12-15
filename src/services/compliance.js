'use strict';

/**
 * Operations shared by the Custom UI resolvers, the Rovo actions and the MCP tools, so every
 * surface gives the same answer for the same question.
 */

const {
  evaluateGraph,
  reverifyNode,
  inspectComplianceTarget,
  diffStatuses,
  mutateRequirement,
  short,
} = require('../engine/taintEngine');
const { loadGraph, saveGraph, listProjects, assertProjectKey } = require('./storage');
const { notifyTransitions } = require('./jira');

/**
 * Work out which project a request is about.
 * Order: explicit projectKey → Jira context → project derived from a Jira issue key that is traced
 * in a registered project → the only registered project.
 */
async function resolveProjectKey({ projectKey, contextProjectKey, targetKey } = {}) {
  if (projectKey) return assertProjectKey(projectKey);
  if (contextProjectKey) return assertProjectKey(contextProjectKey);
  const projects = await listProjects();
  if (targetKey) {
    const wanted = String(targetKey).trim().toUpperCase();
    for (const p of projects) {
      const g = await loadGraph(p, { createIfMissing: false });
      if (g?.nodes.some((n) => n.id.toUpperCase() === wanted || String(n.key).toUpperCase() === wanted)) return p;
    }
    const prefix = wanted.match(/^([A-Z][A-Z0-9_]*)-\d+$/)?.[1];
    if (prefix && !/^(REQ|SRS|SYS|SWR|HAZ|SR|TEST)$/.test(prefix) && projects.includes(prefix)) return prefix;
  }
  if (projects.length === 1) return projects[0];
  if (!projects.length) {
    throw new Error('SuspectLink has no projects yet. Open "SuspectLink Traceability" in a Jira project first.');
  }
  throw new Error(`Several projects are tracked (${projects.join(', ')}). Say which projectKey to use.`);
}

async function impactReport(projectKey, targetKey) {
  const evaluated = evaluateGraph(await loadGraph(projectKey));
  return {
    projectKey,
    dataSource: evaluated.dataSource,
    releaseGateDecision: evaluated.releaseGate.decision,
    complianceScore: evaluated.releaseGate.complianceScore,
    ledgerIntact: evaluated.ledgerIntegrity.valid,
    ...inspectComplianceTarget(evaluated, targetKey),
  };
}

async function gapsReport(projectKey) {
  const evaluated = evaluateGraph(await loadGraph(projectKey));
  const pick = (status) => evaluated.nodes.filter((n) => n.status === status);
  return {
    projectKey,
    dataSource: evaluated.dataSource,
    releaseGate: {
      decision: evaluated.releaseGate.decision,
      summary: evaluated.releaseGate.summary,
      complianceScore: evaluated.releaseGate.complianceScore,
      blockingReceipts: evaluated.releaseGate.blockingReceipts,
    },
    driftedRequirements: pick('DRIFTED').map((n) => ({
      key: n.key,
      title: n.title,
      source: n.sourcePageTitle ? `Confluence "${n.sourcePageTitle}" v${n.sourcePageVersion}` : n.source,
      baselineHash: short(n.baselineHash, 12),
      currentHash: short(n.currentHash, 12),
      clauses: n.clauses,
      before: n.textDelta?.before,
      after: n.textDelta?.after,
    })),
    suspectArtifacts: pick('SUSPECT').map((n) => ({
      key: n.key,
      type: n.type,
      title: n.title,
      owner: n.owner,
      taintSources: n.taintSources,
      taintDepth: n.taintDepth,
      clauses: n.clauses,
      reason: n.taintReasons[0],
    })),
    unverifiedRequirements: pick('UNVERIFIED').map((n) => ({
      key: n.key,
      title: n.title,
      severity: n.severity,
      clauses: n.clauses,
      reason: n.taintReasons[0],
    })),
    orphanedItems: pick('ORPHANED').map((n) => ({ key: n.key, type: n.type, title: n.title })),
  };
}

async function auditTrailReport(projectKey) {
  const raw = await loadGraph(projectKey);
  const evaluated = evaluateGraph(raw);
  return {
    projectKey,
    integrity: evaluated.ledgerIntegrity,
    recentEntries: (raw.auditLedger || [])
      .slice(-15)
      .reverse()
      .map((e) => ({ id: e.id, timestamp: e.timestamp, action: e.action, actor: e.actor, nodeId: e.nodeId, detail: e.detail })),
  };
}

async function notifySafely(notifyClient, transitions, evaluated) {
  if (!notifyClient) return { commented: [], errors: [] };
  try {
    return await notifyTransitions(notifyClient, transitions, evaluated);
  } catch (err) {
    return { commented: [], errors: [err.message] };
  }
}

/** Sign a re-verification, persist it and tell Jira. */
async function clearSuspect(projectKey, nodeId, evidence, signer, { notifyClient } = {}) {
  const raw = await loadGraph(projectKey);
  const before = evaluateGraph(raw);
  const updated = reverifyNode(raw, nodeId, evidence, signer);
  await saveGraph(projectKey, updated);
  const after = evaluateGraph(updated);
  const notifications = await notifySafely(notifyClient, diffStatuses(before, after), after);
  return { evaluated: after, notifications };
}

async function simulateDrift(projectKey, requirementId, newText, actor, { notifyClient } = {}) {
  const raw = await loadGraph(projectKey);
  const before = evaluateGraph(raw);
  const mutated = mutateRequirement(raw, requirementId, newText, actor);
  await saveGraph(projectKey, mutated);
  const after = evaluateGraph(mutated);
  const notifications = await notifySafely(notifyClient, diffStatuses(before, after), after);
  return { evaluated: after, notifications };
}

module.exports = {
  resolveProjectKey,
  impactReport,
  gapsReport,
  auditTrailReport,
  clearSuspect,
  simulateDrift,
  notifySafely,
};
