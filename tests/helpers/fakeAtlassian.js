'use strict';

/**
 * In-memory stand-in for the Jira and Confluence REST APIs used by SuspectLink.
 * Only the endpoints the app calls are implemented; anything else returns 404 so an
 * unexpected call fails loudly in tests.
 */

function res(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
    json: async () => body,
  };
}

function issue(key, { type = 'Story', labels = [], summary, assignee = null, priority = 'High', id } = {}) {
  return {
    id: id || String(10000 + Number(key.split('-')[1] || 0)),
    key,
    fields: {
      summary: summary || `${type} ${key}`,
      status: { name: type === 'Test' ? 'Passed' : 'Done' },
      issuetype: { name: type },
      labels: [...labels],
      issuelinks: [],
      priority: { name: priority },
      assignee,
      project: { key: key.split('-')[0] },
    },
  };
}

function link(a, b, typeName = 'Relates') {
  const brief = (i) => ({ id: i.id, key: i.key, fields: { summary: i.fields.summary, status: i.fields.status, issuetype: i.fields.issuetype } });
  a.fields.issuelinks.push({ type: { name: typeName }, outwardIssue: brief(b) });
  b.fields.issuelinks.push({ type: { name: typeName }, inwardIssue: brief(a) });
}

function fakeAtlassian({ pages = {}, issues = [], issueTypes, linkTypes, teamworkGraph = null, displayName = 'Test User' } = {}) {
  const calls = [];
  const comments = [];
  let nextIssue = 500;
  let nextPage = 900001;

  const findIssue = (key) => issues.find((i) => i.key === key);

  const client = {
    mode: 'fake',
    calls,
    comments,
    pages,
    issues,
    teamworkGraph,

    confluence: async (r, init = {}) => {
      const path = r.value || r.value_ || String(r);
      const method = init.method || 'GET';
      calls.push({ product: 'confluence', method, path });
      let m;
      if (method === 'GET' && (m = path.match(/^\/wiki\/api\/v2\/pages\/(\d+)\?body-format=storage$/))) {
        const p = pages[m[1]];
        if (!p) return res(404, { message: 'Page not found' });
        return res(200, {
          id: m[1],
          title: p.title,
          spaceId: p.spaceId || 'S1',
          version: { number: p.version || 1 },
          body: { storage: { value: p.body } },
          _links: { webui: `/spaces/ENG/pages/${m[1]}` },
        });
      }
      if (method === 'GET' && path.startsWith('/wiki/api/v2/spaces')) {
        return res(200, { results: [{ id: 'S1', key: 'ENG', type: 'global', name: 'Engineering' }] });
      }
      if (method === 'POST' && path === '/wiki/api/v2/pages') {
        const body = JSON.parse(init.body);
        const id = String(nextPage++);
        pages[id] = { title: body.title, version: 1, body: body.body.value, spaceId: body.spaceId };
        return res(200, { id, title: body.title, _links: { webui: `/spaces/ENG/pages/${id}` } });
      }
      return res(404, { message: `fake confluence: ${method} ${path}` });
    },

    jira: async (r, init = {}) => {
      const path = r.value || r.value_ || String(r);
      const method = init.method || 'GET';
      const body = init.body ? JSON.parse(init.body) : null;
      calls.push({ product: 'jira', method, path, body });
      let m;

      if (method === 'POST' && path === '/rest/api/3/search/jql') {
        const project = body.jql.match(/project = "([A-Z0-9_]+)"/)[1];
        const found = issues.filter((i) => i.key.startsWith(`${project}-`) && i.fields.labels.length);
        return res(200, { issues: JSON.parse(JSON.stringify(found)), isLast: true });
      }
      if (method === 'POST' && (m = path.match(/^\/rest\/api\/3\/issue\/([A-Z0-9_]+-\d+)\/comment$/))) {
        if (!findIssue(m[1])) return res(404, { errorMessages: ['Issue does not exist'] });
        comments.push({ key: m[1], body: body.body });
        return res(201, { id: String(comments.length) });
      }
      if (method === 'PUT' && (m = path.match(/^\/rest\/api\/3\/issue\/([A-Z0-9_]+-\d+)$/))) {
        const i = findIssue(m[1]);
        if (!i) return res(404, {});
        for (const op of body.update?.labels || []) {
          if (op.add && !i.fields.labels.includes(op.add)) i.fields.labels.push(op.add);
          if (op.remove) i.fields.labels = i.fields.labels.filter((l) => l !== op.remove);
        }
        return res(204);
      }
      if (method === 'GET' && (m = path.match(/^\/rest\/api\/3\/issue\/createmeta\/([A-Z0-9_]+)\/issuetypes/))) {
        return res(200, { issueTypes: issueTypes || [{ id: '1', name: 'Story' }, { id: '2', name: 'Test' }, { id: '3', name: 'Sub-task', subtask: true }] });
      }
      if (method === 'GET' && path === '/rest/api/3/issueLinkType') {
        return res(200, { issueLinkTypes: linkTypes || [{ id: '1', name: 'Blocks' }, { id: '2', name: 'Relates' }] });
      }
      if (method === 'POST' && path === '/rest/api/3/issue') {
        const f = body.fields;
        const type = (issueTypes || [{ id: '1', name: 'Story' }, { id: '2', name: 'Test' }]).find((t) => t.id === f.issuetype.id);
        const created = issue(`${f.project.key}-${nextIssue++}`, { type: type.name, labels: f.labels, summary: f.summary });
        issues.push(created);
        return res(201, { id: created.id, key: created.key });
      }
      if (method === 'POST' && path === '/rest/api/3/issueLink') {
        link(findIssue(body.outwardIssue.key), findIssue(body.inwardIssue.key), body.type.name);
        return res(201);
      }
      if (method === 'GET' && path === '/rest/api/3/myself') {
        return res(200, { accountId: 'user-1', displayName });
      }
      return res(404, { errorMessages: [`fake jira: ${method} ${path}`] });
    },
  };
  return client;
}

/** Confluence storage-format body for a list of [id, severity, text] rows. */
function specBody(rows) {
  return `<p>Spec intro mentioning REQ-999 in passing.</p><table><tbody><tr><th>ID</th><th>Severity</th><th>Requirement</th></tr>${rows
    .map(([id, sev, text]) => `<tr><td>${id}</td><td>${sev}</td><td>${text}</td></tr>`)
    .join('')}</tbody></table>`;
}

module.exports = { fakeAtlassian, issue, link, specBody, res };
