'use strict';

/**
 * Custom UI resolver shared by the Jira project page, the Jira issue panel and the Confluence
 * byline item. Every resolver returns { ok: true, data } or { ok: false, error } so the UI can show
 * the real error message (thrown errors lose their message on the way through the bridge).
 */

const Resolver = require('@forge/resolver').default;
const { evaluateGraph, inspectComplianceTarget, diffStatuses } = require('./engine/taintEngine');
const { loadGraph, resetGraph, getPageProjects, listProjects, assertProjectKey, hasGraph } = require('./services/storage');
const { forgeClient, route, jiraJson } = require('./services/atlassian');
const {
  parsePageId,
  syncSpecPage,
  unlinkSpecPage,
  createSampleSpecPage,
  publishDossierPage,
} = require('./services/confluence');
const { syncJiraTraceability, createDemoJiraIssues } = require('./services/jira');
const { fetchAssignedIssueIds, buildMyQueue } = require('./services/teamworkGraph');
const { buildDossier } = require('./services/dossier');
const { resolveProjectKey, impactReport, clearSuspect, simulateDrift, notifySafely } = require('./services/compliance');

const resolver = new Resolver();

function define(name, fn) {
  resolver.define(name, async (req) => {
    try {
      return { ok: true, data: await fn(req) };
    } catch (err) {
      console.error(`[suspectlink] ${name} failed:`, err);
      return { ok: false, error: err.message || String(err) };
    }
  });
}

function surface(req) {
  const ext = req?.context?.extension || {};
  if (ext.issue?.key) return 'issue';
  if (ext.content?.id || ext.type === 'confluence:contentBylineItem') return 'byline';
  return 'project';
}

async function projectKeyOf(req) {
  return resolveProjectKey({
    projectKey: req?.payload?.projectKey,
    contextProjectKey: req?.context?.extension?.project?.key,
  });
}

function accountIdOf(req) {
  const id = req?.context?.accountId;
  if (!id) throw new Error('No signed-in Atlassian user in this request.');
  return id;
}

async function signerOf(req, via) {
  const accountId = accountIdOf(req);
  let displayName = null;
  try {
    const me = await jiraJson(forgeClient('user'), route`/rest/api/3/myself`);
    displayName = me?.displayName || null;
  } catch (_err) {
    /* the account ID alone still identifies the signer */
  }
  return { accountId, displayName, via };
}

function viewModel(evaluated, req, extra = {}) {
  const issueKey = req?.context?.extension?.issue?.key || null;
  const ledger = evaluated.auditLedger || [];
  return {
    ...evaluated,
    auditLedger: ledger.slice(-80).reverse(),
    ledgerTotal: ledger.length,
    activeContext: {
      surface: surface(req),
      projectKey: evaluated.projectKey,
      issueKey,
      accountId: req?.context?.accountId || null,
    },
    // Demo nodes can share keys with real issues (MED-201); never present demo data as a real issue's status.
    activeIssueInspection:
      issueKey && !evaluated.nodes.some((n) => n.key === issueKey && n.source === 'demo')
        ? inspectComplianceTarget(evaluated, issueKey)
        : issueKey
          ? { found: false, query: issueKey }
          : null,
    ...extra,
  };
}

async function graphView(req, projectKey, extra) {
  return viewModel(evaluateGraph(await loadGraph(projectKey)), req, extra);
}

// --- Reading -----------------------------------------------------------------------------------

define('getGraphState', async (req) => {
  const projectKey = await projectKeyOf(req);
  // The issue panel appears on every issue of every project: it must not create a graph by being viewed.
  if (surface(req) === 'issue' && !(await hasGraph(projectKey))) {
    return {
      untrackedProject: true,
      activeContext: { surface: 'issue', projectKey, issueKey: req?.context?.extension?.issue?.key || null },
    };
  }
  return graphView(req, projectKey);
});

define('getMyQueue', async (req) => {
  const projectKey = await projectKeyOf(req);
  const evaluated = evaluateGraph(await loadGraph(projectKey));
  const accountId = req?.context?.accountId;
  const assigned = await fetchAssignedIssueIds(forgeClient('user'), accountId);
  return buildMyQueue(evaluated, accountId, assigned);
});

/** Exactly what the MCP tool / Rovo action returns, for the "MCP / IDE gate" tab. */
define('inspectNode', async (req) => {
  const projectKey = await projectKeyOf(req);
  return {
    mcpServer: 'suspectlink-mcp-server (rovo:mcp)',
    tool: 'check-compliance-impact',
    input: { issueKey: req?.payload?.targetKey, projectKey },
    output: { ok: true, tool: 'check-compliance-impact', ...(await impactReport(projectKey, req?.payload?.targetKey)) },
  };
});

/** Confluence byline: status of the requirements defined on the current page, per tracking project. */
define('getPageStatus', async (req) => {
  const pageId = String(req?.context?.extension?.content?.id || '');
  if (!pageId) throw new Error('No Confluence page in context.');
  const projects = await getPageProjects(pageId);
  const results = [];
  for (const projectKey of projects) {
    const raw = await loadGraph(projectKey, { createIfMissing: false });
    if (!raw) continue;
    const evaluated = evaluateGraph(raw);
    const source = (raw.specSources || []).find((s) => s.pageId === pageId);
    const requirements = evaluated.nodes
      .filter((n) => n.type === 'REQUIREMENT' && n.sourcePageId === pageId)
      .map((n) => {
        const downstream = evaluated.nodes.filter((d) => d.taintSources.includes(n.id));
        return {
          key: n.key,
          title: n.title,
          status: n.status,
          baselineHash: n.baselineHash.slice(0, 12),
          currentHash: n.currentHash.slice(0, 12),
          suspectDownstream: downstream.filter((d) => d.status === 'SUSPECT').map((d) => d.key),
          reason: n.taintReasons[0] || null,
        };
      });
    results.push({
      projectKey,
      releaseGate: evaluated.releaseGate.decision,
      lastSyncedVersion: source?.version ?? null,
      lastSyncedAt: source?.lastSyncedAt ?? null,
      requirements,
    });
  }
  return { pageId, tracked: results.length > 0, projects: results, knownProjects: await listProjects() };
});

// --- Spec sources -------------------------------------------------------------------------------

define('linkSpecPage', async (req) => {
  const projectKey = await projectKeyOf(req);
  const pageId = parsePageId(req?.payload?.page);
  const result = await syncSpecPage(forgeClient('user'), projectKey, pageId, {
    actor: 'Spec page linked',
    actorAccountId: req?.context?.accountId || null,
    link: true,
  });
  const notifications = await notifySafely(forgeClient('app'), result.transitions, result.evaluated);
  return {
    message: `Linked "${result.page.title}" v${result.page.version}: ${result.requirementCount} requirement(s) tracked.`,
    warnings: result.warnings,
    notifications,
    graph: viewModel(result.evaluated, req),
  };
});

/** Bind the Confluence page this byline is shown on to a project (from the Confluence side). */
define('linkCurrentPage', async (req) => {
  const pageId = String(req?.context?.extension?.content?.id || '');
  if (!pageId) throw new Error('No Confluence page in context.');
  // A project first linked from Confluence starts with the demo workspace, like the Jira page does.
  const projectKey = assertProjectKey(req?.payload?.projectKey);
  const result = await syncSpecPage(forgeClient('user'), projectKey, pageId, {
    actor: 'Spec page linked from Confluence',
    actorAccountId: req?.context?.accountId || null,
    link: true,
  });
  return { message: `Tracking ${result.requirementCount} requirement(s) for ${projectKey}.`, warnings: result.warnings };
});

define('unlinkSpecPage', async (req) => {
  const projectKey = await projectKeyOf(req);
  const evaluated = await unlinkSpecPage(projectKey, req?.payload?.pageId, {
    actor: 'Spec page unlinked',
    actorAccountId: req?.context?.accountId || null,
  });
  return { message: 'Spec page unlinked.', graph: viewModel(evaluated, req) };
});

define('createSampleSpecPage', async (req) => {
  const projectKey = await projectKeyOf(req);
  const result = await createSampleSpecPage(forgeClient('user'), projectKey, {
    actor: 'Sample spec created',
    actorAccountId: req?.context?.accountId || null,
  });
  return {
    message: `Created Confluence page "${result.created.title}" and linked ${result.requirementCount} requirement(s). Edit a requirement there and publish to see the cascade.`,
    page: result.created,
    graph: viewModel(result.evaluated, req),
  };
});

// --- Jira ---------------------------------------------------------------------------------------

/** Re-read every linked spec page and the Jira trace, then notify Jira of status changes. */
define('syncAll', async (req) => {
  const projectKey = await projectKeyOf(req);
  const user = forgeClient('user');
  const actorAccountId = req?.context?.accountId || null;
  const telemetry = { specPages: [], jira: null, notifications: null, errors: [] };
  const before = evaluateGraph(await loadGraph(projectKey));

  for (const source of before.specSources || []) {
    try {
      const r = await syncSpecPage(user, projectKey, source.pageId, { actor: 'Manual sync', actorAccountId });
      if (r) telemetry.specPages.push({ title: r.page.title, version: r.page.version, changes: r.changes.length });
    } catch (err) {
      telemetry.errors.push(`Confluence ${source.title}: ${err.message}`);
    }
  }
  try {
    const r = await syncJiraTraceability(user, projectKey, { actor: 'Manual sync', actorAccountId });
    telemetry.jira = r.summary;
  } catch (err) {
    telemetry.errors.push(`Jira: ${err.message}`);
  }

  const after = evaluateGraph(await loadGraph(projectKey));
  telemetry.notifications = await notifySafely(forgeClient('app'), diffStatuses(before, after), after);
  return { telemetry, graph: viewModel(after, req) };
});

define('createDemoJiraIssues', async (req) => {
  const projectKey = await projectKeyOf(req);
  const result = await createDemoJiraIssues(forgeClient('user'), projectKey, {
    actor: 'Demo issues created',
    actorAccountId: req?.context?.accountId || null,
  });
  return {
    message: `Created ${result.created.join(', ')} (${result.storyType}/${result.testType}${
      result.linkType ? `, linked with "${result.linkType}"` : ''
    }) and traced them.`,
    graph: viewModel(result.evaluated, req),
  };
});

// --- Verification -------------------------------------------------------------------------------

define('clearSuspectNode', async (req) => {
  const projectKey = await projectKeyOf(req);
  const { nodeId, verificationEvidence } = req?.payload || {};
  const signer = await signerOf(req, surface(req) === 'issue' ? 'Jira issue panel' : 'SuspectLink war room');
  const { evaluated, notifications } = await clearSuspect(projectKey, nodeId, verificationEvidence, signer, {
    notifyClient: forgeClient('app'),
  });
  return { notifications, graph: viewModel(evaluated, req) };
});

define('simulateSpecDrift', async (req) => {
  const projectKey = await projectKeyOf(req);
  const { evaluated, notifications } = await simulateDrift(
    projectKey,
    req?.payload?.requirementId || 'REQ-101',
    req?.payload?.newText || null,
    req?.context?.accountId ? `Demo drift by ${req.context.accountId}` : 'Demo drift simulator',
    { notifyClient: forgeClient('app') }
  );
  return { notifications, graph: viewModel(evaluated, req) };
});

define('resetWorkspace', async (req) => {
  const projectKey = await projectKeyOf(req);
  const fresh = await resetGraph(projectKey, {
    demo: req?.payload?.demo !== false,
    actor: 'Workspace reset',
    actorAccountId: req?.context?.accountId || null,
  });
  return { graph: viewModel(evaluateGraph(fresh), req) };
});

// --- Dossier ------------------------------------------------------------------------------------

define('generateAuditDossier', async (req) => {
  const projectKey = await projectKeyOf(req);
  const { storageHtml, ...rest } = buildDossier(evaluateGraph(await loadGraph(projectKey)), projectKey);
  return rest;
});

define('publishAuditDossier', async (req) => {
  const projectKey = await projectKeyOf(req);
  const dossier = buildDossier(evaluateGraph(await loadGraph(projectKey)), projectKey);
  const page = await publishDossierPage(forgeClient('user'), projectKey, dossier);
  return { message: `Published "${page.title}" to Confluence.`, page, ledgerHeadHash: dossier.ledgerHeadHash };
});

exports.handler = resolver.getDefinitions();
