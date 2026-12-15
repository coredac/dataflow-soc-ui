import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Cpu, Layers, Pause, Play, Sparkles } from 'lucide-react';
import { IP_CATALOG } from '../core/presets.js';
import { getCgraArch, getGemminiArch } from '../core/socModel.js';

/**
 * Generate a realistic spatial-temporal II-cycle schedule for a task mapped to VectorCGRA (Neura backend).
 */
function buildCgraSchedule(stageName, rows, cols) {
  const n = (stageName || '').toLowerCase();
  let ii = 4;
  let ops = [
    { op: 'ld', r: 0, c: 0, t: 0 },
    { op: 'cmp', r: 0, c: 1, t: 1, from: [0, 0] },
    { op: 'sel', r: 1, c: 1, t: 2, from: [0, 1] },
    { op: 'st', r: 1, c: 0, t: 3, from: [1, 1] },
  ];
  let kernelLabel = 'Neura Spatial ReLU Kernel';

  if (/softmax/.test(n)) {
    ii = 6;
    kernelLabel = 'Neura 3-Phase Softmax (max / exp / norm)';
    ops = [
      { op: 'ld', r: 0, c: 0, t: 0 },
      { op: 'max', r: 0, c: 1, t: 1, from: [0, 0] },
      { op: 'sub', r: 1, c: 1, t: 2, from: [0, 1] },
      { op: 'mul', r: 1, c: 2, t: 3, from: [1, 1] },
      { op: 'add', r: 2, c: 2, t: 4, from: [1, 2] },
      { op: 'div', r: 2, c: 1, t: 5, from: [2, 2] },
      { op: 'st', r: 2, c: 0, t: 5, from: [2, 1] },
    ];
  } else if (/add|res/.test(n)) {
    ii = 4;
    kernelLabel = 'Neura Residual Add + ReLU Kernel';
    ops = [
      { op: 'ld.a', r: 0, c: 0, t: 0 },
      { op: 'ld.b', r: 1, c: 0, t: 0 },
      { op: 'add', r: 0, c: 1, t: 1, from: [0, 0] },
      { op: 'cmp', r: 1, c: 1, t: 2, from: [0, 1] },
      { op: 'sel', r: 1, c: 2, t: 3, from: [1, 1] },
      { op: 'st', r: 2, c: 0, t: 3, from: [1, 2] },
    ];
  } else if (/gelu|norm|tail|act/.test(n)) {
    ii = 5;
    kernelLabel = 'Neura Fused Activation + Requant Kernel';
    ops = [
      { op: 'ld', r: 0, c: 0, t: 0 },
      { op: 'mul', r: 0, c: 1, t: 1, from: [0, 0] },
      { op: 'add', r: 1, c: 1, t: 2, from: [0, 1] },
      { op: 'shft', r: 1, c: 2, t: 3, from: [1, 1] },
      { op: 'sat', r: 2, c: 1, t: 4, from: [1, 2] },
      { op: 'st', r: 2, c: 0, t: 4, from: [2, 1] },
    ];
  }

  // Clamp coordinates to actual array dimensions
  const clamped = ops.map((o) => ({
    ...o,
    r: o.r % rows,
    c: o.c % cols,
    from: o.from ? [o.from[0] % rows, o.from[1] % cols] : null,
  }));

  return { ii, kernelLabel, ops: clamped };
}

function CgraIiMappingView({ stage, inst }) {
  const arch = getCgraArch(inst);
  const schedule = useMemo(
    () => buildCgraSchedule(stage.name, arch.rows, arch.cols),
    [stage.name, arch.rows, arch.cols],
  );
  const [cycle, setCycle] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setCycle(0);
  }, [stage.name]);

  useEffect(() => {
    if (!playing) return undefined;
    const id = setInterval(() => {
      setCycle((c) => (c + 1) % schedule.ii);
    }, 850);
    return () => clearInterval(id);
  }, [playing, schedule.ii]);

  const tileSize = 78;
  const gap = 28;
  const pad = 28;
  const svgW = pad * 2 + arch.cols * tileSize + (arch.cols - 1) * gap;
  const svgH = pad * 2 + arch.rows * tileSize + (arch.rows - 1) * gap;

  const activeOps = schedule.ops.filter((o) => o.t === cycle);
  const activeMap = new Map(activeOps.map((o) => [`${o.r},${o.c}`, o]));
  const totalUsedPes = new Set(schedule.ops.map((o) => `${o.r},${o.c}`)).size;
  const utilPct = Math.round((totalUsedPes / (arch.rows * arch.cols)) * 100);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Cycle Stepper Bar */}
      <div
        className="field-group"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="btn btn-emerald"
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? <Pause size={13} /> : <Play size={13} />}
            {playing ? 'Pause II Loop' : 'Play II Loop'}
          </button>

          <div className="segmented">
            {Array.from({ length: schedule.ii }).map((_, t) => (
              <button
                key={t}
                type="button"
                className={cycle === t ? 'active' : ''}
                onClick={() => {
                  setPlaying(false);
                  setCycle(t);
                }}
              >
                t = {t}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <span className="ip-meta-chip" style={{ color: '#6ee7b7' }}>
            Backend: Amoeba → Neura
          </span>
          <span className="ip-meta-chip">II = {schedule.ii} cycles</span>
          <span className="ip-meta-chip">
            Active PEs: {totalUsedPes}/{arch.rows * arch.cols} ({utilPct}%)
          </span>
          <span className="ip-meta-chip">
            Ctrl Slots: {schedule.ii} / {arch.ctrl_mem_items}
          </span>
        </div>
      </div>

      {/* Spatial-Temporal II Mesh */}
      <div className="cgra-mesh-wrap" style={{ gap: 12 }}>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: '#a7f3d0' }}>
          {schedule.kernelLabel} — Cycle {cycle} / {schedule.ii - 1} (mod II)
        </div>

        <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`}>
          <defs>
            <marker
              id="route-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#34d399" />
            </marker>
          </defs>

          {/* Background mesh links */}
          {Array.from({ length: arch.rows }).map((_, r) =>
            Array.from({ length: arch.cols }).map((__, c) => {
              const cx = pad + c * (tileSize + gap) + tileSize / 2;
              const cy = pad + r * (tileSize + gap) + tileSize / 2;
              return (
                <g key={`links-${r}-${c}`}>
                  {c < arch.cols - 1 ? (
                    <line
                      x1={cx + tileSize / 2}
                      y1={cy}
                      x2={cx + tileSize / 2 + gap}
                      y2={cy}
                      stroke="#1e293b"
                      strokeWidth="2"
                    />
                  ) : null}
                  {r < arch.rows - 1 ? (
                    <line
                      x1={cx}
                      y1={cy + tileSize / 2}
                      x2={cx}
                      y2={cy + tileSize / 2 + gap}
                      stroke="#1e293b"
                      strokeWidth="2"
                    />
                  ) : null}
                </g>
              );
            }),
          )}

          {/* PE Tiles */}
          {Array.from({ length: arch.rows }).map((_, r) =>
            Array.from({ length: arch.cols }).map((__, c) => {
              const key = `${r},${c}`;
              const x = pad + c * (tileSize + gap);
              const y = pad + r * (tileSize + gap);
              const activeOp = activeMap.get(key);
              const everUsed = schedule.ops.some((o) => o.r === r && o.c === c);

              return (
                <g key={key} transform={`translate(${x}, ${y})`}>
                  <rect
                    width={tileSize}
                    height={tileSize}
                    rx={10}
                    fill={
                      activeOp
                        ? 'rgba(16, 185, 129, 0.22)'
                        : everUsed
                          ? 'rgba(30, 41, 59, 0.7)'
                          : '#0f172a'
                    }
                    stroke={
                      activeOp
                        ? '#34d399'
                        : everUsed
                          ? 'rgba(16, 185, 129, 0.35)'
                          : '#1e293b'
                    }
                    strokeWidth={activeOp ? 2.4 : 1.2}
                  />
                  <text
                    x={tileSize / 2}
                    y={20}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    PE({r},{c})
                  </text>
                  {activeOp ? (
                    <>
                      <rect
                        x={11}
                        y={28}
                        width={tileSize - 22}
                        height={24}
                        rx={5}
                        fill="#10b981"
                      />
                      <text
                        x={tileSize / 2}
                        y={44}
                        textAnchor="middle"
                        fill="#052e16"
                        fontSize="11.5"
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {activeOp.op}
                      </text>
                    </>
                  ) : (
                    <text
                      x={tileSize / 2}
                      y={46}
                      textAnchor="middle"
                      fill="#475569"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {everUsed ? 'idle' : '—'}
                    </text>
                  )}
                </g>
              );
            }),
          )}

          {/* Active Dataflow Routing Arrows for current cycle */}
          {activeOps
            .filter((o) => o.from)
            .map((o, i) => {
              const [fr, fc] = o.from;
              const x1 = pad + fc * (tileSize + gap) + tileSize / 2;
              const y1 = pad + fr * (tileSize + gap) + tileSize / 2;
              const x2 = pad + o.c * (tileSize + gap) + tileSize / 2;
              const y2 = pad + o.r * (tileSize + gap) + tileSize / 2;
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2 - 14;
              return (
                <path
                  key={`route-${i}`}
                  d={`M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`}
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="2.2"
                  markerEnd="url(#route-arrow)"
                />
              );
            })}
        </svg>
      </div>
    </div>
  );
}

function GemminiMappingView({ stage, inst, slots }) {
  const gArch = getGemminiArch(inst);
  const isConv = /conv/i.test(stage.name);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="field-group">
        <div className="field-group-title">
          <span>Gemmini Tiled Systolic Schedule — {isConv ? 'loop_conv' : 'loop_ws'}</span>
          <span>{gArch.meshRows}×{gArch.meshCols} {gArch.dataflow}</span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <span className="ip-meta-chip" style={{ color: '#93c5fd' }}>
            Native Command: {isConv ? 'gemmini_loop_conv_ws' : 'gemmini_loop_ws'}
          </span>
          <span className="ip-meta-chip">Tile Blocking: 16×64 (INT8 → INT32 Acc)</span>
          <span className="ip-meta-chip">SPM Publication Slots: {slots || 2}</span>
          <span className="ip-meta-chip">Captured Jobs: {stage.jobs || 1}</span>
        </div>
      </div>

      {/* Double-Buffer Pipelining Timeline */}
      <div className="cgra-mesh-wrap" style={{ alignItems: 'stretch', padding: 20, gap: 14 }}>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: '#93c5fd' }}>
          AutoLink Double-Buffered Tile Pipeline (mvin / compute / publish overlap)
        </div>
        {[
          { lane: 'TileLink DMA (mvin)', blocks: ['Tile 0 Load → Slot 0', 'Tile 1 Load → Slot 1', 'Tile 2 Load → Slot 0'], color: '#3b82f6' },
          { lane: `${gArch.meshRows}×${gArch.meshCols} Systolic MAC`, blocks: ['', 'Tile 0 Compute (Slot 0)', 'Tile 1 Compute (Slot 1)'], color: '#60a5fa' },
          { lane: 'Ext SPM Publish', blocks: ['', '', 'Tile 0 Ready → Downstream'], color: '#10b981' },
        ].map((row) => (
          <div
            key={row.lane}
            style={{
              display: 'grid',
              gridTemplateColumns: '170px repeat(3, 1fr)',
              gap: 8,
              alignItems: 'center',
            }}
          >
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#cbd5e1' }}>
              {row.lane}
            </div>
            {row.blocks.map((b, idx) => (
              <div
                key={idx}
                style={{
                  height: 36,
                  borderRadius: 6,
                  background: b ? `${row.color}26` : 'rgba(15, 23, 42, 0.5)',
                  border: b ? `1px solid ${row.color}` : '1px dashed #1e293b',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 10.5,
                  fontFamily: 'var(--font-mono)',
                  color: b ? '#f8fafc' : '#475569',
                }}
              >
                {b || 'idle'}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function GenericTaskMappingView({ stage, inst }) {
  const cat = IP_CATALOG[inst.type] || IP_CATALOG.pool;
  return (
    <div className="cgra-mesh-wrap" style={{ gap: 14 }}>
      <Cpu size={30} color={cat.color} />
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 14, fontWeight: 700 }}>
        Task &quot;{stage.name}&quot; mapped to {stage.endpoint} ({cat.label})
      </div>
      <div style={{ color: 'var(--text-secondary)', maxWidth: 520, textAlign: 'center', lineHeight: 1.55 }}>
        {inst.type === 'openfpga'
          ? 'OpenFPGA CLB/LUT4 Placement: synthesized into k4 LUT frame bitstream and programmed via TileLink MMIO before task execution.'
          : inst.type === 'pool'
            ? `Streaming Pool Pipeline: reads ${inst.element_bits ?? 8}-bit tiles from upstream SPM into ${inst.line_buffer_entries ?? 128}-entry line buffer and streams strided outputs directly to DRAM.`
            : 'Streaming AES Engine: triggers on AutoLink requestCopy, streams payload directly over TileLink, and signals reportCompute upon ciphertext drain.'}
      </div>
    </div>
  );
}

export default function TaskMappingView({ stageName, spec, onBack, onSelectStage }) {
  const stages = spec.communication?.stages || [];
  const stage = stages.find((s) => s.name === stageName);
  const inst = stage ? spec.communication?.instances?.[stage.endpoint] : null;
  const slots = stage ? spec.communication?.buffer_slots?.[stage.endpoint] : 0;
  const fusedPeers = stage?.endpoint
    ? stages.filter((s) => s.endpoint === stage.endpoint)
    : [];

  if (!stage || !inst) {
    return (
      <div className="tab-main">
        <div className="pane-header">
          <button type="button" className="btn btn-sm" onClick={onBack}>
            <ArrowLeft size={13} />
            Back to Dataflow Graph
          </button>
        </div>
        <div className="pane-body">
          Task &quot;{stageName}&quot; is unassigned or its endpoint was removed.
        </div>
      </div>
    );
  }

  const cat = IP_CATALOG[inst.type] || IP_CATALOG.cgra;

  return (
    <div className="tab-main">
      <div className="pane-header">
        <div className="breadcrumb">
          <button type="button" className="btn btn-sm" onClick={onBack}>
            <ArrowLeft size={13} />
            Back to Dataflow Graph
          </button>
          <span style={{ color: 'var(--text-muted)' }}>/</span>
          <Sparkles size={14} color={cat.color} />
          <strong style={{ fontFamily: 'var(--font-mono)' }}>{stage.name}</strong>
          <span style={{ color: 'var(--text-muted)' }}>→</span>
          <span
            style={{
              fontSize: 11,
              padding: '2px 8px',
              borderRadius: 999,
              background: cat.bg,
              color: cat.color,
              border: `1px solid ${cat.border}`,
              fontWeight: 600,
              fontFamily: 'var(--font-mono)',
            }}
          >
            {stage.endpoint} ({cat.label})
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)', fontSize: 11.5 }}>
          <Layers size={12} />
          Fine-grained task mapping view (Amoeba → {inst.type === 'cgra' ? 'Neura II Schedule' : cat.label})
        </div>
      </div>

      <div className="pane-body">
        {fusedPeers.length > 1 ? (
          <div className="diag-item info" style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <span>
              <strong>Amoeba Fused IP ({stage.endpoint}):</strong> {fusedPeers.length} tasks share
              this physical accelerator ({fusedPeers.map((p) => p.name).join(' + ')}) using resident
              control-memory / job-slot multiplexing.
            </span>
            <div className="segmented">
              {fusedPeers.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  className={p.name === stage.name ? 'active' : ''}
                  onClick={() => onSelectStage?.(p.name)}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {inst.type === 'cgra' ? (
          <CgraIiMappingView stage={stage} inst={inst} />
        ) : inst.type === 'gemmini' ? (
          <GemminiMappingView stage={stage} inst={inst} slots={slots} />
        ) : (
          <GenericTaskMappingView stage={stage} inst={inst} />
        )}
      </div>
    </div>
  );
}
