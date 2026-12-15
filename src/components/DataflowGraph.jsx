import React, { useMemo, useState } from 'react';
import { GitBranch, Merge, Plus, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import { IP_CATALOG, RUNTIME_GRAPHS } from '../core/presets.js';

/**
 * Unified 2-Tier Canvas Layout:
 *  - Top Tier:    Portable Taskflow DAG (input_ready -> tasks -> edges)
 *  - Middle Tier: Live curved mapping links (Task -> Physical IP, showing Amoeba Fusion)
 *  - Bottom Tier: Live SoC TileLink Bus + Attached Hardware IPs
 */
function computeUnifiedLayout(stages, dependencies, instances) {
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

  const colWidth = 248;
  const rowHeight = 104;
  const nodeW = 148;
  const nodeH = 62;
  const padX = 36;
  const topPad = 42;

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

  const dagBandH = Math.max(200, maxRows * rowHeight + 24);
  const dagBottomY = topPad + dagBandH + (hasSkipEdge ? 46 : 10);

  // Bottom Hardware Tier geometry
  const instEntries = Object.entries(instances || {});
  const ipW = 166;
  const ipH = 74;
  const ipGap = 20;
  const hwRowW = instEntries.length * ipW + Math.max(0, instEntries.length - 1) * ipGap;
  const dagW = (Math.max(1, sortedLayerKeys.length) - 1) * colWidth + nodeW;
  const totalWidth = Math.max(820, Math.max(dagW, hwRowW) + padX * 2);

  // Center DAG horizontally
  const dagStartX = Math.max(padX, (totalWidth - dagW) / 2);
  const posMap = new Map();

  sortedLayerKeys.forEach((k, colIdx) => {
    const colNodes = layers.get(k);
    const colH = colNodes.length * rowHeight;
    const startY = topPad + (dagBandH - colH) / 2 + (rowHeight - nodeH) / 2;
    colNodes.forEach((n, rowIdx) => {
      const w = n.kind === 'root' ? 112 : nodeW;
      const h = n.kind === 'root' ? 40 : nodeH;
      const x = dagStartX + colIdx * colWidth;
      const y = startY + rowIdx * rowHeight + (n.kind === 'root' ? 11 : 0);
      const item = { ...n, colIdx, x, y, w, h };
      nodes.push(item);
      posMap.set(n.id, item);
    });
  });

  // Mapping bridge zone & Hardware IP row
  const mappingZoneH = 92;
  const hwBusY = dagBottomY + mappingZoneH;
  const hwIpY = hwBusY + 34;
  const hwStartX = Math.max(padX, (totalWidth - hwRowW) / 2);

  const ipPosMap = new Map();
  const ipNodes = instEntries.map(([name, inst], idx) => {
    const x = hwStartX + idx * (ipW + ipGap);
    const y = hwIpY;
    const item = { name, inst, x, y, w: ipW, h: ipH };
    ipPosMap.set(name, item);
    return item;
  });

  const totalHeight = hwIpY + ipH + 28;
  return {
    nodes,
    posMap,
    ipNodes,
    ipPosMap,
    width: totalWidth,
    height: totalHeight,
    dagBottomY,
    hwBusY,
    padX,
  };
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
  onDrillDownIp,
}) {
  const [hoveredEndpoint, setHoveredEndpoint] = useState(null);
  const [hoveredTask, setHoveredTask] = useState(null);

  const instances = spec.communication?.instances || {};
  const stages = spec.communication?.stages || [];
  const dependencies = spec.communication?.dependencies || [];
  const buffers = spec.communication?.buffers || {};

  const unassignedCount = stages.filter((s) => !s.endpoint).length;

  // Group stages by endpoint to identify Amoeba fused multi-task IPs
  const tasksByEndpoint = useMemo(() => {
    const map = {};
    for (const st of stages) {
      if (st.endpoint && instances[st.endpoint]) {
        if (!map[st.endpoint]) map[st.endpoint] = [];
        map[st.endpoint].push(st);
      }
    }
    return map;
  }, [stages, instances]);

  const fusedIpCount = Object.values(tasksByEndpoint).filter((arr) => arr.length > 1).length;

  const layout = useMemo(
    () => computeUnifiedLayout(stages, dependencies, instances),
    [stages, dependencies, instances],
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
          const arcY = layout.dagBottomY - 14 + skipIdx * 20;
          skipIdx++;
          pathD = `M ${x1} ${y1} C ${x1} ${arcY}, ${x2} ${arcY}, ${x2} ${y2}`;
          labelX = (x1 + x2) / 2;
          labelY = arcY - 6;
        } else {
          const x1 = sNode.x + sNode.w;
          const y1 = sNode.y + sNode.h / 2;
          const x2 = dNode.x;
          const y2 = dNode.y + dNode.h / 2;
          const dx = Math.max(36, Math.abs(x2 - x1) * 0.45);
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
          <span>Taskflow Workload ↔ SoC Hardware Mapping</span>
          <span className="pane-subtitle">
            {stages.length} tasks ·{' '}
            {unassignedCount > 0
              ? `${unassignedCount} unassigned`
              : fusedIpCount > 0
                ? `mapped (${fusedIpCount} fused IP${fusedIpCount > 1 ? 's' : ''})`
                : 'all mapped'}
          </span>
        </div>

        <div className="dag-toolbar">
          <button
            type="button"
            className="btn btn-sm btn-emerald"
            onClick={() => onAmoebaAutoMap({ fuse: false })}
            title="Spread tasks across matching SoC IPs for maximum pipeline overlap"
          >
            <Sparkles size={12} />
            Amoeba: Spread Map
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => onAmoebaAutoMap({ fuse: true })}
            title="Fuse compatible tasks onto shared IPs (cuts inter-IP DMA & saves area)"
          >
            <Merge size={12} />
            Amoeba: Fuse Tasks
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClearAssignments}
            title="Reset all task IP assignments"
          >
            <RotateCcw size={12} />
            Unassign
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
            aria-label="Load Workload Graph"
          >
            <option value="">Load Workload…</option>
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
          <div
            className="diag-item warning"
            style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}
          >
            <span>
              <strong>Portable Taskflow Graph:</strong> {unassignedCount} of {stages.length} tasks
              unassigned. Run <strong>Amoeba: Spread Map</strong> or{' '}
              <strong>Amoeba: Fuse Tasks</strong> to bind them to the SoC IPs below.
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm btn-emerald"
                onClick={() => onAmoebaAutoMap({ fuse: false })}
              >
                <Sparkles size={12} />
                Spread Map
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => onAmoebaAutoMap({ fuse: true })}
              >
                <Merge size={12} />
                Fuse Tasks
              </button>
            </div>
          </div>
        ) : null}

        {/* Unified Taskflow (Top) -> Mapping Curves (Middle) -> SoC Hardware IPs (Bottom) */}
        <div className="dag-svg-wrap" style={{ alignItems: 'flex-start', padding: '8px 0' }}>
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

            {/* Section Labels */}
            <text
              x={layout.padX}
              y={22}
              fill="#94a3b8"
              fontSize="10.5"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              SOFTWARE: PORTABLE TASKFLOW DAG (Click mapped task to inspect II / systolic schedule)
            </text>

            {/* LAYER 0: Live Curved Mapping Links (Task -> Physical IP below) */}
            {stages.map((st) => {
              if (!st.endpoint || !instances[st.endpoint]) return null;
              const tNode = layout.posMap.get(st.name);
              const ipNode = layout.ipPosMap.get(st.endpoint);
              if (!tNode || !ipNode) return null;

              const cat = IP_CATALOG[instances[st.endpoint].type] || IP_CATALOG.cgra;
              const isHighlighted =
                hoveredTask === st.name ||
                hoveredEndpoint === st.endpoint ||
                (selection?.kind === 'stage' && selection.id === st.name);

              const x1 = tNode.x + tNode.w / 2;
              const y1 = tNode.y + tNode.h;
              const x2 = ipNode.x + ipNode.w / 2;
              const y2 = ipNode.y;
              const midY = (y1 + y2) / 2;
              const d = `M ${x1} ${y1} C ${x1} ${midY + 18}, ${x2} ${midY - 18}, ${x2} ${y2}`;

              return (
                <path
                  key={`map-${st.name}-${st.endpoint}`}
                  d={d}
                  fill="none"
                  stroke={cat.color}
                  strokeWidth={isHighlighted ? 2.6 : 1.4}
                  strokeOpacity={
                    hoveredTask || hoveredEndpoint
                      ? isHighlighted
                        ? 0.95
                        : 0.14
                      : 0.42
                  }
                  strokeDasharray={isHighlighted ? undefined : '4 3'}
                />
              );
            })}

            {/* LAYER 1: DAG Edge paths */}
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

            {/* LAYER 2: Taskflow Nodes (Single-click mapped task opens TaskMappingView directly!) */}
            {layout.nodes.map((node) => {
              if (node.kind === 'root') {
                return (
                  <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
                    <rect
                      width={node.w}
                      height={node.h}
                      rx={20}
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
                      fontSize="11"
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
              const peerCount = isAssigned ? (tasksByEndpoint[st.endpoint]?.length || 1) : 0;
              const isFused = peerCount > 1;
              const isHovered =
                hoveredTask === st.name || (isAssigned && hoveredEndpoint === st.endpoint);

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredTask(st.name)}
                  onMouseLeave={() => setHoveredTask(null)}
                  onClick={() => {
                    onSelect({ kind: 'stage', id: st.name });
                    if (isAssigned) onInspectTaskMapping(st.name);
                  }}
                >
                  <title>
                    {isAssigned
                      ? `Click to inspect fine-grained mapping of ${st.name} on ${st.endpoint}`
                      : `Click to assign ${st.name} to an IP in the Inspector`}
                  </title>
                  <rect
                    width={node.w}
                    height={node.h}
                    rx={9}
                    fill={isHovered ? '#1c2841' : '#151e30'}
                    stroke={isSelected || isHovered ? '#38bdf8' : color}
                    strokeWidth={isSelected || isHovered ? 2.4 : 1.5}
                    strokeDasharray={isAssigned ? undefined : '5 3'}
                  />
                  <rect width={5} height={node.h} rx={2} fill={color} />

                  <text
                    x={14}
                    y={22}
                    fill="#f8fafc"
                    fontSize="12.5"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                    style={{ pointerEvents: 'none' }}
                  >
                    {st.name}
                  </text>

                  {/* Fused badge if multiple tasks share this IP */}
                  {isFused ? (
                    <g transform={`translate(${node.w - 50}, 7)`}>
                      <rect
                        width={42}
                        height={15}
                        rx={4}
                        fill="rgba(245, 158, 11, 0.2)"
                        stroke="#f59e0b"
                        strokeWidth="1"
                      />
                      <text
                        x={21}
                        y={11}
                        textAnchor="middle"
                        fill="#fde68a"
                        fontSize="8.5"
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                        style={{ pointerEvents: 'none' }}
                      >
                        FUSED
                      </text>
                    </g>
                  ) : null}

                  <text
                    x={14}
                    y={40}
                    fill={isAssigned ? color : '#94a3b8'}
                    fontSize="10.5"
                    fontFamily="JetBrains Mono, monospace"
                    style={{ pointerEvents: 'none' }}
                  >
                    {isAssigned ? `@${st.endpoint}` : '@unassigned'}
                  </text>

                  <text
                    x={14}
                    y={54}
                    fill={isAssigned ? '#94a3b8' : '#64748b'}
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                    style={{ pointerEvents: 'none' }}
                  >
                    {isAssigned ? 'Click for II / schedule →' : 'Click to assign IP'}
                  </text>
                </g>
              );
            })}

            {/* LAYER 3: DAG Edge badges */}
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

            {/* BOTTOM TIER: Synchronized SoC Hardware Bus + Attached IPs */}
            <g transform={`translate(${layout.padX}, ${layout.hwBusY})`}>
              <rect
                width={layout.width - layout.padX * 2}
                height={20}
                rx={5}
                fill="rgba(37, 99, 235, 0.22)"
                stroke="#3b82f6"
                strokeWidth="1.2"
              />
              <text
                x={12}
                y={13.5}
                fill="#bfdbfe"
                fontSize="10"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                HARDWARE: SoC TILELINK + AUTOLINK TARGET IPs (Hover IP to highlight mapped/fused tasks · Click to design IP)
              </text>
            </g>

            {layout.ipNodes.map((ip) => {
              const cat = IP_CATALOG[ip.inst.type] || IP_CATALOG.cgra;
              const assignedTasks = tasksByEndpoint[ip.name] || [];
              const isFusedIp = assignedTasks.length > 1;
              const isHighlighted =
                hoveredEndpoint === ip.name ||
                (hoveredTask &&
                  stages.find((s) => s.name === hoveredTask)?.endpoint === ip.name);

              return (
                <g
                  key={ip.name}
                  transform={`translate(${ip.x}, ${ip.y})`}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredEndpoint(ip.name)}
                  onMouseLeave={() => setHoveredEndpoint(null)}
                  onClick={() => onDrillDownIp(ip.name)}
                >
                  <title>Click to open {ip.name} ({cat.label}) microarchitecture designer</title>
                  <line
                    x1={ip.w / 2}
                    y1={-14}
                    x2={ip.w / 2}
                    y2={0}
                    stroke="#3b82f6"
                    strokeWidth="2"
                  />
                  <rect
                    width={ip.w}
                    height={ip.h}
                    rx={9}
                    fill={isHighlighted ? '#1c2841' : '#121b2d'}
                    stroke={isHighlighted ? '#38bdf8' : isFusedIp ? '#f59e0b' : cat.color}
                    strokeWidth={isHighlighted || isFusedIp ? 2.2 : 1.4}
                  />
                  <rect width={ip.w} height={4} rx={2} fill={cat.color} />

                  <text
                    x={10}
                    y={21}
                    fill="#f8fafc"
                    fontSize="12"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                    style={{ pointerEvents: 'none' }}
                  >
                    {ip.name}
                  </text>

                  <text
                    x={ip.w - 10}
                    y={21}
                    textAnchor="end"
                    fill={cat.color}
                    fontSize="9.5"
                    fontWeight="600"
                    style={{ pointerEvents: 'none' }}
                  >
                    {cat.label}
                  </text>

                  <text
                    x={10}
                    y={41}
                    fill={
                      isFusedIp
                        ? '#fde68a'
                        : assignedTasks.length > 0
                          ? '#cbd5e1'
                          : '#475569'
                    }
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                    style={{ pointerEvents: 'none' }}
                  >
                    {assignedTasks.length === 0
                      ? 'Idle (0 tasks)'
                      : isFusedIp
                        ? `Fused (${assignedTasks.length}): ${assignedTasks.map((t) => t.name).join('+')}`.slice(0, 24)
                        : `Task: ${assignedTasks[0].name}`}
                  </text>

                  <text
                    x={10}
                    y={60}
                    fill="#64748b"
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                    style={{ pointerEvents: 'none' }}
                  >
                    Click to design {cat.label} →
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
            <strong>Taskflow ↔ SoC Co-View:</strong> Curved lines show Amoeba mapping &amp; multi-task
            fusion onto your SoC IPs. Click any mapped task for II-cycle / systolic detail, or any IP
            below to edit its microarchitecture.
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <RefreshCw size={11} />
            Hover any task or IP to trace fusion links
          </span>
        </div>
      </div>
    </div>
  );
}
