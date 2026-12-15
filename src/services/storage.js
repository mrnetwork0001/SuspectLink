'use strict';

const { createDefaultWorkspaceGraph } = require('../engine/taintEngine');

const GRAPH_KEY_PREFIX = 'suspectlink:graph:';
const memoryFallback = new Map();

function getKvs() {
  try {
    // Lazy-load @forge/kvs so pure Node unit tests run without the Forge runtime sandbox
    const mod = require('@forge/kvs');
    return mod.kvs || mod.default || mod;
  } catch (_err) {
    return null;
  }
}

async function loadGraph(projectKey = 'MED') {
  const key = `${GRAPH_KEY_PREFIX}${projectKey}`;
  const kvs = getKvs();

  if (kvs && typeof kvs.get === 'function') {
    try {
      const stored = await kvs.get(key);
      if (stored && Array.isArray(stored.nodes)) {
        return stored;
      }
    } catch (_err) {
      // Fall back to in-memory cache when running outside Forge runtime
    }
  }

  if (memoryFallback.has(key)) {
    return memoryFallback.get(key);
  }

  const fresh = createDefaultWorkspaceGraph(projectKey);
  await saveGraph(projectKey, fresh);
  return fresh;
}

async function saveGraph(projectKey, graph) {
  const key = `${GRAPH_KEY_PREFIX}${projectKey}`;
  memoryFallback.set(key, graph);

  const kvs = getKvs();
  if (kvs && typeof kvs.set === 'function') {
    try {
      await kvs.set(key, graph);
    } catch (_err) {
      // Ignore outside Forge runtime
    }
  }
  return graph;
}

async function resetGraph(projectKey = 'MED') {
  const fresh = createDefaultWorkspaceGraph(projectKey);
  return saveGraph(projectKey, fresh);
}

module.exports = {
  loadGraph,
  saveGraph,
  resetGraph,
};
