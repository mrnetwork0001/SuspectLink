import React, { useState } from 'react';
import { openConfluence, timeAgo } from '../api';

export default function SourcesPanel({ graph, busy, run }) {
  const [page, setPage] = useState('');
  const sources = graph.specSources || [];
  const jira = graph.jiraSync;

  return (
    <div className="sources">
      <section className="setup-step">
        <div className="step-head">
          <span className="step-num">1</span> Confluence spec pages
        </div>
        <p className="muted small">
          Write requirements one per paragraph or table row, e.g. <code>REQ-101: The pump MUST …</code>. Every requirement is
          hashed; edits are picked up from Confluence events and an hourly re-check.
        </p>
        {sources.length === 0 && <div className="empty">No spec pages linked yet.</div>}
        {sources.map((s) => (
          <div className="source-row" key={s.pageId}>
            <div>
              <button type="button" className="link-btn" onClick={() => openConfluence(s.webui)}>
                {s.title}
              </button>
              <div className="muted small">
                v{s.version} · {s.requirementCount} requirement(s) · checked {timeAgo(s.lastSyncedAt)}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => run('unlinkSpecPage', { pageId: s.pageId })}
            >
              Unlink
            </button>
          </div>
        ))}
        <form
          className="inline-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run('linkSpecPage', { page })) setPage('');
          }}
        >
          <input
            className="evidence-input"
            placeholder="Confluence page URL or ID"
            value={page}
            onChange={(e) => setPage(e.target.value)}
          />
          <button className="btn btn-primary" type="submit" disabled={busy || !page.trim()}>
            Link
          </button>
        </form>
        <button type="button" className="btn" disabled={busy} onClick={() => run('createSampleSpecPage')}>
          Create a sample spec page in Confluence
        </button>
      </section>

      <section className="setup-step">
        <div className="step-head">
          <span className="step-num">2</span> Jira stories and tests
        </div>
        <p className="muted small">
          Label an issue with a requirement ID (<code>REQ-101</code>) to trace it. Issues whose type contains “Test”, or
          labelled <code>verification-test</code>, are tests; link a test to a traced story to verify that story. SUSPECT
          issues get a comment and the <code>suspectlink-suspect</code> label.
        </p>
        {jira ? (
          <div className="muted small">
            Last sync {timeAgo(jira.lastSyncAt)}: {jira.traced} traced issue(s), {jira.links} link(s)
            {jira.unknownRequirements?.length ? `; unknown requirement labels ${jira.unknownRequirements.join(', ')}` : ''}.
          </div>
        ) : (
          <div className="empty">Not synced yet.</div>
        )}
        <div className="btn-row">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run('syncAll')}>
            Sync now
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => run('createDemoJiraIssues')}>
            Create demo stories &amp; tests
          </button>
        </div>
      </section>

      <section className="setup-step">
        <div className="step-head">
          <span className="step-num">3</span> Ask Rovo or your IDE
        </div>
        <p className="muted small">
          The <strong>SuspectLink Compliance Auditor</strong> agent and the <strong>SuspectLink Compliance MCP</strong> server
          expose the same four tools. See the MCP / IDE tab for the exact response your coding agent receives.
        </p>
      </section>
    </div>
  );
}
