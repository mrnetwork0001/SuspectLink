/**
 * Stand-in for @forge/bridge used only by the local preview build (vite --mode preview).
 * Resolver calls go to scripts/preview-server.js, which runs the real resolver code against
 * in-memory storage and fake Jira/Confluence APIs.
 */

const params = new URLSearchParams(window.location.search);

export async function invoke(functionKey, payload) {
  const res = await fetch('/__invoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ functionKey, payload, surface: params.get('surface') || 'project', issue: params.get('issue') }),
  });
  return res.json();
}

export const router = {
  open: async (url) => {
    window.parent.postMessage({ type: 'suspectlink-preview-open', url }, '*');
  },
  navigate: async (url) => router.open(url),
};

export const view = {
  getContext: async () => {
    const surface = params.get('surface') || 'project';
    if (surface === 'issue') return { moduleKey: 'suspectlink-issue-panel', extension: { issue: { key: params.get('issue') } } };
    if (surface === 'byline') return { moduleKey: 'suspectlink-spec-byline', extension: { content: { id: params.get('page') || '900001' } } };
    return { moduleKey: 'suspectlink-war-room', extension: { project: { key: 'MED' } } };
  },
  theme: {
    enable: async () => {
      document.documentElement.setAttribute('data-color-mode', params.get('theme') || 'light');
    },
  },
};
