import React, { useCallback, useEffect, useState } from 'react';
import VerifyForm from './VerifyForm';
import { Signatures, TextDelta } from './Inspector';
import { STATUS_HELP, call } from '../api';

/** Compact view inside a Jira issue: is this issue's verification still valid? */
export default function IssuePanel() {
  const [graph, setGraph] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      setGraph(await call('getGraphState'));
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!graph) return <div className="panel">{error || 'Checking traceability…'}</div>;

  if (graph.untrackedProject) {
    return (
      <div className="panel">
        <div className="panel-head">
          <span className="node-key big">{graph.activeContext.issueKey}</span>
          <span className="status-chip">NOT SET UP</span>
        </div>
        <p className="muted small">
          SuspectLink is not tracking project {graph.activeContext.projectKey}. Open <strong>Apps → SuspectLink Traceability</strong>{' '}
          in this project to link a Confluence spec and start tracing.
        </p>
      </div>
    );
  }

  const inspection = graph.activeIssueInspection;
  const issueKey = graph.activeContext.issueKey;

  if (!inspection?.found) {
    const reqs = graph.nodes.filter((n) => n.type === 'REQUIREMENT' && n.status !== 'RETIRED').map((n) => n.key);
    return (
      <div className="panel">
        <div className="panel-head">
          <span className="node-key big">{issueKey}</span>
          <span className="status-chip">NOT TRACED</span>
        </div>
        <p className="muted small">
          This issue is not traced to a requirement. Add a label with the requirement ID it implements or verifies
          {reqs.length ? ` (${reqs.slice(0, 8).join(', ')}${reqs.length > 8 ? ', …' : ''})` : ''}, or link it as a test to a
          traced story. SuspectLink picks the change up automatically.
        </p>
      </div>
    );
  }

  const node = graph.nodes.find((n) => n.key === inspection.node.key);
  const upstreamReqs = graph.nodes.filter((n) => node.taintSources.includes(n.id));

  return (
    <div className="panel">
      <div className="panel-head">
        <span className="node-key big">{node.key}</span>
        <span className={`status-chip ${node.status}`}>{node.status}</span>
      </div>
      <div className={`verdict ${inspection.codeChangeBlocked ? 'blocked' : 'clear'}`}>{inspection.verdict}</div>
      <div className="muted small">{STATUS_HELP[node.status]}</div>

      {node.taintReasons.length > 0 && (
        <ul className="reason-list">
          {node.taintReasons.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      )}

      {upstreamReqs.map((req) => (
        <div key={req.id}>
          <div className="req-label">
            {req.key} · {req.status}
            {req.clauses?.length ? ` · ${req.clauses.join(', ')}` : ''}
          </div>
          <TextDelta delta={req.textDelta} />
        </div>
      ))}

      {inspection.upstream.length > 0 && (
        <div className="muted small">Traced from: {inspection.upstream.map((u) => `${u.key} (${u.status})`).join(', ')}</div>
      )}
      {inspection.downstream.length > 0 && (
        <div className="muted small">Verified by: {inspection.downstream.map((d) => `${d.key} (${d.status})`).join(', ')}</div>
      )}

      {node.status === 'SUSPECT' && (
        <VerifyForm
          node={node}
          busy={busy}
          onSubmit={async (nodeId, verificationEvidence) => {
            setBusy(true);
            setError('');
            try {
              const data = await call('clearSuspectNode', { nodeId, verificationEvidence });
              setGraph(data.graph);
              setNotice(`Re-verification of ${node.key} signed and recorded.`);
              return true;
            } catch (e) {
              setError(e.message);
              return false;
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
      {notice && <div className="banner">{notice}</div>}
      {error && <div className="banner error">{error}</div>}
      <Signatures signatures={node.signatures} />
      <div className="muted small">
        Project release gate: <strong>{graph.releaseGate.decision}</strong>
      </div>
    </div>
  );
}
