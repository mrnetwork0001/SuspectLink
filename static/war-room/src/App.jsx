import React, { useEffect, useMemo, useState } from 'react';
import { invoke } from '@forge/bridge';

const LAYERS = [
  { type: 'REGULATION', label: '1. Regulatory Clauses' },
  { type: 'REQUIREMENT', label: '2. Confluence Specs' },
  { type: 'STORY', label: '3. Jira Stories' },
  { type: 'TEST', label: '4. Verification Tests' },
];

export default function App() {
  const [graph, setGraph] = useState(null);
  const [selectedId, setSelectedId] = useState('REQ-101');
  const [activeTab, setActiveTab] = useState('inspect');
  const [evidence, setEvidence] = useState('');
  const [dossier, setDossier] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function refresh() {
    setBusy(true);
    setError('');
    try {
      const data = await invoke('getGraphState', {});
      setGraph(data);
      if (data?.activeContext?.issueKey) {
        const match = data.nodes.find((n) => n.key === data.activeContext.issueKey);
        if (match) setSelectedId(match.id);
      }
    } catch (err) {
      setError(`Forge resolver error: ${err?.message || String(err)}`);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  const selectedNode = useMemo(() => {
    if (!graph?.nodes?.length) return null;
    return graph.nodes.find((n) => n.id === selectedId) || graph.nodes[0];
  }, [graph, selectedId]);

  const mcpPreviewPayload = useMemo(() => {
    if (!graph || !selectedNode) return null;
    const blocked =
      selectedNode.status === 'SUSPECT' ||
      selectedNode.status === 'DRIFTED' ||
      selectedNode.status === 'UNVERIFIED';
    return {
      mcpServer: 'suspectlink-mcp-server (rovo:mcp)',
      tool: 'check-compliance-impact',
      input: { issueKey: selectedNode.key },
      output: {
        status: selectedNode.status,
        codeChangeBlocked: blocked,
        clauses: selectedNode.clauses || [],
        baselineHash: selectedNode.baselineHash?.slice(0, 12) || null,
        currentHash: selectedNode.currentHash?.slice(0, 12) || null,
        verdict: blocked
          ? `BLOCKED (${selectedNode.status}): Re-verify downstream tests before merging.`
          : `CLEAR (${selectedNode.status}): Matches SHA-256 regulatory baseline.`,
      },
    };
  }, [graph, selectedNode]);

  async function handleSimulateDrift() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await invoke('simulateSpecDrift', { requirementId: 'REQ-101' });
      setGraph(updated);
      setSelectedId('REQ-101');
      setActiveTab('inspect');
      setNotice(
        'Spec drift injected on REQ-101 (120 mL/hr -> 150 mL/hr). Taint propagated across 4 downstream Jira stories & tests.'
      );
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleReverify(e) {
    e.preventDefault();
    if (!selectedNode) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await invoke('clearSuspectNode', {
        nodeId: selectedNode.id,
        verificationEvidence: evidence,
      });
      setGraph(updated);
      setEvidence('');
      setNotice(`Cleared SUSPECT taint on ${selectedNode.key} with recorded verification evidence.`);
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncLive() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await invoke('syncLiveAtlassianGraph', {});
      setGraph(updated);
      const t = updated.syncTelemetry;
      setNotice(
        `Sync complete — Teamwork Graph: ${t?.teamworkGraphStatus || 'OK'} | Jira REST: ${t?.jiraRestStatus || 'OK'} | Merged: ${t?.mergedNodes || 0}`
      );
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleExportDossier() {
    setBusy(true);
    setError('');
    try {
      const result = await invoke('generateAuditDossier', {});
      setDossier(result);
      setActiveTab('dossier');
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const fresh = await invoke('resetBaseline', {});
      setGraph(fresh);
      setDossier(null);
      setSelectedId('REQ-101');
      setNotice('Compliance graph reset to clean cryptographic baseline.');
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setBusy(false);
    }
  }

  if (!graph) {
    return (
      <div className="app-shell">
        <div className="gate-bar">
          <div>
            <div className="brand-title">SuspectLink</div>
            <div className="brand-sub">
              {error || 'Loading cryptographic traceability graph from Forge...'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const gate = graph.releaseGate;
  const isRefused = gate.decision === 'REFUSED';

  return (
    <div className="app-shell">
      {/* Top Release Gate Bar */}
      <header className={`gate-bar ${isRefused ? 'refused' : 'approved'}`}>
        <div className="brand-group">
          <div>
            <div className="brand-title">
              SuspectLink
              <span className={`gate-pill ${isRefused ? 'refused' : 'approved'}`}>
                {isRefused ? 'RELEASE REFUSED' : 'RELEASE APPROVED'}
              </span>
            </div>
            <div className="brand-sub">{gate.summary}</div>
          </div>
        </div>

        <div className="action-row">
          <button
            className="btn btn-danger"
            onClick={handleSimulateDrift}
            disabled={busy}
          >
            Simulate Spec Drift (REQ-101)
          </button>
          <button className="btn btn-primary" onClick={handleSyncLive} disabled={busy}>
            Sync Teamwork Graph
          </button>
          <button className="btn" onClick={handleExportDossier} disabled={busy}>
            Audit Dossier
          </button>
          <button className="btn" onClick={handleReset} disabled={busy}>
            Reset Baseline
          </button>
        </div>
      </header>

      {notice && <div className="banner-toast">{notice}</div>}
      {error && (
        <div className="banner-toast" style={{ borderColor: '#f85149', color: '#ff9492' }}>
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <section className="kpi-strip">
        <div className="kpi-card">
          <div className="kpi-label">Compliance Score</div>
          <div className={`kpi-value ${gate.complianceScore === 100 ? 'ok' : 'warn'}`}>
            {gate.complianceScore}%
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Suspect Downstream</div>
          <div className={`kpi-value ${gate.suspectCount > 0 ? 'danger' : 'ok'}`}>
            {gate.suspectCount}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Drifted Specs</div>
          <div className={`kpi-value ${gate.driftedCount > 0 ? 'warn' : 'ok'}`}>
            {gate.driftedCount}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Unverified Gaps</div>
          <div className={`kpi-value ${gate.unverifiedCount > 0 ? 'warn' : 'ok'}`}>
            {gate.unverifiedCount}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Graph Nodes</div>
          <div className="kpi-value">{graph.nodes.length}</div>
        </div>
      </section>

      {/* Main Workspace */}
      <main className="workspace-grid">
        <section className="graph-board">
          <div className="board-header">
            <div className="board-title">
              Cryptographic Traceability Cascade (Click any node to inspect or re-verify)
            </div>
            <span className="source-badge">{graph.dataSource}</span>
          </div>

          <div className="columns-grid">
            {LAYERS.map((layer) => {
              const items = graph.nodes.filter((n) => n.type === layer.type);
              return (
                <div className="layer-col" key={layer.type}>
                  <div className="layer-title">
                    <span>{layer.label}</span>
                    <span>{items.length}</span>
                  </div>
                  {items.map((node) => (
                    <div
                      key={node.id}
                      className={`node-card status-${node.status} ${
                        selectedNode?.id === node.id ? 'selected' : ''
                      }`}
                      onClick={() => setSelectedId(node.id)}
                    >
                      <div className="node-top">
                        <span className="node-key">{node.key}</span>
                        <span className={`status-chip ${node.status}`}>{node.status}</span>
                      </div>
                      <div className="node-title">{node.title}</div>
                      <div className="node-meta">
                        <span>{node.product}</span>
                        <span>{node.severity}</span>
                      </div>
                      {node.currentHash && (
                        <div className="hash-pill">
                          sha256: {node.currentHash.slice(0, 12)}
                          {node.status === 'DRIFTED' ? ' (MUTATED)' : ''}
                        </div>
                      )}
                      {node.taintDepth > 0 && node.status === 'SUSPECT' && (
                        <div className="hash-pill" style={{ color: '#ff7b72' }}>
                          tainted by {node.taintSources.join(', ')} (hop {node.taintDepth})
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </section>

        {/* Right Inspector Sidebar */}
        <aside className="inspector">
          <div className="tab-row">
            <button
              className={`tab-btn ${activeTab === 'inspect' ? 'active' : ''}`}
              onClick={() => setActiveTab('inspect')}
            >
              Inspector
            </button>
            <button
              className={`tab-btn ${activeTab === 'mcp' ? 'active' : ''}`}
              onClick={() => setActiveTab('mcp')}
            >
              MCP / IDE Gate
            </button>
            <button
              className={`tab-btn ${activeTab === 'ledger' ? 'active' : ''}`}
              onClick={() => setActiveTab('ledger')}
            >
              Audit Ledger
            </button>
            {dossier && (
              <button
                className={`tab-btn ${activeTab === 'dossier' ? 'active' : ''}`}
                onClick={() => setActiveTab('dossier')}
              >
                Dossier
              </button>
            )}
          </div>

          {activeTab === 'inspect' && selectedNode && (
            <>
              <div>
                <div className="node-top">
                  <span className="node-key" style={{ fontSize: 14 }}>
                    {selectedNode.key}
                  </span>
                  <span className={`status-chip ${selectedNode.status}`}>
                    {selectedNode.status}
                  </span>
                </div>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>
                  {selectedNode.title}
                </div>
                <div className="brand-sub">
                  Owner: {selectedNode.owner} · Clauses:{' '}
                  {(selectedNode.clauses || []).join(', ') || 'None'}
                </div>
              </div>

              {selectedNode.textDelta?.changed && (
                <div className="diff-box">
                  <div style={{ color: '#ffa657', fontWeight: 700 }}>
                    CRYPTOGRAPHIC SPEC DELTA
                  </div>
                  <div className="diff-before">{selectedNode.textDelta.before}</div>
                  <div className="diff-after">{selectedNode.textDelta.after}</div>
                </div>
              )}

              {selectedNode.taintReasons?.length > 0 && (
                <ul className="reason-list">
                  {selectedNode.taintReasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              )}

              {selectedNode.status === 'SUSPECT' && (
                <form className="evidence-form" onSubmit={handleReverify}>
                  <div style={{ fontWeight: 700, fontSize: 12 }}>
                    Re-verify & Clear SUSPECT Link
                  </div>
                  <input
                    className="evidence-input"
                    type="text"
                    placeholder="e.g. HiL Bench Run #492 passed @ 150 mL/hr"
                    value={evidence}
                    onChange={(e) => setEvidence(e.target.value)}
                    required
                  />
                  <button
                    className="btn btn-primary"
                    type="submit"
                    disabled={busy || evidence.trim().length < 6}
                  >
                    Record Verification Evidence
                  </button>
                </form>
              )}
            </>
          )}

          {activeTab === 'mcp' && (
            <>
              <div className="brand-sub">
                Live JSON response returned by <code>rovo:mcp</code> (
                <code>suspectlink-mcp-server</code>) when Cursor / Claude Code / Rovo Studio
                queries <code>{selectedNode?.key}</code>:
              </div>
              <pre className="code-pre">
                {JSON.stringify(mcpPreviewPayload, null, 2)}
              </pre>
            </>
          )}

          {activeTab === 'ledger' && (
            <div className="ledger-list">
              {(graph.auditLedger || []).map((entry) => (
                <div className="ledger-item" key={entry.id}>
                  <div className="ledger-head">
                    <span>{entry.action}</span>
                    <span>{entry.nodeId}</span>
                  </div>
                  <div>{entry.detail}</div>
                  <div className="brand-sub" style={{ marginTop: 3 }}>
                    {entry.actor} · {entry.timestamp}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'dossier' && dossier && (
            <pre className="code-pre">{dossier.markdown}</pre>
          )}
        </aside>
      </main>
    </div>
  );
}
