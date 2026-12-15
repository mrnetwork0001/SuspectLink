'use strict';

const {
  isRequirementId,
  lockNewTraceBaselines,
  appendLedger,
  evaluateGraph,
  diffStatuses,
  clone,
} = require('../engine/taintEngine');
const { loadGraph, saveGraph, assertProjectKey } = require('./storage');
const { route, jiraJson } = require('./atlassian');

/**
 * Jira traceability convention (documented in the README and shown in the app):
 *   - An issue with a label equal to a requirement ID (e.g. REQ-101) implements that requirement.
 *   - An issue whose type name contains "Test", or that has the label `verification-test`, is a TEST.
 *     A test labelled REQ-101 verifies REQ-101 directly.
 *   - A test linked (any link type) to a traced story verifies that story.
 */

const SUSPECT_LABEL = 'suspectlink-suspect';
const TEST_LABEL = 'verification-test';
const SEARCH_FIELDS = ['summary', 'status', 'assignee', 'issuetype', 'labels', 'issuelinks', 'priority'];
const MAX_PAGES = 5;

const PRIORITY_TO_SEVERITY = {
  blocker: 'CRITICAL',
  highest: 'CRITICAL',
  critical: 'HIGH',
  high: 'HIGH',
  medium: 'MEDIUM',
  low: 'LOW',
  lowest: 'LOW',
  minor: 'LOW',
  trivial: 'LOW',
};

function isTestType(issueTypeName, labels = []) {
  return /test/i.test(issueTypeName || '') || labels.some((l) => String(l).toLowerCase() === TEST_LABEL);
}

function toNode(issue, type) {
  const f = issue.fields || {};
  return {
    id: issue.key,
    key: issue.key,
    type,
    title: f.summary || issue.key,
    severity: PRIORITY_TO_SEVERITY[String(f.priority?.name || '').toLowerCase()] || 'MEDIUM',
    owner: f.assignee?.displayName || 'Unassigned',
    assigneeAccountId: f.assignee?.accountId || null,
    jiraStatus: f.status?.name || null,
    jiraIssueId: issue.id ? String(issue.id) : null,
    issueType: f.issuetype?.name || null,
    source: 'jira',
    product: type === 'TEST' ? 'Jira test' : 'Jira',
  };
}

/**
 * Pure mapping from Jira search results to trace nodes and edges.
 * Returns { nodes, edges, referencedRequirementIds }.
 */
function buildJiraTrace(issues) {
  const byKey = new Map(issues.map((i) => [i.key, i]));
  const nodes = new Map();
  const edges = [];
  const edgeKeys = new Set();
  const referenced = new Set();

  const addEdge = (from, to, relation) => {
    const k = `${from}>${to}`;
    if (edgeKeys.has(k)) return;
    edgeKeys.add(k);
    edges.push({ from, to, relation, source: 'jira' });
  };

  for (const issue of issues) {
    const labels = issue.fields?.labels || [];
    const reqIds = [...new Set(labels.filter(isRequirementId).map((l) => l.toUpperCase()))];
    if (!reqIds.length) continue;
    const type = isTestType(issue.fields?.issuetype?.name, labels) ? 'TEST' : 'STORY';
    nodes.set(issue.key, toNode(issue, type));
    for (const reqId of reqIds) {
      referenced.add(reqId);
      addEdge(reqId, issue.key, type === 'TEST' ? 'VERIFIED_BY' : 'IMPLEMENTED_BY');
    }
  }

  for (const node of [...nodes.values()]) {
    if (node.type !== 'STORY') continue;
    for (const link of byKey.get(node.key)?.fields?.issuelinks || []) {
      const other = link.inwardIssue || link.outwardIssue;
      if (!other?.key || other.key === node.key) continue;
      const full = byKey.get(other.key);
      const otherIsTest = full
        ? isTestType(full.fields?.issuetype?.name, full.fields?.labels || [])
        : isTestType(other.fields?.issuetype?.name) || /test/i.test(link.type?.name || '');
      if (!otherIsTest) continue;
      if (!nodes.has(other.key)) nodes.set(other.key, toNode(full || other, 'TEST'));
      addEdge(node.key, other.key, 'VERIFIED_BY');
    }
  }

  return { nodes: [...nodes.values()], edges, referencedRequirementIds: [...referenced] };
}

async function searchProjectIssues(client, projectKey) {
  const key = assertProjectKey(projectKey);
  const issues = [];
  let nextPageToken;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const body = {
      jql: `project = "${key}" AND labels is not EMPTY ORDER BY key ASC`,
      fields: SEARCH_FIELDS,
      maxResults: 100,
    };
    if (nextPageToken) body.nextPageToken = nextPageToken;
    const data = await jiraJson(client, route`/rest/api/3/search/jql`, { method: 'POST', body: JSON.stringify(body) });
    issues.push(...(data?.issues || []));
    nextPageToken = data?.nextPageToken;
    if (!nextPageToken || data?.isLast) break;
  }
  return issues;
}

/** Merge a Jira trace into the raw graph. Pure; returns { graph, summary }. */
function applyJiraTrace(rawGraph, trace, { actor = 'Jira sync', actorAccountId = null, now, issuesScanned } = {}) {
  const next = clone(rawGraph);
  const ts = now || new Date().toISOString();
  const incoming = new Map(trace.nodes.map((n) => [n.id, n]));
  const previous = new Map(next.nodes.filter((n) => n.source === 'jira').map((n) => [n.id, n]));
  const replacedDemo = next.nodes.filter((n) => n.source === 'demo' && incoming.has(n.id)).map((n) => n.id);

  const requirementIds = new Set(next.nodes.filter((n) => n.type === 'REQUIREMENT').map((n) => n.id));
  const unknownRequirements = trace.referencedRequirementIds.filter((id) => !requirementIds.has(id));

  // Rebuild Jira-sourced nodes and edges from scratch, preserving verification history.
  next.nodes = next.nodes.filter((n) => n.source !== 'jira' && !replacedDemo.includes(n.id));
  next.edges = next.edges.filter(
    (e) => e.source !== 'jira' && !replacedDemo.includes(e.from) && !replacedDemo.includes(e.to)
  );
  const oldDemo = new Map(rawGraph.nodes.filter((n) => replacedDemo.includes(n.id)).map((n) => [n.id, n]));
  for (const node of trace.nodes) {
    const prior = previous.get(node.id) || oldDemo.get(node.id);
    next.nodes.push({
      ...node,
      verifiedParentHashes: { ...(prior?.verifiedParentHashes || {}) },
      signatures: prior?.signatures || [],
      lastVerifiedAt: prior?.lastVerifiedAt || null,
      lastVerificationEvidence: prior?.lastVerificationEvidence || null,
      clauses: prior?.clauses || [],
    });
  }
  next.edges.push(...trace.edges);

  // Inherit clause references from upstream requirements for display.
  const byId = new Map(next.nodes.map((n) => [n.id, n]));
  for (const e of trace.edges) {
    const from = byId.get(e.from);
    const to = byId.get(e.to);
    if (from && to) to.clauses = [...new Set([...(to.clauses || []), ...(from.clauses || [])])];
  }

  const added = trace.nodes.filter((n) => !previous.has(n.id)).map((n) => n.id);
  const removed = [...previous.keys()].filter((id) => !incoming.has(id));
  lockNewTraceBaselines(next, { actor, timestamp: ts });

  appendLedger(next, {
    action: 'JIRA_TRACE_SYNCED',
    actor,
    actorAccountId,
    nodeId: next.projectKey,
    detail: `Scanned ${issuesScanned ?? '?'} labelled issue(s): ${trace.nodes.length} traced, ${trace.edges.length} link(s)${
      added.length ? `, +${added.join(', ')}` : ''
    }${removed.length ? `, untraced ${removed.join(', ')}` : ''}${
      unknownRequirements.length ? `; unknown requirement label(s) ${unknownRequirements.join(', ')}` : ''
    }.`,
    timestamp: ts,
  });

  next.jiraSync = {
    lastSyncAt: ts,
    issuesScanned: issuesScanned ?? null,
    traced: trace.nodes.length,
    links: trace.edges.length,
    unknownRequirements,
  };

  return { graph: next, summary: { added, removed, unknownRequirements, traced: trace.nodes.length } };
}

async function syncJiraTraceability(client, projectKey, opts = {}) {
  const issues = await searchProjectIssues(client, projectKey);
  const trace = buildJiraTrace(issues);
  const raw = await loadGraph(projectKey, { createIfMissing: opts.createIfMissing !== false });
  if (!raw) return null;
  const before = evaluateGraph(raw);
  const { graph, summary } = applyJiraTrace(raw, trace, { ...opts, issuesScanned: issues.length });
  await saveGraph(projectKey, graph);
  const after = evaluateGraph(graph);
  return { summary, transitions: diffStatuses(before, after), evaluated: after };
}

// ---------------------------------------------------------------------------
// Write-back: tell people in Jira, where they work
// ---------------------------------------------------------------------------

function adfDoc(paragraphs) {
  return {
    type: 'doc',
    version: 1,
    content: paragraphs.map((parts) => ({
      type: 'paragraph',
      content: parts.map((p) => (typeof p === 'string' ? { type: 'text', text: p } : p)),
    })),
  };
}

const strong = (text) => ({ type: 'text', text, marks: [{ type: 'strong' }] });

function suspectComment(node, evaluated) {
  const lines = [
    [strong('⚠ SuspectLink: verification is now SUSPECT')],
    [node.taintReasons.join(' ')],
  ];
  for (const reqId of node.taintSources) {
    const req = evaluated.nodes.find((n) => n.id === reqId);
    if (req?.textDelta?.changed) {
      lines.push([strong(`${req.key} was: `), req.textDelta.before || '(empty)']);
      lines.push([strong(`${req.key} now: `), req.textDelta.after || '(requirement removed)']);
    }
  }
  lines.push([
    'Re-run the verification against the current requirement and record the evidence in the SuspectLink panel on this issue (or ask the SuspectLink Rovo agent). The release gate stays REFUSED until then.',
  ]);
  return adfDoc(lines);
}

function clearedComment(node) {
  const sig = (node.signatures || [])[node.signatures.length - 1];
  return adfDoc([
    [strong('✅ SuspectLink: re-verified')],
    [sig ? `${sig.meaning}. Signed by ${sig.signerName} via ${sig.via}. Evidence: ${sig.evidence}` : 'Verification records updated.'],
  ]);
}

/**
 * Post comments and toggle the `suspectlink-suspect` label on Jira issues whose status changed.
 * Never throws: returns what succeeded and what failed so a sync is not undone by a comment error.
 */
async function notifyTransitions(client, transitions, evaluated, { limit = 25 } = {}) {
  const result = { commented: [], errors: [] };
  const jobs = [
    ...transitions.newlySuspect.filter((n) => n.source === 'jira').map((n) => ({ node: n, suspect: true })),
    ...transitions.cleared.filter((n) => n.source === 'jira').map((n) => ({ node: n, suspect: false })),
  ].slice(0, limit);

  for (const { node, suspect } of jobs) {
    try {
      await jiraJson(client, route`/rest/api/3/issue/${node.key}/comment`, {
        method: 'POST',
        body: JSON.stringify({ body: suspect ? suspectComment(node, evaluated) : clearedComment(node) }),
      });
      await jiraJson(client, route`/rest/api/3/issue/${node.key}`, {
        method: 'PUT',
        body: JSON.stringify({ update: { labels: [suspect ? { add: SUSPECT_LABEL } : { remove: SUSPECT_LABEL }] } }),
      });
      result.commented.push(node.key);
    } catch (err) {
      result.errors.push(`${node.key}: ${err.message}`);
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Demo issues so a judge can try the full loop on a fresh site
// ---------------------------------------------------------------------------

async function createIssue(client, fields) {
  return jiraJson(client, route`/rest/api/3/issue`, { method: 'POST', body: JSON.stringify({ fields }) });
}

async function createDemoJiraIssues(client, projectKey, opts = {}) {
  const key = assertProjectKey(projectKey);
  const meta = await jiraJson(client, route`/rest/api/3/issue/createmeta/${key}/issuetypes?maxResults=50`);
  const types = (meta?.issueTypes || meta?.values || []).filter((t) => !t.subtask);
  if (!types.length) throw new Error(`You cannot create issues in ${key}.`);
  const storyType = types.find((t) => /story/i.test(t.name)) || types.find((t) => /task/i.test(t.name)) || types[0];
  const testType = types.find((t) => /test/i.test(t.name)) || storyType;

  const linkTypes = (await jiraJson(client, route`/rest/api/3/issueLinkType`))?.issueLinkTypes || [];
  const linkType = linkTypes.find((t) => /test/i.test(t.name)) || linkTypes.find((t) => /relat/i.test(t.name)) || linkTypes[0];

  const description = (text) => adfDoc([[text]]);
  const make = (summary, type, labels, text) =>
    createIssue(client, {
      project: { key },
      issuetype: { id: type.id },
      summary,
      labels,
      description: description(text),
    });

  const created = [];
  const s1 = await make('Enforce 120 mL/hr flow-rate cap in pump firmware', storyType, ['REQ-101'],
    'Implements REQ-101. Traced by SuspectLink through the REQ-101 label.');
  const t1 = await make('HiL bench: flow-rate saturation and over-limit cutout', testType, [TEST_LABEL],
    'Verification test for the REQ-101 story, traced through the issue link.');
  const s2 = await make('Signed append-only dosing ledger writer', storyType, ['REQ-102'], 'Implements REQ-102.');
  const t2 = await make('Tamper suite: corrupted ledger block rejection', testType, [TEST_LABEL, 'REQ-102'],
    'Verifies REQ-102 directly through its label.');
  const s3 = await make('Rotate mTLS client certificates on 15-minute idle timeout', storyType, ['REQ-103'],
    'Implements REQ-103. No test yet, so SuspectLink reports a coverage gap.');
  created.push(s1.key, t1.key, s2.key, t2.key, s3.key);

  if (linkType) {
    for (const [story, test] of [[s1.key, t1.key], [s2.key, t2.key]]) {
      await jiraJson(client, route`/rest/api/3/issueLink`, {
        method: 'POST',
        body: JSON.stringify({ type: { name: linkType.name }, inwardIssue: { key: test }, outwardIssue: { key: story } }),
      });
    }
  }

  const sync = await syncJiraTraceability(client, key, opts);
  return { created, linkType: linkType?.name || null, storyType: storyType.name, testType: testType.name, ...sync };
}

module.exports = {
  SUSPECT_LABEL,
  TEST_LABEL,
  isTestType,
  buildJiraTrace,
  applyJiraTrace,
  searchProjectIssues,
  syncJiraTraceability,
  notifyTransitions,
  suspectComment,
  createDemoJiraIssues,
};
