import React, { useState } from 'react';

const CONCRETE = /https?:\/\/\S+|#\d+|\b[A-Z][A-Z0-9]*-\d+\b|\b(?:run|build|job|pipeline|report|record|execution|cycle|pr|mr|commit)\s*[:#]?\s*[0-9a-f]{3,}\b/i;

/** Signed re-verification (SUSPECT item) or approval (changed requirement with nothing SUSPECT left). */
export default function VerifyForm({ node, busy, onSubmit, mode = 'reverify' }) {
  const [evidence, setEvidence] = useState('');
  const trimmed = evidence.trim();
  const looksConcrete = trimmed.length >= 8 && CONCRETE.test(trimmed);

  return (
    <form
      className="evidence-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = await onSubmit(node.id, trimmed);
        if (ok) setEvidence('');
      }}
    >
      <div className="form-title">{mode === 'approve' ? `Approve change to ${node.key}` : `Re-verify ${node.key}`}</div>
      <div className="muted small">
        {mode === 'approve'
          ? 'Nothing downstream is SUSPECT. Approving makes the current text the new baseline.'
          : `Re-run the verification against the current text of ${(node.taintSources || []).join(', ')}, then record it. Your Atlassian account signs the record.`}
      </div>
      <input
        className="evidence-input"
        type="text"
        placeholder={mode === 'approve' ? 'e.g. Change board record CCB-112' : 'e.g. HiL run #4821 passed, or a test report URL'}
        value={evidence}
        onChange={(e) => setEvidence(e.target.value)}
      />
      {trimmed && !looksConcrete && (
        <div className="hint warn">Reference something an auditor can look up: a URL, run/build ID, “#123” or an issue key.</div>
      )}
      <button className="btn btn-primary" type="submit" disabled={busy || !looksConcrete}>
        {mode === 'approve' ? 'Sign approval' : 'Sign re-verification'}
      </button>
    </form>
  );
}
