'use strict';

/**
 * Event-driven detection. No user is present here, so requests run as the app (asApp).
 *
 *  - Confluence page updated  → re-hash the page's requirements in every project that tracks it
 *  - Jira issue created/updated → re-trace the project when labels, links or ownership changed
 *  - Hourly schedule           → re-check everything (Confluence events can arrive late or not at
 *                                all, e.g. for some live-edit pages), so drift is never missed for long
 */

const { evaluateGraph, diffStatuses } = require('./engine/taintEngine');
const { getPageProjects, listProjects, loadGraph, hasGraph } = require('./services/storage');
const { forgeClient } = require('./services/atlassian');
const { syncSpecPage } = require('./services/confluence');
const { syncJiraTraceability, SUSPECT_LABEL } = require('./services/jira');
const { notifySafely } = require('./services/compliance');

let clientFactory = () => forgeClient('app');
function setClientFactory(factory) {
  clientFactory = factory;
}

async function onConfluencePageEvent(event) {
  const pageId = String(event?.content?.id || event?.page?.id || '');
  if (!pageId) return { handled: false, reason: 'no page id' };
  const projects = await getPageProjects(pageId);
  if (!projects.length) return { handled: false, reason: 'page not tracked' };

  const client = clientFactory();
  const results = [];
  for (const projectKey of projects) {
    try {
      const r = await syncSpecPage(client, projectKey, pageId, {
        actor: 'Confluence page edit',
        actorAccountId: event?.atlassianId || null,
      });
      if (!r) continue;
      const notifications = await notifySafely(client, r.transitions, r.evaluated);
      results.push({
        projectKey,
        changes: r.changes.map((c) => `${c.requirementId}:${c.kind}`),
        newlySuspect: r.transitions.newlySuspect.map((n) => n.key),
        notified: notifications.commented,
      });
    } catch (err) {
      console.error(`[suspectlink] page ${pageId} → ${projectKey} sync failed:`, err);
      results.push({ projectKey, error: err.message });
    }
  }
  console.log('[suspectlink] confluence page event', pageId, JSON.stringify(results));
  return { handled: true, results };
}

const TRACE_FIELDS = new Set(['labels', 'link', 'issuelinks', 'summary', 'status', 'assignee', 'issuetype', 'priority']);

/** True when a Jira update could change the trace (and is not just our own label toggling). */
function isTraceRelevant(event) {
  const items = event?.changelog?.items;
  if (!Array.isArray(items) || !items.length) return true; // created issue or unknown change
  return items.some((i) => {
    const field = String(i.field || i.fieldId || '').toLowerCase();
    if (!TRACE_FIELDS.has(field)) return false;
    if (field === 'labels') {
      const from = new Set(String(i.fromString || '').split(/\s+/).filter(Boolean));
      const to = new Set(String(i.toString || '').split(/\s+/).filter(Boolean));
      from.delete(SUSPECT_LABEL);
      to.delete(SUSPECT_LABEL);
      return from.size !== to.size || [...from].some((l) => !to.has(l));
    }
    return true;
  });
}

async function onJiraIssueEvent(event) {
  const projectKey = event?.issue?.fields?.project?.key;
  if (!projectKey || !(await hasGraph(projectKey))) return { handled: false, reason: 'project not tracked' };
  if (!isTraceRelevant(event)) return { handled: false, reason: 'no trace-relevant change' };

  const client = clientFactory();
  const r = await syncJiraTraceability(client, projectKey, {
    actor: 'Jira issue change',
    actorAccountId: event?.atlassianId || null,
    createIfMissing: false,
  });
  if (!r) return { handled: false, reason: 'project not tracked' };
  const notifications = await notifySafely(client, r.transitions, r.evaluated);
  return { handled: true, projectKey, summary: r.summary, notified: notifications.commented };
}

async function scheduledResync() {
  const client = clientFactory();
  const report = [];
  for (const projectKey of await listProjects()) {
    const raw = await loadGraph(projectKey, { createIfMissing: false });
    if (!raw) continue;
    const before = evaluateGraph(raw);
    const errors = [];
    for (const source of raw.specSources || []) {
      try {
        await syncSpecPage(client, projectKey, source.pageId, { actor: 'Scheduled re-check' });
      } catch (err) {
        errors.push(`${source.title}: ${err.message}`);
      }
    }
    if (raw.jiraSync) {
      try {
        await syncJiraTraceability(client, projectKey, { actor: 'Scheduled re-check', createIfMissing: false });
      } catch (err) {
        errors.push(`Jira: ${err.message}`);
      }
    }
    const after = evaluateGraph(await loadGraph(projectKey));
    const notifications = await notifySafely(client, diffStatuses(before, after), after);
    report.push({ projectKey, gate: after.releaseGate.decision, notified: notifications.commented, errors });
  }
  console.log('[suspectlink] scheduled re-check', JSON.stringify(report));
  return report;
}

module.exports = {
  onConfluencePageEvent,
  onJiraIssueEvent,
  scheduledResync,
  isTraceRelevant,
  setClientFactory,
};
