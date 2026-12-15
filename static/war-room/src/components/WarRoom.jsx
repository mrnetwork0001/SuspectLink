import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Graph from './Graph';
import Inspector from './Inspector';
import SourcesPanel from './SourcesPanel';
import { DossierTab, LedgerTab, McpTab } from './Tabs';
import { call, openIssue } from '../api';

function describeNotifications(n) {
  if (!n) return '';
  const parts = [];
  if (n.commented?.length) parts.push(`Jira notified: ${n.commented.join(', ')}`);
  if (n.errors?.length) parts.push(`Jira notification errors: ${n.errors.join('; ')}`);
  return parts.length ? ` ${parts.join('. ')}.` : '';
}

export default function WarRoom() {
  const [graph, setGraph] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [tab, setTab] = useState(() => new URLSearchParams(window.location.search).get('tab') || 'inspect');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [queue, setQueue] = useState(null);
  const [confirmReset, setConfirmReset] = useState(null);

  const projectKey = graph?.projectKey;

  /** Run a resolver that may return { graph, message, notifications, telemetry, warnings }. */
  const run = useCallback(
    async (name, payload = {}) => {
      setBusy(true);
      setError('');
      setNotice('');
      try {
        const data = await call(name, { projectKey, ...payload });
        if (data?.graph) setGraph(data.graph);
        let msg = data?.message || '';
        if (data?.telemetry) {
          const t = data.telemetry;
          msg = `Synced ${t.specPages.length} spec page(s)${t.jira ? ` and ${t.jira.traced} Jira issue(s)` : ''}.`;
          if (t.errors.length) setError(t.errors.join(' · '));
          msg += describeNotifications(t.notifications);
        }
        msg += describeNotifications(data?.notifications);
        if (data?.warnings?.length) msg += ` Warnings: ${data.warnings.join(' ')}`;
        if (msg.trim()) setNotice(msg.trim());
        return data || true;
      } catch (err) {
        setError(err.message);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [projectKey]
  );

  useEffect(() => {
    (async () => {
      try {
        const g = await call('getGraphState');
        setGraph(g);
        const firstProblem =
          g.nodes.find((n) => n.status === 'DRIFTED') ||
          g.nodes.find((n) => n.status === 'SUSPECT') ||
          g.nodes.find((n) => n.type === 'REQUIREMENT');
        setSelectedId(firstProblem?.id || null);
        if (g.demo && !(g.specSources || []).length && !window.location.search.includes('tab=')) setTab('sources');
      } catch (err) {
        setError(err.message);
      }
    })();
  }, []);

  useEffect(() => {
    if (!projectKey) return;
    call('getMyQueue', { projectKey })
      .then(setQueue)
      .catch(() => setQueue(null));
  }, [projectKey, graph?.releaseGate?.suspectCount]);

  const selected = useMemo(() => graph?.nodes.find((n) => n.id === selectedId) || null, [graph, selectedId]);

  if (!graph) {
    return (
      <div className="app-shell">
        <div className="gate-bar">
          <div className="brand-title">SuspectLink</div>
          <div className="brand-sub">{error || 'Loading the traceability graph…'}</div>
        </div>
      </div>
    );
  }

  const gate = graph.releaseGate;
  const refused = gate.decision === 'REFUSED';

  return (
    <div className="app-shell">
      <header className={`gate-bar ${refused ? 'refused' : 'approved'}`}>
        <div>
          <div className="brand-title">
            SuspectLink · {graph.projectKey}
            <span className={`gate-pill ${refused ? 'refused' : 'approved'}`}>{refused ? 'RELEASE REFUSED' : 'RELEASE APPROVED'}</span>
          </div>
          <div className="brand-sub">{gate.summary}</div>
        </div>
        <div className="action-row">
          <button className="btn btn-primary" type="button" onClick={() => run('syncAll')} disabled={busy}>
            Sync Confluence + Jira
          </button>
          <button className="btn" type="button" onClick={() => setTab('dossier')} disabled={busy}>
            Audit dossier
          </button>
          {confirmReset ? (
            <>
              <button
                className="btn btn-danger"
                type="button"
                disabled={busy}
                onClick={async () => {
                  await run('resetWorkspace', { demo: confirmReset === 'demo' });
                  setConfirmReset(null);
                }}
              >
                Confirm: {confirmReset === 'demo' ? 'reload demo data' : 'start empty'}
              </button>
              <button className="btn btn-ghost" type="button" onClick={() => setConfirmReset(null)}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button className="btn btn-ghost" type="button" onClick={() => setConfirmReset('demo')} disabled={busy}>
                Reload demo
              </button>
              <button className="btn btn-ghost" type="button" onClick={() => setConfirmReset('empty')} disabled={busy}>
                Start empty
              </button>
            </>
          )}
        </div>
      </header>

      {graph.demo && !(graph.specSources || []).length && (
        <div className="banner">
          You are looking at <strong>demo data</strong> (an IEC 62304 infusion pump). Click any requirement and simulate an edit,
          or connect your own spec in <strong>Sources</strong>: link a Confluence page or create the sample one in one click.
        </div>
      )}
      {notice && <div className="banner">{notice}</div>}
      {error && <div className="banner error">{error}</div>}

      <section className="kpi-strip">
        <div className="kpi-card">
          <div className="kpi-label">Compliance score</div>
          <div className={`kpi-value ${gate.complianceScore === 100 ? 'ok' : 'warn'}`}>{gate.complianceScore}%</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Suspect items</div>
          <div className={`kpi-value ${gate.suspectCount ? 'danger' : 'ok'}`}>{gate.suspectCount}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Changed specs</div>
          <div className={`kpi-value ${gate.driftedCount ? 'warn' : 'ok'}`}>{gate.driftedCount}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Untested requirements</div>
          <div className={`kpi-value ${gate.unverifiedCount ? 'warn' : 'ok'}`}>{gate.unverifiedCount}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Audit trail</div>
          <div className={`kpi-value ${graph.ledgerIntegrity.valid ? 'ok' : 'danger'}`}>
            {graph.ledgerIntegrity.valid ? 'Intact' : 'Broken'}
          </div>
        </div>
      </section>

      {queue?.items?.length > 0 && (
        <div className="queue">
          <strong>Your re-verification queue</strong>
          <span className="muted small"> ({queue.source === 'TEAMWORK_GRAPH' ? 'from Teamwork Graph' : 'by Jira assignee'})</span>
          {queue.items.map((i) => (
            <button type="button" key={i.id} className="queue-item" onClick={() => setSelectedId(i.id)}>
              {i.key} <span className="muted">← {i.taintSources.join(', ')}</span>
            </button>
          ))}
        </div>
      )}

      <main className="workspace-grid">
        <Graph graph={graph} selectedId={selectedId} onSelect={(id) => { setSelectedId(id); setTab('inspect'); }} />

        <aside className="inspector">
          <div className="tab-row">
            {[
              ['inspect', 'Inspector'],
              ['sources', 'Sources'],
              ['mcp', 'MCP / IDE'],
              ['ledger', 'Audit ledger'],
              ['dossier', 'Dossier'],
            ].map(([key, label]) => (
              <button key={key} type="button" className={`tab-btn ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </div>

          {tab === 'inspect' && (
            <Inspector
              graph={graph}
              node={selected}
              busy={busy}
              onVerify={(nodeId, verificationEvidence) => run('clearSuspectNode', { nodeId, verificationEvidence })}
              onSimulate={(requirementId) => run('simulateSpecDrift', { requirementId })}
            />
          )}
          {tab === 'sources' && <SourcesPanel graph={graph} busy={busy} run={run} />}
          {tab === 'mcp' && <McpTab node={selected} projectKey={projectKey} />}
          {tab === 'ledger' && <LedgerTab graph={graph} />}
          {tab === 'dossier' && <DossierTab projectKey={projectKey} busy={busy} run={run} setBusy={setBusy} />}
          {selected?.source === 'jira' && tab === 'inspect' && (
            <button type="button" className="link-btn" onClick={() => openIssue(selected.key)}>
              Open {selected.key} in Jira →
            </button>
          )}
        </aside>
      </main>
    </div>
  );
}
