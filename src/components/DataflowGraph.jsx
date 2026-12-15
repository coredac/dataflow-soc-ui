import React, { useMemo } from 'react';
import { GitBranch, Plus, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import { IP_CATALOG, RUNTIME_GRAPHS } from '../core/presets.js';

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
    layers.set(0, [{ id: 'input_ready', kind: 'root', label: 'input_ready', col: 0 }]);
  }

  for (const st of stages) {
    const l = layerMap.get(st.name) ?? 1;
    if (!layers.has(l)) layers.set(l, []);
    layers.get(l).push({
      id: st.name,
      kind: 'stage',
      label: st.name,
      stage: st,
      col: l,
    });
  }

  const colWidth = 268;
  const rowHeight = 128;
  const nodeW = 158;
  const nodeH = 78;
  const padX = 36;
  const padY = 44;

  const sortedLayerKeys = Array.from(layers.keys()).sort((a, b) => a - b);
  let maxRows = 1;
  sortedLayerKeys.forEach((k) => {
    maxRows = Math.max(maxRows, layers.get(k).length);
  });

  const hasSkipEdge = dependencies.some((dep) => {
    const sCol = dep.source === 'input_ready' ? 0 : layerMap.get(dep.source);
    const dCol = layerMap.get(dep.destination);
    return sCol !== undefined && dCol !== undefined && dCol - sCol > 1;
  });

  const baseHeight = Math.max(300, maxRows * rowHeight + padY * 2);
  const totalHeight = hasSkipEdge ? baseHeight + 70 : baseHeight;
  const posMap = new Map();

  sortedLayerKeys.forEach((k, colIdx) => {
    const colNodes = layers.get(k);
    const colH = colNodes.length * rowHeight;
    const startY = (baseHeight - colH) / 2 + (rowHeight - nodeH) / 2;
    colNodes.forEach((n, rowIdx) => {
      const w = n.kind === 'root' ? 118 : nodeW;
      const h = n.kind === 'root' ? 42 : nodeH;
      const x = padX + colIdx * colWidth;
      const y = startY + rowIdx * rowHeight + (n.kind === 'root' ? 18 : 0);
      const item = { ...n, colIdx, x, y, w, h };
      nodes.push(item);
      posMap.set(n.id, item);
    });
  });

  const totalWidth = Math.max(700, (sortedLayerKeys.length - 1) * colWidth + nodeW + padX * 2);
  return { nodes, posMap, width: totalWidth, height: totalHeight, baseHeight };
}

export default function DataflowGraph({
  spec,
  selection,
  onSelect,
  onAddStage,
  onAddDependency,
  onLoadRuntimeGraph,
  onAmoebaAutoMap,
  onClearAssignments,
  onInspectTaskMapping,
}) {
  const instances = spec.communication?.instances || {};
  const stages = spec.communication?.stages || [];
  const dependencies = spec.communication?.dependencies || [];
  const buffers = spec.communication?.buffers || {};

  const unassignedCount = stages.filter((s) => !s.endpoint).length;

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

  const renderedEdges = useMemo(() => {
    let skipIdx = 0;
    return dependencies
      .map((dep, idx) => {
        const sNode = layout.posMap.get(dep.source);
        const dNode = layout.posMap.get(dep.destination);
        if (!sNode || !dNode) return null;

        const isSkip = dNode.colIdx - sNode.colIdx > 1;
        let pathD;
        let labelX;
        let labelY;

        if (isSkip) {
          const x1 = sNode.x + sNode.w / 2;
          const y1 = sNode.y + sNode.h;
          const x2 = dNode.x + dNode.w / 2;
          const y2 = dNode.y + dNode.h;
          const arcY = layout.baseHeight + 26 + skipIdx * 24;
          skipIdx++;
          pathD = `M ${x1} ${y1} C ${x1} ${arcY}, ${x2} ${arcY}, ${x2} ${y2}`;
          labelX = (x1 + x2) / 2;
          labelY = arcY - 6;
        } else {
          const x1 = sNode.x + sNode.w;
          const y1 = sNode.y + sNode.h / 2;
          const x2 = dNode.x;
          const y2 = dNode.y + dNode.h / 2;
          const dx = Math.max(40, Math.abs(x2 - x1) * 0.45);
          pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
          labelX = (x1 + x2) / 2;
          labelY = (y1 + y2) / 2 - 11;
        }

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

        return { dep, idx, pathD, labelX, labelY, edgeLabel };
      })
      .filter(Boolean);
  }, [dependencies, layout]);

  return (
    <div className="tab-main">
      <div className="pane-header">
        <div className="pane-title">
          <GitBranch size={15} color="#34d399" />
          <span>Taskflow Workload &amp; Amoeba Mapper</span>
          <span className="pane-subtitle">
            {stages.length} tasks · {unassignedCount > 0 ? `${unassignedCount} unassigned` : 'all mapped'}
          </span>
        </div>

        <div className="dag-toolbar">
          <button
            type="button"
            className="btn btn-sm btn-emerald"
            onClick={onAmoebaAutoMap}
            title="Map portable Taskflow tasks to available SoC IPs using Amoeba (coredac/amoeba)"
          >
            <Sparkles size={12} />
            Auto-Map with Amoeba
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClearAssignments}
            title="Reset all task IP assignments to Unassigned"
          >
            <RotateCcw size={12} />
            Unassign All
          </button>
          <button type="button" className="btn btn-sm" onClick={onAddStage}>
            <Plus size={12} />
            Task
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
            style={{ width: 'auto', padding: '4px 8px', fontSize: 11.5 }}
            value=""
            onChange={(e) => {
              if (e.target.value && RUNTIME_GRAPHS[e.target.value]) {
                onLoadRuntimeGraph(RUNTIME_GRAPHS[e.target.value]);
              }
            }}
            aria-label="Hot-swap Runtime Graph"
          >
            <option value="">Load Workload Graph…</option>
            {Object.values(RUNTIME_GRAPHS).map((g) => (
              <option key={g.name} value={g.name}>
                {g.name} — {g.description}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="pane-body">
        {unassignedCount > 0 ? (
          <div className="diag-item warning" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <span>
              <strong>Portable Taskflow Graph:</strong> {unassignedCount} of {stages.length} tasks
              have no IP assignment yet. Click <strong>Auto-Map with Amoeba</strong> to map tasks
              onto your SoC IPs, or click any task to assign manually.
            </span>
            <button type="button" className="btn btn-sm btn-emerald" onClick={onAmoebaAutoMap}>
              <Sparkles size={12} />
              Run Amoeba Mapper
            </button>
          </div>
        ) : null}

        <div className="dag-svg-wrap">
          <svg
            width={layout.width}
            height={layout.height}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            style={{ display: 'block', margin: '0 auto' }}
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

            {/* Layer 1: Edge paths */}
            {renderedEdges.map(({ dep, idx, pathD }) => {
              const isSelected =
                selection?.kind === 'dependency' && selection.id === idx;
              return (
                <g
                  key={`edge-${dep.source}-${dep.destination}-${idx}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelect({ kind: 'dependency', id: idx })}
                >
                  <path d={pathD} fill="none" stroke="transparent" strokeWidth="14" />
                  <path
                    d={pathD}
                    fill="none"
                    stroke={isSelected ? '#38bdf8' : dep.buffer ? '#a855f7' : '#475569'}
                    strokeWidth={isSelected ? 2.5 : 1.75}
                    strokeDasharray={dep.source === 'input_ready' ? '5 4' : undefined}
                    markerEnd={isSelected ? 'url(#arrow-active)' : 'url(#arrow-default)'}
                  />
                </g>
              );
            })}

            {/* Layer 2: Stage & Root nodes */}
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
              const isAssigned = Boolean(st.endpoint && instances[st.endpoint]);
              const inst = isAssigned ? instances[st.endpoint] : null;
              const cat = inst ? IP_CATALOG[inst.type] : null;
              const color = isAssigned ? cat?.color || '#38bdf8' : '#64748b';
              const isSelected =
                selection?.kind === 'stage' && selection.id === st.name;

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelect({ kind: 'stage', id: st.name })}
                  onDoubleClick={() => {
                    if (isAssigned) onInspectTaskMapping(st.name);
                  }}
                >
                  <rect
                    width={node.w}
                    height={node.h}
                    rx={9}
                    fill="#151e30"
                    stroke={isSelected ? '#38bdf8' : color}
                    strokeWidth={isSelected ? 2.4 : 1.5}
                    strokeDasharray={isAssigned ? undefined : '5 3'}
                  />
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
                    y={41}
                    fill={isAssigned ? color : '#94a3b8'}
                    fontSize="10.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {isAssigned
                      ? `@${st.endpoint}${st.jobs && st.jobs > 1 ? ` · ${st.jobs} jobs` : ''}`
                      : '@unassigned'}
                  </text>

                  {isAssigned ? (
                    <g
                      transform={`translate(14, ${node.h - 26})`}
                      style={{ cursor: 'pointer' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspectTaskMapping(st.name);
                      }}
                    >
                      <rect
                        width={node.w - 24}
                        height={19}
                        rx={5}
                        fill={cat.bg}
                        stroke={cat.border}
                        strokeWidth="1"
                      />
                      <text
                        x={(node.w - 24) / 2}
                        y={12.5}
                        textAnchor="middle"
                        fill="#f8fafc"
                        fontSize="9.5"
                        fontWeight="600"
                        style={{ pointerEvents: 'none' }}
                      >
                        Inspect Mapping →
                      </text>
                    </g>
                  ) : (
                    <text
                      x={14}
                      y={node.h - 11}
                      fill="#64748b"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      awaiting Amoeba / user
                    </text>
                  )}
                </g>
              );
            })}

            {/* Layer 3: Edge badges */}
            {renderedEdges.map(({ dep, idx, labelX, labelY, edgeLabel }) => {
              if (!edgeLabel) return null;
              const isSelected =
                selection?.kind === 'dependency' && selection.id === idx;
              const badgeW = edgeLabel.length * 6.5 + 14;
              return (
                <g
                  key={`badge-${dep.source}-${dep.destination}-${idx}`}
                  transform={`translate(${labelX}, ${labelY})`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelect({ kind: 'dependency', id: idx })}
                >
                  <rect
                    x={-badgeW / 2}
                    y={-9}
                    width={badgeW}
                    height={18}
                    rx={4}
                    fill="#0f172a"
                    stroke={isSelected ? '#38bdf8' : 'rgba(148,163,184,0.32)'}
                    strokeWidth="1"
                  />
                  <text
                    textAnchor="middle"
                    y="3"
                    fill={isSelected ? '#7dd3fc' : '#e2e8f0'}
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                    style={{ pointerEvents: 'none' }}
                  >
                    {edgeLabel}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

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
            Powered by <strong>coredac/amoeba</strong> (Taskflow MLIR → Neura / Gemmini / Pool backends).
            Click <strong>Inspect Mapping →</strong> on any mapped task to view II-cycle or systolic schedules.
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <RefreshCw size={11} />
            Users can override any Amoeba assignment in the right Inspector
          </span>
        </div>
      </div>
    </div>
  );
}
