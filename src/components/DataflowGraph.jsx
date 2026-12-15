import React, { useMemo } from 'react';
import { GitBranch, Plus, RefreshCw } from 'lucide-react';
import { IP_CATALOG, RUNTIME_GRAPHS } from '../core/presets.js';

/**
 * Compute clean layered coordinates for an AutoLink DAG (left-to-right).
 */
function computeDagLayout(stages, dependencies) {
  const nodes = [];
  const hasInputReady = dependencies.some((d) => d.source === 'input_ready');

  const stageNames = stages.map((s) => s.name);
  const parents = new Map();
  stageNames.forEach((n) => parents.set(n, []));

  for (const dep of dependencies) {
    if (dep.source !== 'input_ready' && parents.has(dep.destination)) {
      parents.get(dep.destination).push(dep.source);
    }
  }

  // Longest-path layer assignment (with cycle guard)
  const layerMap = new Map();
  const visiting = new Set();
  const getLayer = (name) => {
    if (layerMap.has(name)) return layerMap.get(name);
    if (visiting.has(name)) return 1;
    visiting.add(name);
    const ps = parents.get(name) || [];
    let maxParent = hasInputReady ? 0 : -1;
    for (const p of ps) {
      if (parents.has(p)) {
        maxParent = Math.max(maxParent, getLayer(p));
      }
    }
    visiting.delete(name);
    const layer = maxParent + 1;
    layerMap.set(name, layer);
    return layer;
  };

  stageNames.forEach((n) => getLayer(n));

  const layers = new Map();
  if (hasInputReady) {
    layers.set(0, [{ id: 'input_ready', kind: 'root', label: 'input_ready' }]);
  }

  for (const st of stages) {
    const l = layerMap.get(st.name) ?? 1;
    if (!layers.has(l)) layers.set(l, []);
    layers.get(l).push({
      id: st.name,
      kind: 'stage',
      label: st.name,
      stage: st,
    });
  }

  const colWidth = 238;
  const rowHeight = 104;
  const nodeW = 144;
  const nodeH = 58;
  const padX = 28;
  const padY = 34;

  const sortedLayerKeys = Array.from(layers.keys()).sort((a, b) => a - b);
  let maxRows = 1;
  sortedLayerKeys.forEach((k) => {
    maxRows = Math.max(maxRows, layers.get(k).length);
  });

  const totalHeight = Math.max(240, maxRows * rowHeight + padY * 2);
  const posMap = new Map();

  sortedLayerKeys.forEach((k, colIdx) => {
    const colNodes = layers.get(k);
    const colH = colNodes.length * rowHeight;
    const startY = (totalHeight - colH) / 2 + (rowHeight - nodeH) / 2;
    colNodes.forEach((n, rowIdx) => {
      const w = n.kind === 'root' ? 116 : nodeW;
      const h = n.kind === 'root' ? 42 : nodeH;
      const x = padX + colIdx * colWidth;
      const y = startY + rowIdx * rowHeight + (n.kind === 'root' ? 8 : 0);
      const item = { ...n, x, y, w, h };
      nodes.push(item);
      posMap.set(n.id, item);
    });
  });

  const totalWidth = Math.max(460, sortedLayerKeys.length * colWidth + padX * 2);
  return { nodes, posMap, width: totalWidth, height: totalHeight };
}

export default function DataflowGraph({
  spec,
  selection,
  onSelect,
  onAddStage,
  onAddDependency,
  onLoadRuntimeGraph,
}) {
  const instances = spec.communication?.instances || {};
  const stages = spec.communication?.stages || [];
  const dependencies = spec.communication?.dependencies || [];
  const buffers = spec.communication?.buffers || {};

  const layout = useMemo(
    () => computeDagLayout(stages, dependencies),
    [stages, dependencies],
  );

  const handleQuickAddEdge = () => {
    if (stages.length === 0) return;
    const src = stages.length >= 2 ? stages[stages.length - 2].name : 'input_ready';
    const dst = stages[stages.length - 1].name;
    onAddDependency({
      source: src,
      destination: dst,
      size_bytes: src === 'input_ready' ? undefined : 128,
    });
  };

  return (
    <section className="pane">
      <div className="pane-header">
        <div className="pane-title">
          <GitBranch size={15} color="#34d399" />
          <span>AutoLink Dataflow Graph</span>
          <span className="pane-subtitle">
            {stages.length} stages · {dependencies.length} edges
          </span>
        </div>

        <div className="dag-toolbar">
          <button type="button" className="btn btn-sm" onClick={onAddStage}>
            <Plus size={12} />
            Stage
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleQuickAddEdge}
            disabled={stages.length === 0}
          >
            <Plus size={12} />
            Edge
          </button>
          <select
            className="field-select"
            style={{ width: 'auto', padding: '4px 8px', fontSize: 11 }}
            value=""
            onChange={(e) => {
              if (e.target.value && RUNTIME_GRAPHS[e.target.value]) {
                onLoadRuntimeGraph(RUNTIME_GRAPHS[e.target.value]);
              }
            }}
            aria-label="Hot-swap Runtime Graph"
          >
            <option value="">Hot-Swap Runtime Graph…</option>
            {Object.values(RUNTIME_GRAPHS).map((g) => (
              <option key={g.name} value={g.name}>
                {g.name} — {g.description}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="pane-body">
        <div className="dag-svg-wrap">
          <svg
            width={layout.width}
            height={layout.height}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            style={{ display: 'block', minWidth: '100%' }}
          >
            <defs>
              <marker
                id="arrow-default"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
              </marker>
              <marker
                id="arrow-active"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
              </marker>
            </defs>

            {/* Edges */}
            {dependencies.map((dep, idx) => {
              const sNode = layout.posMap.get(dep.source);
              const dNode = layout.posMap.get(dep.destination);
              if (!sNode || !dNode) return null;

              const x1 = sNode.x + sNode.w;
              const y1 = sNode.y + sNode.h / 2;
              const x2 = dNode.x;
              const y2 = dNode.y + dNode.h / 2;
              const dx = Math.max(36, Math.abs(x2 - x1) * 0.45);
              const pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

              const isSelected =
                selection?.kind === 'dependency' && selection.id === idx;

              const parts = [];
              if (dep.buffer) parts.push(`buf:${dep.buffer}`);
              else if (dep.size_bytes) parts.push(`${dep.size_bytes}B`);
              if (dep.format || dep.source_format) {
                parts.push(dep.format || dep.source_format);
              }
              if (dep.destination_offset) {
                parts.push(`+${dep.destination_offset}`);
              }
              const edgeLabel = parts.join(' · ');
              const midX = (x1 + x2) / 2;
              const midY = (y1 + y2) / 2 - 8;

              return (
                <g
                  key={`${dep.source}-${dep.destination}-${idx}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelect({ kind: 'dependency', id: idx })}
                >
                  {/* Fat invisible hit target */}
                  <path d={pathD} fill="none" stroke="transparent" strokeWidth="14" />
                  <path
                    d={pathD}
                    fill="none"
                    stroke={isSelected ? '#38bdf8' : dep.buffer ? '#a855f7' : '#475569'}
                    strokeWidth={isSelected ? 2.5 : 1.75}
                    strokeDasharray={dep.source === 'input_ready' ? '5 4' : undefined}
                    markerEnd={isSelected ? 'url(#arrow-active)' : 'url(#arrow-default)'}
                  />
                  {edgeLabel ? (
                    <g transform={`translate(${midX}, ${midY})`}>
                      <rect
                        x={-edgeLabel.length * 3.4 - 6}
                        y={-9}
                        width={edgeLabel.length * 6.8 + 12}
                        height={16}
                        rx={4}
                        fill="#0f172a"
                        stroke={isSelected ? '#38bdf8' : 'rgba(148,163,184,0.28)'}
                        strokeWidth="1"
                      />
                      <text
                        textAnchor="middle"
                        y="2.5"
                        fill={isSelected ? '#7dd3fc' : '#cbd5e1'}
                        fontSize="9.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {edgeLabel}
                      </text>
                    </g>
                  ) : null}
                </g>
              );
            })}

            {/* Nodes */}
            {layout.nodes.map((node) => {
              if (node.kind === 'root') {
                return (
                  <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
                    <rect
                      width={node.w}
                      height={node.h}
                      rx={21}
                      fill="rgba(56, 189, 248, 0.12)"
                      stroke="#38bdf8"
                      strokeWidth="1.5"
                      strokeDasharray="4 3"
                    />
                    <text
                      x={node.w / 2}
                      y={node.h / 2 + 4}
                      textAnchor="middle"
                      fill="#7dd3fc"
                      fontSize="11.5"
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      input_ready
                    </text>
                  </g>
                );
              }

              const st = node.stage;
              const inst = instances[st.endpoint];
              const cat = inst ? IP_CATALOG[inst.type] : null;
              const color = cat ? cat.color : '#f43f5e';
              const isSelected =
                selection?.kind === 'stage' && selection.id === st.name;

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelect({ kind: 'stage', id: st.name })}
                >
                  <rect
                    width={node.w}
                    height={node.h}
                    rx={9}
                    fill="#151e30"
                    stroke={isSelected ? '#38bdf8' : color}
                    strokeWidth={isSelected ? 2.4 : 1.5}
                  />
                  {/* Left color accent strip */}
                  <rect width={5} height={node.h} rx={2} fill={color} />

                  <text
                    x={14}
                    y={23}
                    fill="#f8fafc"
                    fontSize="12.5"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {st.name}
                  </text>

                  <text
                    x={14}
                    y={42}
                    fill={cat ? color : '#fb7185'}
                    fontSize="10.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    @{st.endpoint}
                    {st.jobs && st.jobs > 1 ? ` · ${st.jobs} jobs` : ''}
                  </text>

                  {st.output?.buffer ? (
                    <g transform={`translate(${node.w - 46}, 6)`}>
                      <rect
                        width={40}
                        height={15}
                        rx={4}
                        fill="rgba(168, 85, 247, 0.2)"
                        stroke="#a855f7"
                        strokeWidth="1"
                      />
                      <text
                        x={20}
                        y={11}
                        textAnchor="middle"
                        fill="#e9d5ff"
                        fontSize="8.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        DRAM
                      </text>
                    </g>
                  ) : null}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Named Buffers Summary (if any) */}
        {Object.keys(buffers).length > 0 ? (
          <div className="mem-map-box">
            <div className="mem-map-header">
              <span>Named Runtime Graph Buffers (DRAM / SPM)</span>
              <span>{Object.keys(buffers).length} declared</span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {Object.entries(buffers).map(([bName, bInfo]) => (
                <div
                  key={bName}
                  className="ip-meta-chip"
                  style={{ borderColor: 'rgba(168, 85, 247, 0.45)', color: '#e9d5ff' }}
                >
                  {bName}: {bInfo.size_bytes}B ({bInfo.format || 'raw'}) → {bInfo.address}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="dag-legend">
          <span>
            Click any <strong>stage</strong> to highlight its physical IP &amp; edit bindings.
            Click any <strong>edge</strong> to edit payload bytes/format.
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <RefreshCw size={11} />
            Runtime graph hot-swap keeps hardware RTL unchanged
          </span>
        </div>
      </div>
    </section>
  );
}
