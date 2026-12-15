import React, { useCallback, useEffect, useState } from 'react';
import { call, timeAgo } from '../api';

/** Confluence byline popup: what does this spec page's traceability look like right now? */
export default function BylineView() {
  const [status, setStatus] = useState(null);
  const [projectKey, setProjectKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const s = await call('getPageStatus');
      setStatus(s);
      if (!projectKey && s.knownProjects?.length) setProjectKey(s.knownProjects[0]);
    } catch (e) {
      setError(e.message);
    }
  }, [projectKey]);

  useEffect(() => {
    load();
  }, []);

  if (!status) return <div className="panel">{error || 'Loading…'}</div>;

  return (
    <div className="panel byline">
      {status.projects.map((p) => (
        <div key={p.projectKey} className="byline-project">
          <div className="panel-head">
            <strong>Jira project {p.projectKey}</strong>
            <span className={`gate-pill ${p.releaseGate === 'REFUSED' ? 'refused' : 'approved'}`}>{p.releaseGate}</span>
          </div>
          <div className="muted small">
            Last checked v{p.lastSyncedVersion} {timeAgo(p.lastSyncedAt)}
          </div>
          <table className="byline-table">
            <tbody>
              {p.requirements.map((r) => (
                <tr key={r.key}>
                  <td className="mono">{r.key}</td>
                  <td>
                    <span className={`status-chip ${r.status}`}>{r.status}</span>
                  </td>
                  <td className="small">
                    {r.suspectDownstream.length
                      ? `SUSPECT: ${r.suspectDownstream.join(', ')}`
                      : r.reason || `sha256 ${r.currentHash}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      {!status.tracked && (
        <>
          <p className="muted small">
            SuspectLink is not tracking this page. Track it to hash each requirement (<code>REQ-101: …</code>) and flag the Jira
            stories and tests verified against it whenever it changes.
          </p>
          <form
            className="inline-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError('');
              try {
                const r = await call('linkCurrentPage', { projectKey });
                setNotice(`${r.message}${r.warnings?.length ? ` ${r.warnings.join(' ')}` : ''}`);
                await load();
              } catch (err) {
                setError(err.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <input
              className="evidence-input"
              placeholder="Jira project key, e.g. MED"
              value={projectKey}
              onChange={(e) => setProjectKey(e.target.value.toUpperCase())}
            />
            <button className="btn btn-primary" type="submit" disabled={busy || !projectKey}>
              Track
            </button>
          </form>
        </>
      )}
      {notice && <div className="banner">{notice}</div>}
      {error && <div className="banner error">{error}</div>}
    </div>
  );
}
