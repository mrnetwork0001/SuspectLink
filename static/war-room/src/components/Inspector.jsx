import React from 'react';
import VerifyForm from './VerifyForm';
import { STATUS_HELP, openConfluence, openIssue, timeAgo } from '../api';

export function TextDelta({ delta }) {
  if (!delta?.changed) return null;
  return (
    <div className="diff-box">
      <div className="diff-label">Approved baseline</div>
      <div className="diff-before">{delta.before || '(empty)'}</div>
      <div className="diff-label">Current spec text</div>
      <div className="diff-after">{delta.after || '(requirement removed from the page)'}</div>
    </div>
  );
}

export function Signatures({ signatures }) {
  if (!signatures?.length) return null;
  return (
    <div className="sig-list">
      <div className="section-label">Signed records</div>
      {signatures
        .slice(-4)
        .reverse()
        .map((s, i) => (
          <div className="sig" key={i}>
            <div>{s.meaning}</div>
            <div className="muted small">
              {s.signerName} via {s.via} · {timeAgo(s.signedAt)} · evidence: {s.evidence}
            </div>
          </div>
        ))}
    </div>
  );
}

export default function Inspector({ graph, node, busy, onVerify, onSimulate }) {
  if (!node) return <div className="muted">Select an item in the graph.</div>;
  const suspectFromThis = graph.nodes.filter((n) => n.status === 'SUSPECT' && n.taintSources.includes(node.id));
  const canApprove = node.type === 'REQUIREMENT' && node.status === 'DRIFTED' && suspectFromThis.length === 0;

  return (
    <div className="inspector-body">
      <div>
        <div className="node-top">
          <span className="node-key big">{node.key}</span>
          <span className={`status-chip ${node.status}`}>{node.status}</span>
        </div>
        <div className="inspector-title">{node.title}</div>
        <div className="muted small">{STATUS_HELP[node.status]}</div>
        <div className="meta-grid">
          <span>Owner</span>
          <span>{node.owner || '—'}</span>
          <span>Severity</span>
          <span>{node.severity}</span>
          <span>Clauses</span>
          <span>{(node.clauses || []).join(', ') || '—'}</span>
          <span>Source</span>
          <span>
            {node.source === 'jira' && (
              <button type="button" className="link-btn" onClick={() => openIssue(node.key)}>
                Open {node.key} in Jira
              </button>
            )}
            {node.source === 'confluence' && (
              <button type="button" className="link-btn" onClick={() => openConfluence(node.sourceUrl)}>
                {node.sourcePageTitle} v{node.sourcePageVersion}
              </button>
            )}
            {node.source === 'demo' && 'Demo data'}
          </span>
          {node.lastVerifiedAt && (
            <>
              <span>Last verified</span>
              <span>{timeAgo(node.lastVerifiedAt)}</span>
            </>
          )}
        </div>
      </div>

      <TextDelta delta={node.textDelta} />

      {node.taintReasons?.length > 0 && (
        <ul className="reason-list">
          {node.taintReasons.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      )}

      {node.type === 'REQUIREMENT' && node.status === 'DRIFTED' && suspectFromThis.length > 0 && (
        <div className="callout">
          Blast radius: <strong>{suspectFromThis.map((n) => n.key).join(', ')}</strong> must be re-verified. The new text is
          approved automatically once they are.
        </div>
      )}

      {node.status === 'SUSPECT' && <VerifyForm node={node} busy={busy} onSubmit={onVerify} />}
      {canApprove && <VerifyForm node={node} busy={busy} onSubmit={onVerify} mode="approve" />}

      {node.type === 'REQUIREMENT' && node.source === 'demo' && node.status !== 'DRIFTED' && (
        <button className="btn btn-danger" type="button" disabled={busy} onClick={() => onSimulate(node.id)}>
          Simulate a spec edit on {node.key} (demo)
        </button>
      )}

      <Signatures signatures={node.signatures} />
    </div>
  );
}
