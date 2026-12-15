'use strict';

const { sha256 } = require('../engine/taintEngine');

/**
 * Curated Teamwork Graph GraphQL query (2026 Teamwork Graph API Preview).
 * Executed strictly via api.asUser().requestTeamworkGraph() per Atlassian Forge rules.
 */
const USER_ASSIGNED_WORK_QUERY = `
  query GetSuspectLinkContext($userId: ID!) {
    atlassianUserAssignedJiraWorkItems(userId: $userId, first: 15) {
      edges {
        node {
          ... on JiraWorkItem {
            id
            title
            status {
              name
            }
          }
        }
      }
    }
  }
`;

/**
 * Attempt to enrich the compliance graph with live Teamwork Graph nodes and Jira issues
 * from the active Atlassian site. Never silently fakes live data: explicitly tags
 * `dataSource` and returns exact sync telemetry.
 */
async function syncLiveTeamworkGraph(existingGraph, context = {}) {
  let api;
  let route;
  try {
    const forgeApi = require('@forge/api');
    api = forgeApi.default || forgeApi;
    route = forgeApi.route;
  } catch (_err) {
    return {
      graph: existingGraph,
      telemetry: {
        teamworkGraphStatus: 'UNAVAILABLE_OFFLINE',
        jiraRestStatus: 'UNAVAILABLE_OFFLINE',
        mergedNodes: 0,
      },
    };
  }

  const next = JSON.parse(JSON.stringify(existingGraph));
  const telemetry = {
    teamworkGraphStatus: 'SKIPPED',
    jiraRestStatus: 'SKIPPED',
    mergedNodes: 0,
    syncedAt: new Date().toISOString(),
  };

  // 1. Query Atlassian Teamwork Graph API (asUser)
  try {
    const accountId = context.accountId;
    if (accountId && api.asUser && typeof api.asUser().requestTeamworkGraph === 'function') {
      const userAri = accountId.startsWith('ari:')
        ? accountId
        : `ari:cloud:identity::user/${accountId}`;

      const twgRes = await api.asUser().requestTeamworkGraph(USER_ASSIGNED_WORK_QUERY, {
        userId: userAri,
      });

      if (twgRes && twgRes.ok) {
        const payload = await twgRes.json();
        const edges =
          payload?.data?.atlassianUserAssignedJiraWorkItems?.edges || [];
        telemetry.teamworkGraphStatus = `OK (${edges.length} nodes)`;

        for (const edge of edges.slice(0, 6)) {
          const item = edge?.node;
          if (!item || !item.id) continue;
          const shortKey = item.id.split('/').pop() || item.id;
          if (!next.nodes.some((n) => n.id === shortKey)) {
            next.nodes.push({
              id: shortKey,
              type: 'STORY',
              key: shortKey,
              title: item.title || 'Teamwork Graph Work Item',
              severity: 'MEDIUM',
              product: 'Teamwork Graph (Live)',
              jiraStatus: item.status?.name || 'Active',
              owner: 'Teamwork Graph User',
              verifiedParentHashes: {},
              clauses: ['IEC 62304 §5.5.3'],
              lastVerifiedAt: telemetry.syncedAt,
            });
            // Link to REQ-101 so live Teamwork Graph items participate in drift cascades
            next.edges.push({
              from: 'REQ-101',
              to: shortKey,
              relation: 'TEAMWORK_GRAPH_LINK',
            });
            telemetry.mergedNodes += 1;
          }
        }
        next.dataSource = 'TEAMWORK_GRAPH_LIVE';
      } else {
        telemetry.teamworkGraphStatus = `HTTP_${twgRes ? twgRes.status : 'ERR'}`;
      }
    }
  } catch (err) {
    telemetry.teamworkGraphStatus = `ERROR: ${err.message}`;
  }

  // 2. Enrich with live Jira project issues via Jira REST API v3
  try {
    const projectKey = context.projectKey || next.projectKey;
    if (projectKey && api.asUser && route) {
      const jql = `project = "${projectKey}" ORDER BY updated DESC`;
      const jiraRes = await api
        .asUser()
        .requestJira(route`/rest/api/3/search/jql?jql=${jql}&maxResults=10&fields=summary,status,assignee,issuelinks`);

      if (jiraRes && jiraRes.ok) {
        const data = await jiraRes.json();
        const issues = data?.issues || [];
        telemetry.jiraRestStatus = `OK (${issues.length} issues)`;

        for (const issue of issues.slice(0, 5)) {
          if (!next.nodes.some((n) => n.key === issue.key)) {
            const req101 = next.nodes.find((n) => n.id === 'REQ-101');
            next.nodes.push({
              id: issue.key,
              type: 'STORY',
              key: issue.key,
              title: issue.fields?.summary || issue.key,
              severity: 'HIGH',
              product: 'Jira (Live)',
              jiraStatus: issue.fields?.status?.name || 'Open',
              owner: issue.fields?.assignee?.displayName || 'Unassigned',
              verifiedParentHashes: req101
                ? { 'REQ-101': sha256(req101.baselineText) }
                : {},
              clauses: ['IEC 62304 §5.5.3'],
              lastVerifiedAt: telemetry.syncedAt,
            });
            next.edges.push({
              from: 'REQ-101',
              to: issue.key,
              relation: 'IMPLEMENTED_BY',
            });
            telemetry.mergedNodes += 1;
          }
        }
        if (next.dataSource !== 'TEAMWORK_GRAPH_LIVE' && issues.length > 0) {
          next.dataSource = 'JIRA_LIVE_MERGED';
        }
      } else {
        telemetry.jiraRestStatus = `HTTP_${jiraRes ? jiraRes.status : 'ERR'}`;
      }
    }
  } catch (err) {
    telemetry.jiraRestStatus = `ERROR: ${err.message}`;
  }

  next.lastSyncedAt = telemetry.syncedAt;
  next.auditLedger = next.auditLedger || [];
  next.auditLedger.unshift({
    id: `AUD-${String(next.auditLedger.length + 1).padStart(4, '0')}`,
    timestamp: telemetry.syncedAt,
    action: 'TEAMWORK_GRAPH_SYNC',
    actor: 'SuspectLink Sync',
    nodeId: next.projectKey,
    detail: `TWG: ${telemetry.teamworkGraphStatus} | Jira: ${telemetry.jiraRestStatus} | Merged: ${telemetry.mergedNodes} node(s).`,
  });

  return { graph: next, telemetry };
}

module.exports = {
  USER_ASSIGNED_WORK_QUERY,
  syncLiveTeamworkGraph,
};
