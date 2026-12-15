import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';

const LAYERS = [
  { type: 'REGULATION', label: 'Regulations' },
  { type: 'REQUIREMENT', label: 'Requirements' },
  { type: 'STORY', label: 'Stories' },
  { type: 'TEST', label: 'Verification tests' },
];

const PROBLEM = new Set(['SUSPECT', 'DRIFTED', 'UNVERIFIED', 'ORPHANED']);

/**
 * Four-column traceability graph with SVG connectors. Edges are measured from the rendered cards,
 * so the layout stays plain CSS grid and the lines follow it on resize.
 */
export default function Graph({ graph, selectedId, onSelect }) {
  const [problemsOnly, setProblemsOnly] = useState(false);
  const canvasRef = useRef(null);
  const cardRefs = useRef(new Map());
  const [paths, setPaths] = useState([]);

  const visibleIds = useMemo(() => {
    if (!problemsOnly) return new Set(graph.nodes.map((n) => n.id));
    const ids = new Set(graph.nodes.filter((n) => PROBLEM.has(n.status)).map((n) => n.id));
    // keep the requirements that taint visible items so the cascade still reads left to right
    for (const n of graph.nodes) for (const s of n.taintSources || []) if (ids.has(n.id)) ids.add(s);
    return ids;
  }, [graph, problemsOnly]);

  const related = useMemo(() => {
    const ids = new Set([selectedId]);
    for (const e of graph.edges) {
      if (e.from === selectedId) ids.add(e.to);
      if (e.to === selectedId) ids.add(e.from);
    }
    return ids;
  }, [graph, selectedId]);

  const measure = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const base = canvas.getBoundingClientRect();
    const next = [];
    for (const e of graph.edges) {
      const a = cardRefs.current.get(e.from);
      const b = cardRefs.current.get(e.to);
      if (!a || !b) continue;
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const x1 = ra.right - base.left;
      const y1 = ra.top + ra.height / 2 - base.top;
      const x2 = rb.left - base.left;
      const y2 = rb.top + rb.height / 2 - base.top;
      const dx = Math.max(24, (x2 - x1) / 2);
      next.push({
        key: `${e.from}>${e.to}`,
        d: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`,
        tainted: e.tainted,
        active: e.from === selectedId || e.to === selectedId,
      });
    }
    setPaths(next);
  }, [graph, selectedId]);

  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(() => measure());
    if (canvasRef.current) ro.observe(canvasRef.current);
    return () => ro.disconnect();
  }, [measure, visibleIds]);

  const layers = LAYERS.filter((l) => l.type !== 'REGULATION' || graph.nodes.some((n) => n.type === 'REGULATION'));
  const problemCount = graph.nodes.filter((n) => PROBLEM.has(n.status)).length;

  return (
    <section className="graph-board">
      <div className="board-header">
        <div className="board-title">Traceability cascade</div>
        <div className="board-tools">
          <label className="toggle">
            <input type="checkbox" checked={problemsOnly} onChange={(e) => setProblemsOnly(e.target.checked)} />
            Problems only ({problemCount})
          </label>
          <span className="source-badge">{graph.dataSource}</span>
        </div>
      </div>

      <div className="graph-canvas" ref={canvasRef}>
        <svg className="edge-layer" aria-hidden="true">
          {paths.map((p) => (
            <path key={p.key} d={p.d} className={`edge ${p.tainted ? 'tainted' : ''} ${p.active ? 'active' : ''}`} />
          ))}
        </svg>
        <div className="columns-grid" style={{ gridTemplateColumns: `repeat(${layers.length}, minmax(0, 1fr))` }}>
          {layers.map((layer) => {
            const items = graph.nodes.filter((n) => n.type === layer.type && visibleIds.has(n.id));
            return (
              <div className="layer-col" key={layer.type}>
                <div className="layer-title">
                  <span>{layer.label}</span>
                  <span>{items.length}</span>
                </div>
                {items.length === 0 && <div className="layer-empty">None</div>}
                {items.map((node) => (
                  <button
                    type="button"
                    key={node.id}
                    ref={(el) => (el ? cardRefs.current.set(node.id, el) : cardRefs.current.delete(node.id))}
                    className={`node-card status-${node.status} ${selectedId === node.id ? 'selected' : ''} ${
                      selectedId && !related.has(node.id) ? 'dim' : ''
                    }`}
                    onClick={() => onSelect(node.id)}
                  >
                    <div className="node-top">
                      <span className="node-key">{node.key}</span>
                      <span className={`status-chip ${node.status}`}>{node.status}</span>
                    </div>
                    <div className="node-title">{node.title}</div>
                    <div className="node-meta">
                      <span className={`src src-${node.source}`}>{node.source === 'demo' ? 'demo' : node.product}</span>
                      <span>{node.severity}</span>
                    </div>
                    {node.type === 'REQUIREMENT' && node.currentHash && (
                      <div className="hash-pill">
                        sha256 {node.currentHash.slice(0, 10)}
                        {node.status === 'DRIFTED' ? ` ≠ ${node.baselineHash.slice(0, 10)}` : ''}
                      </div>
                    )}
                    {node.status === 'SUSPECT' && (
                      <div className="hash-pill taint">tainted by {node.taintSources.join(', ')} · hop {node.taintDepth}</div>
                    )}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
