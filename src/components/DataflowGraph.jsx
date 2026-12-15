import React, { useMemo, useRef, useState } from 'react';
import { GitBranch, Plus, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import { IP_CATALOG, RUNTIME_GRAPHS } from '../core/presets.js';

/**
 * Compute layered DAG layout over "Execution Units":
 * - A Fusion Group (2+ tasks dragged onto each other) is laid out as ONE large Fused Box unit.
 * - Unfused tasks are laid out as individual task units (even if time-multiplexed on the same IP).
 * - Internal edges between tasks inside the same Fusion Group stay inside the box as local streams.
 * - External edges connect cleanly between units with animated dataflow!
 */
function computeTaskflowLayout(stages, dependencies, fusionGroups) {
  const groups = fusionGroups || [];
  const taskToGroup = new Map();
  for (const g of groups) {
    for (const t of g.tasks) taskToGroup.set(t, g);
  }

  // Build logical units: either a fusion group or a standalone stage
  const units = [];
  const unitById = new Map();
  const seenGroups = new Set();

  for (const st of stages) {
    const grp = taskToGroup.get(st.name);
    if (grp) {
      if (!seenGroups.has(grp.id)) {
        seenGroups.add(grp.id);
        const memberStages = grp.tasks
          .map((tName) => stages.find((s) => s.name === tName))
          .filter(Boolean);
        const u = {
          id: grp.id,
          kind: 'fused',
          group: grp,
          members: memberStages,
        };
        units.push(u);
        unitById.set(u.id, u);
      }
    } else {
      const u = {
        id: st.name,
        kind: 'stage',
        stage: st,
        members: [st],
      };
      units.push(u);
      unitById.set(u.id, u);
    }
  }

  const getUnitId = (taskName) => {
    if (taskName === 'input_ready') return 'input_ready';
    const grp = taskToGroup.get(taskName);
    return grp ? grp.id : taskName;
  };

  // Separate external edges (between distinct units) vs internal fused edges
  const externalEdges = [];
  const internalEdgesByGroup = new Map();
  const seenExtKey = new Set();

  dependencies.forEach((dep, idx) => {
    const srcU = getUnitId(dep.source);
    const dstU = getUnitId(dep.destination);
    if (srcU === dstU && srcU !== 'input_ready') {
      if (!internalEdgesByGroup.has(srcU)) internalEdgesByGroup.set(srcU, []);
      internalEdgesByGroup.get(srcU).push({ dep, idx });
      return;
    }
    const key = `${srcU}->${dstU}:${dep.destination_offset || ''}:${dep.buffer || ''}`;
    if (!seenExtKey.has(key)) {
      seenExtKey.add(key);
      externalEdges.push({ dep, idx, srcU, dstU });
    }
  });

  const hasInputReady = externalEdges.some((e) => e.srcU === 'input_ready');

  // Layer assignment on unit graph
  const parents = new Map();
  units.forEach((u) => parents.set(u.id, []));
  for (const e of externalEdges) {
    if (e.srcU !== 'input_ready' && parents.has(e.dstU)) {
      parents.get(e.dstU).push(e.srcU);
    }
  }

  const layerMap = new Map();
  const visiting = new Set();
  const getLayer = (uid) => {
    if (layerMap.has(uid)) return layerMap.get(uid);
    if (visiting.has(uid)) return 1;
    visiting.add(uid);
    const ps = parents.get(uid) || [];
    let maxP = hasInputReady ? 0 : -1;
    for (const p of ps) {
      if (parents.has(p)) maxP = Math.max(maxP, getLayer(p));
    }
    visiting.delete(uid);
    const layer = maxP + 1;
    layerMap.set(uid, layer);
    return layer;
  };
  units.forEach((u) => getLayer(u.id));

  const layers = new Map();
  if (hasInputReady) {
    layers.set(0, [{ id: 'input_ready', kind: 'root', w: 112, h: 40 }]);
  }
  for (const u of units) {
    const l = layerMap.get(u.id) ?? 1;
    if (!layers.has(l)) layers.set(l, []);
    const w = u.kind === 'fused' ? 196 : 154;
    const h = u.kind === 'fused' ? 44 + u.members.length * 42 : 64;
    layers.get(l).push({ ...u, w, h });
  }

  const colWidth = 266;
  const padX = 36;
  const padY = 40;
  const rowGap = 28;

  const sortedCols = Array.from(layers.keys()).sort((a, b) => a - b);
  let maxColHeight = 200;
  for (const col of sortedCols) {
    const items = layers.get(col);
    const hSum = items.reduce((acc, it) => acc + it.h, 0) + Math.max(0, items.length - 1) * rowGap;
    maxColHeight = Math.max(maxColHeight, hSum);
  }

  const hasSkip = externalEdges.some((e) => {
    const sCol = e.srcU === 'input_ready' ? 0 : layerMap.get(e.srcU);
    const dCol = layerMap.get(e.dstU);
    return sCol !== undefined && dCol !== undefined && dCol - sCol > 1;
  });

  const baseHeight = maxColHeight + padY * 2;
  const totalHeight = hasSkip ? baseHeight + 66 : baseHeight;
  const posMap = new Map();
  const laidOutUnits = [];

  sortedCols.forEach((col, colIdx) => {
    const items = layers.get(col);
    const colH = items.reduce((acc, it) => acc + it.h, 0) + Math.max(0, items.length - 1) * rowGap;
    let curY = (baseHeight - colH) / 2;
    const x = padX + colIdx * colWidth;

    items.forEach((it) => {
      const placed = { ...it, colIdx, x, y: curY };
      laidOutUnits.push(placed);
      posMap.set(it.id, placed);
      curY += it.h + rowGap;
    });
  });

  const totalWidth = Math.max(760, (sortedCols.length - 1) * colWidth + 210 + padX * 2);
  return {
    units: laidOutUnits,
    posMap,
    externalEdges,
    internalEdgesByGroup,
    width: totalWidth,
    height: totalHeight,
    baseHeight,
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
  onFuseTasks,
  onUnfuseGroup,
  onInspectTaskMapping,
  onDrillDownIp,
}) {
  const svgRef = useRef(null);
  const [hoveredEndpoint, setHoveredEndpoint] = useState(null);
  const [hoveredTask, setHoveredTask] = useState(null);
  // Pointer drag state for Drag-to-Fuse (Task A -> Task B)
  const [dragTask, setDragTask] = useState(null); // { name, startX, startY, curX, curY, moved }
  const [fuseTarget, setFuseTarget] = useState(null); // target task name under pointer

  const instances = spec.communication?.instances || {};
  const stages = spec.communication?.stages || [];
  const dependencies = spec.communication?.dependencies || [];
  const buffers = spec.communication?.buffers || {};
  const fusionGroups = spec.communication?.fusion_groups || [];

  const unassignedCount = stages.filter((s) => !s.endpoint).length;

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

  const layout = useMemo(
    () => computeTaskflowLayout(stages, dependencies, fusionGroups),
    [stages, dependencies, fusionGroups],
  );

  // Build hit-boxes for every individual task card so dragging Task A onto Task B triggers fusion
  const taskHitBoxes = useMemo(() => {
    const boxes = [];
    for (const u of layout.units) {
      if (u.kind === 'stage') {
        boxes.push({ name: u.stage.name, x: u.x, y: u.y, w: u.w, h: u.h });
      } else if (u.kind === 'fused') {
        u.members.forEach((m, idx) => {
          boxes.push({
            name: m.name,
            x: u.x + 10,
            y: u.y + 34 + idx * 42,
            w: u.w - 20,
            h: 34,
          });
        });
      }
    }
    return boxes;
  }, [layout.units]);

  const clientToSvg = (clientX, clientY) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) * layout.width) / rect.width,
      y: ((clientY - rect.top) * layout.height) / rect.height,
    };
  };

  const handleTaskPointerDown = (e, stageName) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const pt = clientToSvg(e.clientX, e.clientY);
    setDragTask({
      name: stageName,
      startX: pt.x,
      startY: pt.y,
      curX: pt.x,
      curY: pt.y,
      moved: false,
    });
  };

  const handleSvgPointerMove = (e) => {
    if (!dragTask) return;
    const pt = clientToSvg(e.clientX, e.clientY);
    const moved = dragTask.moved || Math.hypot(pt.x - dragTask.startX, pt.y - dragTask.startY) >= 8;
    setDragTask((prev) => (prev ? { ...prev, curX: pt.x, curY: pt.y, moved } : null));

    if (moved) {
      const hit = taskHitBoxes.find(
        (b) =>
          b.name !== dragTask.name &&
          pt.x >= b.x &&
          pt.x <= b.x + b.w &&
          pt.y >= b.y &&
          pt.y <= b.y + b.h,
      );
      setFuseTarget(hit ? hit.name : null);
    }
  };

  const handleSvgPointerUp = () => {
    if (!dragTask) return;
    const finished = dragTask;
    const target = fuseTarget;
    setDragTask(null);
    setFuseTarget(null);

    if (finished.moved) {
      if (target && target !== finished.name) {
        onFuseTasks(finished.name, target);
      }
    } else {
      // Single click: select, and if already mapped, open fine-grained Mapping view directly!
      const st = stages.find((s) => s.name === finished.name);
      onSelect({ kind: 'stage', id: finished.name });
      if (st?.endpoint && instances[st.endpoint]) {
        onInspectTaskMapping(finished.name);
      }
    }
  };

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
    return layout.externalEdges
      .map(({ dep, idx, srcU, dstU }) => {
        const sNode = layout.posMap.get(srcU);
        const dNode = layout.posMap.get(dstU);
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
          const arcY = layout.baseHeight + 22 + skipIdx * 22;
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
        if (dep.format || dep.source_format) parts.push(dep.format || dep.source_format);
        if (dep.destination_offset) parts.push(`+${dep.destination_offset}`);
        const edgeLabel = parts.join(' · ');

        return { dep, idx, pathD, labelX, labelY, edgeLabel };
      })
      .filter(Boolean);
  }, [layout]);

  return (
    <div className="tab-main">
      <div className="pane-header">
        <div className="pane-title">
          <GitBranch size={15} color="#34d399" />
          <span>Dataflow &amp; Workload Mapping</span>
          <span className="pane-subtitle">
            {stages.length} tasks
            {fusionGroups.length > 0 ? ` · ${fusionGroups.length} fused box` : ''}
            {' · '}
            {unassignedCount > 0 ? `${unassignedCount} unassigned` : 'mapped'}
          </span>
        </div>

        <div className="dag-toolbar">
          <button
            type="button"
            className="btn btn-sm btn-emerald"
            onClick={onAmoebaAutoMap}
            title="Map tasks and fused groups onto available SoC IPs using Amoeba"
          >
            <Sparkles size={12} />
            Map (Amoeba)
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClearAssignments}
            title="Clear all IP assignments"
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
              <strong>Portable Taskflow Graph:</strong> Drag any task onto another to{' '}
              <strong>Fuse</strong> them into one box, then click <strong>Map (Amoeba)</strong> to
              deploy onto your SoC IPs (or assign manually).
            </span>
            <button type="button" className="btn btn-sm btn-emerald" onClick={onAmoebaAutoMap}>
              <Sparkles size={12} />
              Map (Amoeba)
            </button>
          </div>
        ) : null}

        {/* Animated Taskflow DAG with Drag-to-Fuse Boxes */}
        <div className="dag-svg-wrap" style={{ minHeight: 310 }}>
          <svg
            ref={svgRef}
            width={layout.width}
            height={layout.height}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            style={{ display: 'block', margin: '0 auto', userSelect: 'none' }}
            onPointerMove={handleSvgPointerMove}
            onPointerUp={handleSvgPointerUp}
            onPointerLeave={handleSvgPointerUp}
          >
            <defs>
              <marker
                id="arrow-flow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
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
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" />
              </marker>
            </defs>

            {/* Layer 1: Animated Flowing Data Edges */}
            {renderedEdges.map(({ dep, idx, pathD }) => {
              const isSelected = selection?.kind === 'dependency' && selection.id === idx;
              const isControlOnly = dep.source === 'input_ready';
              return (
                <g
                  key={`edge-${dep.source}-${dep.destination}-${idx}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelect({ kind: 'dependency', id: idx })}
                >
                  <path d={pathD} fill="none" stroke="transparent" strokeWidth="14" />
                  {/* Subtle solid base track */}
                  <path
                    d={pathD}
                    fill="none"
                    stroke={isSelected ? '#f59e0b' : dep.buffer ? 'rgba(168,85,247,0.35)' : 'rgba(56,189,248,0.22)'}
                    strokeWidth={isSelected ? 2.5 : 2}
                  />
                  {/* Animated flowing particles showing live data direction */}
                  <path
                    d={pathD}
                    fill="none"
                    className="flow-edge-animated"
                    stroke={isSelected ? '#fbbf24' : dep.buffer ? '#c084fc' : isControlOnly ? '#60a5fa' : '#38bdf8'}
                    strokeWidth={isSelected ? 2.5 : 2}
                    markerEnd={isSelected ? 'url(#arrow-active)' : 'url(#arrow-flow)'}
                  />
                </g>
              );
            })}

            {/* Layer 2: Root, Standalone Tasks, and Big Fused Boxes */}
            {layout.units.map((u) => {
              if (u.kind === 'root') {
                return (
                  <g key={u.id} transform={`translate(${u.x}, ${u.y})`}>
                    <rect
                      width={u.w}
                      height={u.h}
                      rx={20}
                      fill="rgba(56, 189, 248, 0.12)"
                      stroke="#38bdf8"
                      strokeWidth="1.5"
                      strokeDasharray="4 3"
                    />
                    <text
                      x={u.w / 2}
                      y={u.h / 2 + 4}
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

              if (u.kind === 'fused') {
                const firstEp = u.members.find((m) => m.endpoint)?.endpoint || '';
                const inst = firstEp ? instances[firstEp] : null;
                const cat = inst ? IP_CATALOG[inst.type] : null;
                const boxColor = cat ? cat.color : '#f59e0b';
                const internalEdges = layout.internalEdgesByGroup.get(u.id) || [];
                const isHighlighted = hoveredEndpoint && firstEp === hoveredEndpoint;

                return (
                  <g key={u.id} transform={`translate(${u.x}, ${u.y})`}>
                    {/* Big Fused Group Container Box */}
                    <rect
                      width={u.w}
                      height={u.h}
                      rx={12}
                      fill={isHighlighted ? 'rgba(245, 158, 11, 0.14)' : 'rgba(245, 158, 11, 0.07)'}
                      stroke={isHighlighted ? '#38bdf8' : '#f59e0b'}
                      strokeWidth="2"
                      strokeDasharray="6 3"
                    />
                    <text
                      x={12}
                      y={20}
                      fill="#fde68a"
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      FUSED{firstEp ? ` @${firstEp}` : ' (unassigned)'}
                    </text>

                    {/* Unfuse button */}
                    <g
                      transform={`translate(${u.w - 52}, 7)`}
                      style={{ cursor: 'pointer' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onUnfuseGroup(u.id);
                      }}
                    >
                      <rect
                        width={44}
                        height={17}
                        rx={4}
                        fill="rgba(244, 63, 94, 0.16)"
                        stroke="rgba(244, 63, 94, 0.45)"
                        strokeWidth="1"
                      />
                      <text
                        x={22}
                        y={11.5}
                        textAnchor="middle"
                        fill="#fda4af"
                        fontSize="9"
                        fontWeight="600"
                        style={{ pointerEvents: 'none' }}
                      >
                        Unfuse
                      </text>
                    </g>

                    {/* Member Tasks inside the Fused Box */}
                    {u.members.map((m, mIdx) => {
                      const my = 34 + mIdx * 42;
                      const isTarget = fuseTarget === m.name;
                      return (
                        <g
                          key={m.name}
                          transform={`translate(10, ${my})`}
                          style={{ cursor: 'grab' }}
                          onMouseEnter={() => setHoveredTask(m.name)}
                          onMouseLeave={() => setHoveredTask(null)}
                          onPointerDown={(e) => handleTaskPointerDown(e, m.name)}
                        >
                          <rect
                            width={u.w - 20}
                            height={34}
                            rx={7}
                            fill="#141d2e"
                            stroke={isTarget ? '#fbbf24' : boxColor}
                            strokeWidth={isTarget ? 2.2 : 1.3}
                          />
                          <text
                            x={10}
                            y={21}
                            fill="#f8fafc"
                            fontSize="11.5"
                            fontWeight="700"
                            fontFamily="JetBrains Mono, monospace"
                            style={{ pointerEvents: 'none' }}
                          >
                            {m.name}
                          </text>
                          <text
                            x={u.w - 30}
                            y={21}
                            textAnchor="end"
                            fill="#94a3b8"
                            fontSize="9"
                            fontFamily="JetBrains Mono, monospace"
                            style={{ pointerEvents: 'none' }}
                          >
                            {firstEp ? 'II / sched →' : 'drag/click'}
                          </text>
                          {/* Internal local stream indicator between consecutive fused tasks */}
                          {mIdx < u.members.length - 1 ? (
                            <text
                              x={(u.w - 20) / 2}
                              y={41}
                              textAnchor="middle"
                              fill="#fbbf24"
                              fontSize="8.5"
                              fontFamily="JetBrains Mono, monospace"
                              style={{ pointerEvents: 'none' }}
                            >
                              {internalEdges.length > 0 ? '↓ local stream (no DMA)' : '↓ fused'}
                            </text>
                          ) : null}
                        </g>
                      );
                    })}
                  </g>
                );
              }

              // Standalone Task Node
              const st = u.stage;
              const isAssigned = Boolean(st.endpoint && instances[st.endpoint]);
              const inst = isAssigned ? instances[st.endpoint] : null;
              const cat = inst ? IP_CATALOG[inst.type] : null;
              const color = isAssigned ? cat?.color || '#38bdf8' : '#64748b';
              const isSelected = selection?.kind === 'stage' && selection.id === st.name;
              const isDropFuseTarget = fuseTarget === st.name;
              const isHovered =
                hoveredTask === st.name || (isAssigned && hoveredEndpoint === st.endpoint);
              const sharedIpCount = isAssigned ? (tasksByEndpoint[st.endpoint]?.length || 1) : 0;

              return (
                <g
                  key={u.id}
                  transform={`translate(${u.x}, ${u.y})`}
                  style={{ cursor: 'grab' }}
                  onMouseEnter={() => setHoveredTask(st.name)}
                  onMouseLeave={() => setHoveredTask(null)}
                  onPointerDown={(e) => handleTaskPointerDown(e, st.name)}
                >
                  <title>
                    Drag onto another task to Fuse · Click to {isAssigned ? 'inspect mapping' : 'assign IP'}
                  </title>
                  <rect
                    width={u.w}
                    height={u.h}
                    rx={9}
                    fill={
                      isDropFuseTarget
                        ? 'rgba(245, 158, 11, 0.18)'
                        : isHovered
                          ? '#1c2841'
                          : '#151e30'
                    }
                    stroke={
                      isDropFuseTarget
                        ? '#fbbf24'
                        : isSelected || isHovered
                          ? '#38bdf8'
                          : color
                    }
                    strokeWidth={isDropFuseTarget || isSelected || isHovered ? 2.4 : 1.5}
                    strokeDasharray={isAssigned ? undefined : '5 3'}
                  />
                  <rect width={5} height={u.h} rx={2} fill={color} />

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

                  <text
                    x={14}
                    y={40}
                    fill={isAssigned ? color : '#94a3b8'}
                    fontSize="10.5"
                    fontFamily="JetBrains Mono, monospace"
                    style={{ pointerEvents: 'none' }}
                  >
                    {isAssigned
                      ? `@${st.endpoint}${sharedIpCount > 1 ? ' (shared)' : ''}`
                      : '@unassigned'}
                  </text>

                  <text
                    x={14}
                    y={55}
                    fill={isDropFuseTarget ? '#fde68a' : '#64748b'}
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                    style={{ pointerEvents: 'none' }}
                  >
                    {isDropFuseTarget
                      ? 'Drop here to FUSE!'
                      : isAssigned
                        ? 'Click for II/sched · Drag to fuse'
                        : 'Drag onto task to fuse'}
                  </text>
                </g>
              );
            })}

            {/* Layer 3: Edge badges */}
            {renderedEdges.map(({ dep, idx, labelX, labelY, edgeLabel }) => {
              if (!edgeLabel) return null;
              const isSelected = selection?.kind === 'dependency' && selection.id === idx;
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
                    stroke={isSelected ? '#fbbf24' : 'rgba(56,189,248,0.38)'}
                    strokeWidth="1"
                  />
                  <text
                    textAnchor="middle"
                    y="3"
                    fill={isSelected ? '#fde68a' : '#e2e8f0'}
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                    style={{ pointerEvents: 'none' }}
                  >
                    {edgeLabel}
                  </text>
                </g>
              );
            })}

            {/* Floating Ghost Pill while dragging a task to fuse */}
            {dragTask && dragTask.moved ? (
              <g
                transform={`translate(${dragTask.curX - 60}, ${dragTask.curY - 18})`}
                style={{ pointerEvents: 'none' }}
              >
                <rect
                  width={120}
                  height={34}
                  rx={8}
                  fill="rgba(245, 158, 11, 0.22)"
                  stroke="#fbbf24"
                  strokeWidth="1.8"
                  strokeDasharray="4 2"
                />
                <text
                  x={60}
                  y={21}
                  textAnchor="middle"
                  fill="#fef3c7"
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {fuseTarget ? `Fuse → ${fuseTarget}` : dragTask.name}
                </text>
              </g>
            ) : null}
          </svg>
        </div>

        {/* Clean SoC Target Hardware Strip (No spaghetti lines! Used = soft tint, Unused = dimmed gray) */}
        <div className="hw-strip">
          <div className="mem-map-header">
            <span>SoC Target Hardware IPs (Used = Tinted · Unused = Dimmed Gray)</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              Hover an IP to highlight its tasks · Click an IP to edit microarchitecture
            </span>
          </div>

          <div className="hw-strip-grid">
            {Object.entries(instances).map(([name, inst]) => {
              const cat = IP_CATALOG[inst.type] || IP_CATALOG.cgra;
              const assignedTasks = tasksByEndpoint[name] || [];
              const isUsed = assignedTasks.length > 0;
              const isHighlighted =
                hoveredEndpoint === name ||
                (hoveredTask &&
                  stages.find((s) => s.name === hoveredTask)?.endpoint === name);

              // Check if tasks on this IP are fused or time-multiplexed
              const fusedHere = fusionGroups.some(
                (g) => g.tasks.length > 1 && g.tasks.every((t) => assignedTasks.some((a) => a.name === t)),
              );

              return (
                <div
                  key={name}
                  className={`hw-strip-card ${isUsed ? '' : 'unused'} ${isHighlighted ? 'highlighted' : ''}`}
                  style={
                    isUsed
                      ? {
                          background: cat.bg,
                          borderColor: isHighlighted ? '#38bdf8' : cat.border,
                        }
                      : undefined
                  }
                  onMouseEnter={() => setHoveredEndpoint(name)}
                  onMouseLeave={() => setHoveredEndpoint(null)}
                  onClick={() => onDrillDownIp(name)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}>{name}</strong>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 600,
                        color: isUsed ? cat.color : 'var(--text-muted)',
                      }}
                    >
                      {cat.label}
                    </span>
                  </div>

                  {isUsed ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {assignedTasks.map((t) => (
                        <span key={t.name} className="ip-meta-chip">
                          {t.name}
                        </span>
                      ))}
                      {assignedTasks.length > 1 ? (
                        <span
                          style={{
                            fontSize: 9.5,
                            fontFamily: 'var(--font-mono)',
                            color: fusedHere ? '#fde68a' : '#93c5fd',
                            alignSelf: 'center',
                          }}
                        >
                          {fusedHere ? '· fused' : '· shared (time-mux)'}
                        </span>
                      ) : null}
                    </div>
                  ) : (
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                      Unused
                    </span>
                  )}
                </div>
              );
            })}
          </div>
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
            <strong>Drag any task onto another</strong> to fuse them into a big Fused Box. Multiple
            unfused tasks can also share one IP (time-multiplexed).
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <RefreshCw size={11} />
            Click any mapped task to inspect its II-cycle / systolic schedule
          </span>
        </div>
      </div>
    </div>
  );
}
