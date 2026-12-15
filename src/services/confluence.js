'use strict';

const {
  extractRequirements,
  applySpecSnapshot,
  evaluateGraph,
  diffStatuses,
  appendLedger,
  clone,
} = require('../engine/taintEngine');
const { loadGraph, saveGraph, indexPage, unindexPage } = require('./storage');
const { route, confluenceJson } = require('./atlassian');

/** Accepts a numeric page ID or a Confluence page URL (…/pages/123456/Title or ?pageId=123456). */
function parsePageId(input) {
  const value = String(input || '').trim();
  if (/^\d{1,20}$/.test(value)) return value;
  const m = value.match(/\/pages\/(\d{1,20})(?:[/?#]|$)/) || value.match(/[?&]pageId=(\d{1,20})/);
  if (m) return m[1];
  throw new Error(
    'Paste a Confluence page URL (…/wiki/spaces/KEY/pages/123456/Title) or the numeric page ID. Short /x/ links are not supported.'
  );
}

async function fetchSpecPage(client, pageId) {
  const r = route`/wiki/api/v2/pages/${pageId}?body-format=storage`;
  const page = await confluenceJson(client, r);
  return {
    id: String(page.id),
    title: page.title,
    version: page.version?.number ?? null,
    versionAuthorId: page.version?.authorId || null,
    spaceId: page.spaceId || null,
    webui: page._links?.webui || null,
    body: page.body?.storage?.value || '',
  };
}

/**
 * Read a spec page, apply its requirements to the project graph and persist.
 * `link: true` is an explicit user request (creates the graph if needed, fails if the page has no
 * requirements); `link: false` is a re-check from an event or schedule.
 */
async function syncSpecPage(client, projectKey, pageId, { actor = 'Confluence', actorAccountId = null, link = false } = {}) {
  const page = await fetchSpecPage(client, pageId);
  const { requirements, warnings } = extractRequirements(page.body);
  if (link && requirements.length === 0) {
    throw new Error(
      `No requirements found on "${page.title}". Write each one on its own line or table row as "REQ-101: The system MUST …" (IDs may start with REQ, SRS, SYS, SWR, HAZ or SR).`
    );
  }

  const raw = await loadGraph(projectKey, { createIfMissing: link });
  if (!raw) return null;
  if (!link && !(raw.specSources || []).some((s) => s.pageId === page.id)) return null;

  const before = evaluateGraph(raw);
  const { graph, changes } = applySpecSnapshot(raw, page, requirements, { actor, actorAccountId });
  if (link && !(raw.specSources || []).some((s) => s.pageId === page.id)) {
    appendLedger(graph, {
      action: 'SPEC_LINKED',
      actor,
      actorAccountId,
      nodeId: page.id,
      detail: `Confluence page "${page.title}" v${page.version} linked to ${projectKey}: ${requirements.length} requirement(s) tracked.`,
    });
  }
  await saveGraph(projectKey, graph);
  await indexPage(page.id, projectKey);

  const after = evaluateGraph(graph);
  for (const c of changes.filter((x) => x.kind === 'conflict')) {
    warnings.push(
      c.ownerPageId
        ? `${c.requirementId} is already defined on another linked page (${c.ownerPageId}); this definition is ignored.`
        : `${c.requirementId} clashes with a non-requirement item of the same key; ignored.`
    );
  }
  return {
    page: { id: page.id, title: page.title, version: page.version, webui: page.webui },
    requirementCount: requirements.length,
    changes: changes.filter((c) => c.kind !== 'conflict'),
    warnings,
    transitions: diffStatuses(before, after),
    evaluated: after,
  };
}

async function unlinkSpecPage(projectKey, pageId, { actor = 'SuspectLink', actorAccountId = null } = {}) {
  const raw = await loadGraph(projectKey);
  const next = clone(raw);
  const source = (next.specSources || []).find((s) => s.pageId === String(pageId));
  if (!source) throw new Error(`Page ${pageId} is not linked to ${projectKey}.`);

  const removedIds = next.nodes
    .filter((n) => n.type === 'REQUIREMENT' && n.sourcePageId === String(pageId))
    .map((n) => n.id);
  next.nodes = next.nodes.filter((n) => !removedIds.includes(n.id));
  next.edges = next.edges.filter((e) => !removedIds.includes(e.from) && !removedIds.includes(e.to));
  next.specSources = next.specSources.filter((s) => s.pageId !== String(pageId));
  appendLedger(next, {
    action: 'SPEC_UNLINKED',
    actor,
    actorAccountId,
    nodeId: String(pageId),
    detail: `Confluence page "${source.title}" unlinked from ${projectKey}; stopped tracking ${removedIds.join(', ') || 'no requirements'}.`,
  });
  await saveGraph(projectKey, next);
  await unindexPage(String(pageId), projectKey);
  return evaluateGraph(next);
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function pickSpaceId(client, preferredSpaceId) {
  if (preferredSpaceId) return preferredSpaceId;
  const data = await confluenceJson(client, route`/wiki/api/v2/spaces?limit=25&status=current`);
  const spaces = data?.results || [];
  const space = spaces.find((s) => s.type === 'global') || spaces[0];
  if (!space) throw new Error('No Confluence space is available to you. Create a space first.');
  return space.id;
}

async function createPage(client, { spaceId, title, storage }) {
  const page = await confluenceJson(client, route`/wiki/api/v2/pages`, {
    method: 'POST',
    body: JSON.stringify({
      spaceId,
      status: 'current',
      title,
      body: { representation: 'storage', value: storage },
    }),
  });
  return { id: String(page.id), title: page.title, webui: page._links?.webui || null };
}

const SAMPLE_REQUIREMENTS = [
  ['REQ-101', 'CRITICAL', 'Maximum continuous infusion flow rate MUST NOT exceed 120 mL/hr; hardware occlusion cutoff MUST trigger within 500 ms (IEC 62304 §5.5.3, 21 CFR 820.30(g)).'],
  ['REQ-102', 'HIGH', 'All patient dosing audit logs MUST be signed with SHA-256 and retained immutably for 7 years (21 CFR Part 11, SOC2 CC8.1).'],
  ['REQ-103', 'HIGH', 'Wireless telemetry session tokens MUST expire after 15 minutes of inactivity and require mTLS re-authentication (SOC2 CC6.1).'],
];

function sampleSpecStorage(projectKey) {
  const rows = SAMPLE_REQUIREMENTS.map(
    ([id, sev, text]) => `<tr><td><strong>${id}</strong></td><td>${sev}</td><td>${escapeHtml(text)}</td></tr>`
  ).join('');
  return [
    '<p>This software requirements specification is tracked by <strong>SuspectLink</strong> for Jira project ',
    `<strong>${escapeHtml(projectKey)}</strong>. Each row is hashed (SHA-256). Edit any requirement and publish: `,
    'every Jira story and test verified against the old text is flagged <strong>SUSPECT</strong> until it is re-verified.</p>',
    '<table><tbody><tr><th>ID</th><th>Severity</th><th>Requirement</th></tr>',
    rows,
    '</tbody></table>',
    '<p>Format: one requirement per row (ID | optional severity | text), or one paragraph per requirement as ',
    '<code>REQ-104: The system MUST …</code></p>',
  ].join('');
}

async function createSampleSpecPage(client, projectKey, opts = {}) {
  const spaceId = await pickSpaceId(client, opts.spaceId);
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const page = await createPage(client, {
    spaceId,
    title: `${projectKey} Software Requirements Specification (SuspectLink sample, ${stamp} UTC)`,
    storage: sampleSpecStorage(projectKey),
  });
  const result = await syncSpecPage(client, projectKey, page.id, { ...opts, link: true });
  return { ...result, created: page };
}

async function publishDossierPage(client, projectKey, dossier, { spaceId } = {}) {
  const raw = await loadGraph(projectKey);
  const preferred = spaceId || (raw.specSources || []).find((s) => s.spaceId)?.spaceId || null;
  const target = await pickSpaceId(client, preferred);
  return createPage(client, { spaceId: target, title: dossier.title, storage: dossier.storageHtml });
}

module.exports = {
  parsePageId,
  fetchSpecPage,
  syncSpecPage,
  unlinkSpecPage,
  createSampleSpecPage,
  publishDossierPage,
  sampleSpecStorage,
  escapeHtml,
  SAMPLE_REQUIREMENTS,
};
