'use strict';

/**
 * Thin, injectable wrapper around @forge/api product requests.
 *
 * Services receive a `client` = { jira(route, init), confluence(route, init), teamworkGraph(query, vars) | null }
 * so they can be unit-tested with fakes. `asUser` is used for anything a person triggers (it respects
 * their permissions); `asApp` only for product events and scheduled re-checks, where no user is present.
 */

const { route } = require('@forge/api');

class AtlassianHttpError extends Error {
  constructor(product, path, status, body) {
    super(`${product} ${path} failed with HTTP ${status}${body ? `: ${body.slice(0, 300)}` : ''}`);
    this.status = status;
  }
}

let clientOverride = null;
/** Local preview / tests: route every product call to a fake. Never set in production. */
function setForgeClientFactory(factory) {
  clientOverride = factory;
}

function forgeClient(mode = 'user') {
  if (clientOverride) return clientOverride(mode);
  const api = require('@forge/api');
  const ctx = mode === 'app' ? api.asApp() : api.asUser();
  return {
    mode,
    jira: (r, init) => ctx.requestJira(r, init),
    confluence: (r, init) => ctx.requestConfluence(r, init),
    teamworkGraph:
      mode === 'user' && typeof ctx.requestTeamworkGraph === 'function'
        ? (query, variables) => ctx.requestTeamworkGraph(query, variables)
        : null,
  };
}

function pathOf(r) {
  return r && (r.value || r.value_) ? r.value || r.value_ : String(r);
}

async function readJson(product, r, res) {
  if (!res) throw new AtlassianHttpError(product, pathOf(r), 'no response', '');
  if (!res.ok) {
    let body = '';
    try {
      body = await res.text();
    } catch (_e) {
      /* ignore */
    }
    throw new AtlassianHttpError(product, pathOf(r), res.status, body);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

const JSON_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };

async function jiraJson(client, r, init = {}) {
  const res = await client.jira(r, { headers: JSON_HEADERS, ...init });
  return readJson('Jira', r, res);
}

async function confluenceJson(client, r, init = {}) {
  const res = await client.confluence(r, { headers: JSON_HEADERS, ...init });
  return readJson('Confluence', r, res);
}

module.exports = {
  route,
  AtlassianHttpError,
  forgeClient,
  setForgeClientFactory,
  pathOf,
  jiraJson,
  confluenceJson,
  JSON_HEADERS,
};
