'use strict';

const {
  SCHEMA_VERSION,
  createDefaultWorkspaceGraph,
  createEmptyGraph,
  appendLedger,
  clone,
} = require('../engine/taintEngine');

/**
 * Persistence for SuspectLink. Production uses Forge KVS; tests call useMemoryStorage().
 * Errors from KVS are never swallowed: silently starting a fresh graph would erase drift state.
 *
 * Keys
 *   graph:<PROJECT>        the project's traceability graph (including its audit ledger)
 *   projects               list of project keys that have a graph
 *   page-index:<pageId>    project keys that track a given Confluence page
 */

const KEY_PREFIX = 'suspectlink:';
const MAX_VALUE_BYTES = 230 * 1024; // Forge KVS values are limited to 240 KiB.
const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9_]{0,19}$/;

let adapter = null;

function kvsAdapter() {
  const { kvs } = require('@forge/kvs');
  return {
    get: (key) => kvs.get(key),
    set: (key, value) => kvs.set(key, value),
    delete: (key) => kvs.delete(key),
  };
}

function memoryAdapter() {
  const map = new Map();
  return {
    map,
    get: async (key) => (map.has(key) ? clone(map.get(key)) : undefined),
    set: async (key, value) => {
      map.set(key, clone(value));
    },
    delete: async (key) => {
      map.delete(key);
    },
  };
}

function useMemoryStorage() {
  adapter = memoryAdapter();
  return adapter;
}

function store() {
  if (!adapter) adapter = kvsAdapter();
  return adapter;
}

function assertProjectKey(projectKey) {
  const key = String(projectKey || '').trim().toUpperCase();
  if (!PROJECT_KEY_PATTERN.test(key)) {
    throw new Error(`Invalid Jira project key "${projectKey}".`);
  }
  return key;
}

async function listProjects() {
  return (await store().get(`${KEY_PREFIX}projects`)) || [];
}

async function registerProject(projectKey) {
  const projects = await listProjects();
  if (!projects.includes(projectKey)) {
    projects.push(projectKey);
    await store().set(`${KEY_PREFIX}projects`, projects);
  }
}

async function hasGraph(projectKey) {
  const stored = await store().get(`${KEY_PREFIX}graph:${assertProjectKey(projectKey)}`);
  return Boolean(stored && stored.schemaVersion === SCHEMA_VERSION);
}

/**
 * Load a project's graph. A project seen for the first time gets the demo workspace so the app is
 * useful immediately; pass { createIfMissing: false } from event handlers that must not create graphs.
 */
async function loadGraph(projectKey, { createIfMissing = true } = {}) {
  const key = assertProjectKey(projectKey);
  const stored = await store().get(`${KEY_PREFIX}graph:${key}`);
  if (stored && stored.schemaVersion === SCHEMA_VERSION && Array.isArray(stored.nodes)) {
    return stored;
  }
  if (!createIfMissing) return null;
  const fresh = createDefaultWorkspaceGraph(key);
  await saveGraph(key, fresh);
  return fresh;
}

async function saveGraph(projectKey, graph) {
  const key = assertProjectKey(projectKey);
  const size = Buffer.byteLength(JSON.stringify(graph), 'utf8');
  if (size > MAX_VALUE_BYTES) {
    throw new Error(
      `Traceability graph for ${key} is ${Math.round(size / 1024)} KiB, above the ${Math.round(
        MAX_VALUE_BYTES / 1024
      )} KiB storage limit. Split requirements across projects or unlink unused spec pages.`
    );
  }
  await store().set(`${KEY_PREFIX}graph:${key}`, graph);
  await registerProject(key);
  return graph;
}

/**
 * Start the project over (demo or empty) while keeping the audit trail: the ledger and its anchor
 * carry over and the reset itself is recorded. Spec-page bindings for the project are removed.
 */
async function resetGraph(projectKey, { demo = true, actor = 'SuspectLink', actorAccountId = null } = {}) {
  const key = assertProjectKey(projectKey);
  const previous = await store().get(`${KEY_PREFIX}graph:${key}`);
  const fresh = demo ? createDefaultWorkspaceGraph(key) : createEmptyGraph(key);

  if (previous && previous.schemaVersion === SCHEMA_VERSION) {
    const demoEntries = fresh.auditLedger;
    fresh.auditLedger = previous.auditLedger || [];
    fresh.ledgerAnchor = previous.ledgerAnchor;
    appendLedger(fresh, {
      action: 'WORKSPACE_RESET',
      actor,
      actorAccountId,
      nodeId: key,
      detail: `Workspace reset to ${demo ? 'demo data' : 'an empty graph'}. ${
        (previous.specSources || []).length
      } spec page binding(s) and ${previous.nodes.length} node(s) discarded; audit trail preserved.`,
    });
    for (const e of demoEntries) {
      appendLedger(fresh, { ...e, actor: e.actor });
    }
    for (const source of previous.specSources || []) {
      await unindexPage(source.pageId, key);
    }
  }
  return saveGraph(key, fresh);
}

async function getPageProjects(pageId) {
  return (await store().get(`${KEY_PREFIX}page-index:${pageId}`)) || [];
}

async function indexPage(pageId, projectKey) {
  const projects = await getPageProjects(pageId);
  if (!projects.includes(projectKey)) {
    projects.push(projectKey);
    await store().set(`${KEY_PREFIX}page-index:${pageId}`, projects);
  }
}

async function unindexPage(pageId, projectKey) {
  const projects = (await getPageProjects(pageId)).filter((p) => p !== projectKey);
  if (projects.length) await store().set(`${KEY_PREFIX}page-index:${pageId}`, projects);
  else await store().delete(`${KEY_PREFIX}page-index:${pageId}`);
}

module.exports = {
  PROJECT_KEY_PATTERN,
  useMemoryStorage,
  assertProjectKey,
  listProjects,
  hasGraph,
  loadGraph,
  saveGraph,
  resetGraph,
  getPageProjects,
  indexPage,
  unindexPage,
};
