'use strict';

/**
 * Rovo actions. The same four actions back the Rovo agent, the rovo:skill and the rovo:mcp server
 * (Cursor, Claude Code and other MCP clients). Every action returns an object, never throws, and
 * reports errors as { ok: false, error } so the agent can explain them.
 */

const { forgeClient } = require('./services/atlassian');
const {
  resolveProjectKey,
  impactReport,
  gapsReport,
  auditTrailReport,
  clearSuspect,
} = require('./services/compliance');

/** Action payloads carry the inputs plus a `context`; some runtimes also pass a second context argument. */
function invocation(payload = {}, context = {}) {
  const pc = payload.context || {};
  return {
    accountId: context?.principal?.accountId || pc.accountId || pc.principal?.accountId || context?.accountId || null,
    contextProjectKey: pc.jira?.projectKey || pc.jira?.project?.key || context?.extension?.project?.key || null,
    contextIssueKey: pc.jira?.issueKey || pc.jira?.issue?.key || context?.extension?.issue?.key || null,
  };
}

function safe(tool, fn) {
  return async (payload = {}, context = {}) => {
    try {
      return { ok: true, tool, ...(await fn(payload || {}, invocation(payload, context))) };
    } catch (err) {
      return { ok: false, tool, error: err.message };
    }
  };
}

let notifyClientFactory = () => forgeClient('app');
/** Tests replace the Jira notification client (null disables notifications). */
function setNotifyClientFactory(factory) {
  notifyClientFactory = factory;
}

exports.checkComplianceImpact = safe('check-compliance-impact', async (payload, inv) => {
  const target = payload.issueKey || inv.contextIssueKey;
  if (!target) throw new Error('Give an issueKey (Jira issue key or requirement ID such as REQ-101).');
  const projectKey = await resolveProjectKey({
    projectKey: payload.projectKey,
    contextProjectKey: inv.contextProjectKey,
    targetKey: target,
  });
  return impactReport(projectKey, target);
});

exports.getTraceabilityGaps = safe('get-traceability-gaps', async (payload, inv) => {
  const projectKey = await resolveProjectKey({ projectKey: payload.projectKey, contextProjectKey: inv.contextProjectKey });
  return gapsReport(projectKey);
});

exports.verifyAuditTrail = safe('verify-audit-trail', async (payload, inv) => {
  const projectKey = await resolveProjectKey({ projectKey: payload.projectKey, contextProjectKey: inv.contextProjectKey });
  return auditTrailReport(projectKey);
});

exports.clearSuspectLink = safe('clear-suspect-link', async (payload, inv) => {
  const { nodeId, verificationEvidence } = payload;
  if (!nodeId || !verificationEvidence) {
    throw new Error('Both nodeId and verificationEvidence are required to clear a SUSPECT link.');
  }
  if (!inv.accountId) {
    throw new Error('Clearing a SUSPECT link must be done by a signed-in Atlassian user; no user identity was provided.');
  }
  const projectKey = await resolveProjectKey({
    projectKey: payload.projectKey,
    contextProjectKey: inv.contextProjectKey,
    targetKey: nodeId,
  });
  const { evaluated, notifications } = await clearSuspect(
    projectKey,
    nodeId,
    verificationEvidence,
    { accountId: inv.accountId, via: 'Rovo / MCP' },
    { notifyClient: notifyClientFactory() }
  );
  return {
    projectKey,
    clearedNodeId: nodeId,
    verificationEvidence,
    signedBy: inv.accountId,
    releaseGate: {
      decision: evaluated.releaseGate.decision,
      summary: evaluated.releaseGate.summary,
      suspectCount: evaluated.releaseGate.suspectCount,
    },
    jiraNotified: notifications.commented,
  };
});

exports.setNotifyClientFactory = setNotifyClientFactory;
exports._invocation = invocation;
