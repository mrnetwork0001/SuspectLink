import React, { useEffect, useState } from 'react';
import { call, openConfluence } from '../api';

export function LedgerTab({ graph }) {
  const integrity = graph.ledgerIntegrity;
  return (
    <div className="ledger">
      <div className={`integrity ${integrity.valid ? 'ok' : 'bad'}`}>
        {integrity.valid ? (
          <>
            <strong>Hash chain intact</strong> · {graph.ledgerTotal} entries
            <div className="mono small">head {integrity.headHash}</div>
          </>
        ) : (
          <>
            <strong>Hash chain BROKEN</strong> at {integrity.brokenAt.id}: {integrity.brokenAt.reason}
          </>
        )}
      </div>
      <div className="ledger-list">
        {(graph.auditLedger || []).map((e) => (
          <div className="ledger-item" key={e.id}>
            <div className="ledger-head">
              <span>
                #{e.seq} {e.action}
              </span>
              <span>{e.nodeId}</span>
            </div>
            <div>{e.detail}</div>
            <div className="muted small">
              {e.actor} · {e.timestamp} · <span className="mono">{e.entryHash.slice(0, 12)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const IDE_RULE = `Before changing code for a Jira issue, call the SuspectLink
check-compliance-impact tool with the issue key. If codeChangeBlocked is true,
stop, show the verdict and remediation to the user, and do not edit code
until the item has been re-verified.`;

export function McpTab({ node, projectKey }) {
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!node) return;
    let alive = true;
    setPayload(null);
    setError('');
    call('inspectNode', { targetKey: node.key, projectKey })
      .then((p) => alive && setPayload(p))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [node?.key, node?.status, projectKey]);

  return (
    <div className="mcp">
      <p className="muted small">
        This is the live response of the <code>check-compliance-impact</code> tool on the <code>suspectlink-mcp-server</code>{' '}
        (rovo:mcp) for <strong>{node?.key}</strong>, the same call Rovo, Cursor or Claude Code makes.
      </p>
      {error && <div className="banner error">{error}</div>}
      <pre className="code-pre">{payload ? JSON.stringify(payload.output, null, 2) : 'Loading…'}</pre>
      <div className="section-label">Rule for your coding agent (CLAUDE.md / .cursorrules)</div>
      <pre className="code-pre">{IDE_RULE}</pre>
    </div>
  );
}

export function DossierTab({ projectKey, busy, run, setBusy }) {
  const [dossier, setDossier] = useState(null);
  const [published, setPublished] = useState(null);
  const [error, setError] = useState('');

  async function generate() {
    setBusy(true);
    setError('');
    try {
      setDossier(await call('generateAuditDossier', { projectKey }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    generate();
  }, []);

  return (
    <div className="dossier">
      <div className="btn-row">
        <button type="button" className="btn" disabled={busy} onClick={generate}>
          Regenerate
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !dossier}
          onClick={async () => {
            const r = await run('publishAuditDossier');
            if (r?.page) setPublished(r.page);
          }}
        >
          Publish to Confluence
        </button>
      </div>
      {published && (
        <div className="banner">
          Published.{' '}
          <button type="button" className="link-btn" onClick={() => openConfluence(published.webui)}>
            Open “{published.title}”
          </button>
        </div>
      )}
      {error && <div className="banner error">{error}</div>}
      <pre className="code-pre tall">{dossier ? dossier.markdown : 'Generating…'}</pre>
    </div>
  );
}
