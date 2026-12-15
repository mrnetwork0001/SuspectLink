import { invoke, router, view } from '@forge/bridge';

/** Call a resolver; resolvers return { ok, data } or { ok: false, error }. */
export async function call(name, payload = {}) {
  const res = await invoke(name, payload);
  if (!res || res.ok === false) throw new Error(res?.error || `${name} failed`);
  return res.data;
}

export async function getContext() {
  try {
    return await view.getContext();
  } catch (_err) {
    return {};
  }
}

export async function enableTheme() {
  try {
    await view.theme.enable();
  } catch (_err) {
    /* older hosts: keep the default palette */
  }
}

export function openIssue(key) {
  return router.open(`/browse/${encodeURIComponent(key)}`);
}

export function openConfluence(webui) {
  if (!webui) return undefined;
  return router.open(webui.startsWith('/wiki') ? webui : `/wiki${webui}`);
}

export const STATUS_HELP = {
  VERIFIED: 'Verification is recorded against the current requirement text.',
  SUSPECT: 'The requirement changed after this item was verified. Its Done/Passed state is no longer evidence.',
  DRIFTED: 'The requirement text no longer matches its approved SHA-256 baseline.',
  UNVERIFIED: 'No verification test is traced to this requirement.',
  ORPHANED: 'Not traced to any requirement.',
  RETIRED: 'Removed from the spec; removal approved.',
};

export function timeAgo(iso) {
  if (!iso) return 'never';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
