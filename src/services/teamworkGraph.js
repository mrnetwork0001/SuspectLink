'use strict';

/**
 * Teamwork Graph: answer "which SUSPECT items are mine to re-verify?".
 *
 * We ask the Teamwork Graph for the work items assigned to the current user (as that user, so it
 * only sees what they can see) and intersect them with the project's SUSPECT nodes by Jira issue
 * ID. If the Teamwork Graph is unavailable on the site, we fall back to the assignee recorded at the
 * last Jira sync and say so in `source`. No graph nodes or links are ever invented from this data.
 */

const USER_ASSIGNED_WORK_QUERY = `
  query SuspectLinkAssignedWork($userId: ID!) {
    atlassianUserAssignedJiraWorkItems(userId: $userId, first: 50) {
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

/** ARIs look like ari:cloud:jira:<cloudId>:issue/<issueId>; the issue ID is the last segment. */
function issueIdFromAri(ari) {
  const last = String(ari || '').split('/').pop();
  return /^\d+$/.test(last) ? last : null;
}

async function fetchAssignedIssueIds(client, accountId) {
  if (!client?.teamworkGraph || !accountId) {
    return { status: 'UNAVAILABLE', issueIds: null };
  }
  try {
    const userId = accountId.startsWith('ari:') ? accountId : `ari:cloud:identity::user/${accountId}`;
    const res = await client.teamworkGraph(USER_ASSIGNED_WORK_QUERY, { userId });
    if (!res?.ok) return { status: `HTTP_${res ? res.status : 'ERR'}`, issueIds: null };
    const payload = await res.json();
    if (payload?.errors?.length) return { status: `GRAPHQL_ERROR: ${payload.errors[0].message}`, issueIds: null };
    const edges = payload?.data?.atlassianUserAssignedJiraWorkItems?.edges || [];
    const issueIds = new Set(edges.map((e) => issueIdFromAri(e?.node?.id)).filter(Boolean));
    return { status: `OK (${edges.length} assigned work items)`, issueIds };
  } catch (err) {
    return { status: `ERROR: ${err.message}`, issueIds: null };
  }
}

/** Pure: pick the evaluated SUSPECT nodes that belong to this user. */
function buildMyQueue(evaluated, accountId, assigned) {
  const suspect = evaluated.nodes.filter((n) => n.status === 'SUSPECT' && n.source === 'jira');
  const viaGraph = assigned?.issueIds instanceof Set;
  const mine = viaGraph
    ? suspect.filter((n) => n.jiraIssueId && assigned.issueIds.has(n.jiraIssueId))
    : suspect.filter((n) => accountId && n.assigneeAccountId === accountId);
  return {
    source: viaGraph ? 'TEAMWORK_GRAPH' : 'JIRA_ASSIGNEE_AT_LAST_SYNC',
    teamworkGraphStatus: assigned?.status || 'UNAVAILABLE',
    items: mine.map((n) => ({
      id: n.id,
      key: n.key,
      type: n.type,
      title: n.title,
      taintSources: n.taintSources,
      reason: n.taintReasons[0],
    })),
  };
}

module.exports = {
  USER_ASSIGNED_WORK_QUERY,
  issueIdFromAri,
  fetchAssignedIssueIds,
  buildMyQueue,
};
