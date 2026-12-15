import React, { useState } from 'react';
import { ArrowLeft, Cpu, Download, Grid, Maximize2, Sliders, ZoomIn, ZoomOut } from 'lucide-react';
import { IP_CATALOG } from '../core/presets.js';
import {
  getCgraArch,
  getGemminiArch,
  toCgraArchYaml,
} from '../core/socModel.js';
import { usePanZoom } from '../core/usePanZoom.js';

const ALL_CGRA_FUS = [
  'add',
  'sub',
  'mul',
  'div',
  'shft',
  'logic',
  'cmp',
  'phi',
  'sel',
  'ld',
  'st',
  'fadd',
  'fmul',
];

function CgraFlowDesigner({ name, inst, spec, onUpdateInstance }) {
  const arch = getCgraArch(inst);
  const [selectedTile, setSelectedTile] = useState(null); // "r,c" or null (all tiles)
  const {
    containerRef,
    view,
    isPanning,
    onBackgroundPointerDown,
    onBackgroundPointerMove,
    onBackgroundPointerUp,
    zoomBy,
    resetView,
  } = usePanZoom({ initialZoom: 1 });

  const updateArch = (patch) => {
    onUpdateInstance(name, {
      arch: {
        ...arch,
        ...patch,
      },
    });
  };

  const getTileFus = (r, c) => {
    const key = `${r},${c}`;
    return arch.tile_overrides[key] || arch.fu_types;
  };

  const toggleFu = (fu) => {
    if (selectedTile) {
      const current = arch.tile_overrides[selectedTile] || arch.fu_types;
      const nextList = current.includes(fu)
        ? current.filter((x) => x !== fu)
        : [...current, fu];
      updateArch({
        tile_overrides: {
          ...arch.tile_overrides,
          [selectedTile]: nextList,
        },
      });
    } else {
      const nextList = arch.fu_types.includes(fu)
        ? arch.fu_types.filter((x) => x !== fu)
        : [...arch.fu_types, fu];
      updateArch({ fu_types: nextList });
    }
  };

  const handleExportArchYaml = () => {
    const text = toCgraArchYaml(name, inst, spec);
    const blob = new Blob([text], { type: 'text/yaml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name}_arch.yaml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // SVG Mesh Geometry
  const tileSize = 72;
  const gap = 26;
  const spmW = 54;
  const pad = 28;
  const meshW = arch.cols * tileSize + (arch.cols - 1) * gap;
  const meshH = arch.rows * tileSize + (arch.rows - 1) * gap;
  const svgW = pad * 2 + spmW + 28 + meshW;
  const svgH = pad * 2 + meshH;
  const gridX = pad + spmW + 28;
  const gridY = pad;

  const activeFus = selectedTile
    ? arch.tile_overrides[selectedTile] || arch.fu_types
    : arch.fu_types;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top microarchitecture quick bar */}
      <div className="field-group" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div className="field-row" style={{ width: 92 }}>
            <label className="field-label">Rows</label>
            <select
              className="field-select"
              value={arch.rows}
              onChange={(e) => {
                setSelectedTile(null);
                updateArch({ rows: Number(e.target.value) });
              }}
            >
              {[2, 4, 6, 8].map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>
          <div className="field-row" style={{ width: 92 }}>
            <label className="field-label">Cols</label>
            <select
              className="field-select"
              value={arch.cols}
              onChange={(e) => {
                setSelectedTile(null);
                updateArch({ cols: Number(e.target.value) });
              }}
            >
              {[2, 4, 6, 8].map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>
          <div className="field-row" style={{ width: 145 }}>
            <label className="field-label">NoC Topology</label>
            <select
              className="field-select"
              value={arch.topology}
              onChange={(e) => updateArch({ topology: e.target.value })}
            >
              <option value="mesh">2D Mesh</option>
              <option value="kingmesh">KingMesh (+Diag)</option>
              <option value="torus">2D Torus</option>
            </select>
          </div>
          <div className="field-row" style={{ width: 120 }}>
            <label className="field-label">Ctrl Mem Slots</label>
            <input
              type="number"
              min={8}
              max={256}
              className="field-input"
              value={arch.ctrl_mem_items}
              onChange={(e) => updateArch({ ctrl_mem_items: Number(e.target.value) })}
            />
          </div>
        </div>

        <button type="button" className="btn btn-emerald" onClick={handleExportArchYaml}>
          <Download size={13} />
          Export {name}_arch.yaml
        </button>
      </div>

      {/* CGRA-Flow Style 2D Tile Mesh Canvas with Pan & Wheel Zoom */}
      <div
        ref={containerRef}
        className="cgra-mesh-wrap panzoom-viewport"
        style={{ height: 420, cursor: isPanning ? 'grabbing' : 'grab', padding: 0 }}
        onPointerDown={onBackgroundPointerDown}
        onPointerMove={onBackgroundPointerMove}
        onPointerUp={onBackgroundPointerUp}
        onPointerLeave={onBackgroundPointerUp}
      >
        <div className="canvas-hud" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => zoomBy(-0.15)} title="Zoom Out">
            <ZoomOut size={12} />
          </button>
          <button
            type="button"
            onClick={resetView}
            style={{ fontFamily: 'var(--font-mono)', minWidth: 44 }}
          >
            {Math.round(view.zoom * 100)}%
          </button>
          <button type="button" onClick={() => zoomBy(0.15)} title="Zoom In">
            <ZoomIn size={12} />
          </button>
          <button type="button" onClick={resetView} title="Recenter">
            <Maximize2 size={11} />
          </button>
        </div>
        <svg
          width="100%"
          height="100%"
          style={{ display: 'block', userSelect: 'none' }}
        >
          <g transform={`translate(${view.panX + 36}, ${view.panY + 12}) scale(${view.zoom})`}>
          {/* West-side Data SPM Banks */}
          {Array.from({ length: arch.rows }).map((_, r) => {
            const y = gridY + r * (tileSize + gap);
            const tileCenterY = y + tileSize / 2;
            return (
              <g key={`spm-${r}`}>
                <rect
                  x={pad}
                  y={y + 8}
                  width={spmW}
                  height={tileSize - 16}
                  rx={6}
                  fill="rgba(59, 130, 246, 0.14)"
                  stroke="#3b82f6"
                  strokeWidth="1.3"
                />
                <text
                  x={pad + spmW / 2}
                  y={tileCenterY - 2}
                  textAnchor="middle"
                  fill="#93c5fd"
                  fontSize="9.5"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  SPM
                </text>
                <text
                  x={pad + spmW / 2}
                  y={tileCenterY + 11}
                  textAnchor="middle"
                  fill="#60a5fa"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  B{r * 2}..{r * 2 + 1}
                </text>
                <line
                  x1={pad + spmW}
                  y1={tileCenterY}
                  x2={gridX}
                  y2={tileCenterY}
                  stroke="#3b82f6"
                  strokeWidth="1.8"
                />
              </g>
            );
          })}

          {/* Mesh Links */}
          {Array.from({ length: arch.rows }).map((_, r) =>
            Array.from({ length: arch.cols }).map((__, c) => {
              const cx = gridX + c * (tileSize + gap) + tileSize / 2;
              const cy = gridY + r * (tileSize + gap) + tileSize / 2;
              const lines = [];
              if (c < arch.cols - 1) {
                lines.push(
                  <line
                    key={`h-${r}-${c}`}
                    x1={cx + tileSize / 2}
                    y1={cy}
                    x2={cx + tileSize / 2 + gap}
                    y2={cy}
                    stroke="#334155"
                    strokeWidth="2"
                  />,
                );
              }
              if (r < arch.rows - 1) {
                lines.push(
                  <line
                    key={`v-${r}-${c}`}
                    x1={cx}
                    y1={cy + tileSize / 2}
                    x2={cx}
                    y2={cy + tileSize / 2 + gap}
                    stroke="#334155"
                    strokeWidth="2"
                  />,
                );
              }
              if (arch.topology === 'kingmesh' && r < arch.rows - 1 && c < arch.cols - 1) {
                lines.push(
                  <line
                    key={`d1-${r}-${c}`}
                    x1={cx + tileSize / 2}
                    y1={cy + tileSize / 2}
                    x2={cx + tileSize / 2 + gap}
                    y2={cy + tileSize / 2 + gap}
                    stroke="rgba(16, 185, 129, 0.35)"
                    strokeWidth="1.3"
                    strokeDasharray="3 2"
                  />,
                  <line
                    key={`d2-${r}-${c}`}
                    x1={cx + tileSize / 2 + gap}
                    y1={cy + tileSize / 2}
                    x2={cx + tileSize / 2}
                    y2={cy + tileSize / 2 + gap}
                    stroke="rgba(16, 185, 129, 0.35)"
                    strokeWidth="1.3"
                    strokeDasharray="3 2"
                  />,
                );
              }
              return lines;
            }),
          )}

          {/* CGRA Tiles */}
          {Array.from({ length: arch.rows }).map((_, r) =>
            Array.from({ length: arch.cols }).map((__, c) => {
              const key = `${r},${c}`;
              const x = gridX + c * (tileSize + gap);
              const y = gridY + r * (tileSize + gap);
              const fus = getTileFus(r, c);
              const hasOverride = Boolean(arch.tile_overrides[key]);
              const isSelected = selectedTile === key;
              const isMemTile = c === 0;

              return (
                <g
                  key={key}
                  transform={`translate(${x}, ${y})`}
                  style={{ cursor: 'pointer' }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => setSelectedTile(isSelected ? null : key)}
                >
                  <rect
                    width={tileSize}
                    height={tileSize}
                    rx={9}
                    fill={isSelected ? 'rgba(16, 185, 129, 0.16)' : '#141d2e'}
                    stroke={
                      isSelected
                        ? '#34d399'
                        : hasOverride
                          ? '#f59e0b'
                          : isMemTile
                            ? '#3b82f6'
                            : 'rgba(16, 185, 129, 0.5)'
                    }
                    strokeWidth={isSelected ? 2.4 : 1.4}
                  />
                  <text
                    x={tileSize / 2}
                    y={22}
                    textAnchor="middle"
                    fill="#f8fafc"
                    fontSize="11.5"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    PE({r},{c})
                  </text>
                  <text
                    x={tileSize / 2}
                    y={39}
                    textAnchor="middle"
                    fill="#6ee7b7"
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {fus.length} FUs
                  </text>
                  <text
                    x={tileSize / 2}
                    y={55}
                    textAnchor="middle"
                    fill={isMemTile ? '#93c5fd' : '#64748b'}
                    fontSize="8.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {isMemTile ? 'MEM + ALU' : hasOverride ? 'CUSTOM' : 'ALU'}
                  </text>
                </g>
              );
            }),
          )}
          </g>
        </svg>
      </div>

      {/* Functional Unit Editor (Global or Selected PE) */}
      <div className="field-group">
        <div className="field-group-title">
          <span>
            Functional Units —{' '}
            {selectedTile ? `Tile PE(${selectedTile}) Override` : 'All Tiles Default'}
          </span>
          {selectedTile ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setSelectedTile(null)}
            >
              Edit Global Default
            </button>
          ) : (
            <span style={{ fontSize: 10.5, fontWeight: 400, color: 'var(--text-muted)' }}>
              Click any PE tile above to customize its FUs individually
            </span>
          )}
        </div>
        <div className="fu-chip-grid">
          {ALL_CGRA_FUS.map((fu) => {
            const enabled = activeFus.includes(fu);
            return (
              <button
                key={fu}
                type="button"
                className={`fu-chip ${enabled ? 'enabled' : ''}`}
                onClick={() => toggleFu(fu)}
              >
                {enabled ? '✓ ' : '+ '}
                {fu}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function GemminiDesigner({ name, inst, onUpdateInstance }) {
  const gArch = getGemminiArch(inst);
  const updateArch = (patch) => {
    onUpdateInstance(name, { arch: { ...gArch, ...patch } });
  };
  const previewDim = Math.min(8, Math.max(4, Math.round(gArch.meshRows / 2)));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="field-group" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
        <div className="field-row" style={{ width: 120 }}>
          <label className="field-label">Systolic DIM</label>
          <select
            className="field-select"
            value={gArch.meshRows}
            onChange={(e) => {
              const v = Number(e.target.value);
              updateArch({ meshRows: v, meshCols: v });
            }}
          >
            {[4, 8, 16, 32].map((v) => (
              <option key={v} value={v}>{v}×{v}</option>
            ))}
          </select>
        </div>
        <div className="field-row" style={{ width: 140 }}>
          <label className="field-label">Dataflow</label>
          <select
            className="field-select"
            value={gArch.dataflow}
            onChange={(e) => updateArch({ dataflow: e.target.value })}
          >
            <option value="WS">Weight Stationary (WS)</option>
            <option value="OS">Output Stationary (OS)</option>
            <option value="BOTH">Configurable (WS+OS)</option>
          </select>
        </div>
        <div className="field-row" style={{ width: 130 }}>
          <label className="field-label">Scratchpad (KiB)</label>
          <input
            type="number"
            className="field-input"
            value={gArch.sp_capacity_kb}
            onChange={(e) => updateArch({ sp_capacity_kb: Number(e.target.value) })}
          />
        </div>
        <div className="field-row" style={{ width: 130 }}>
          <label className="field-label">Accumulator (KiB)</label>
          <input
            type="number"
            className="field-input"
            value={gArch.acc_capacity_kb}
            onChange={(e) => updateArch({ acc_capacity_kb: Number(e.target.value) })}
          />
        </div>
      </div>

      <div className="cgra-mesh-wrap" style={{ gap: 16 }}>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: '#93c5fd' }}>
          Gemmini {gArch.meshRows}×{gArch.meshCols} Systolic Array ({gArch.dataflow}) ·
          Native loop_ws / loop_conv
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${previewDim}, 28px)`,
            gap: 5,
            padding: 14,
            background: '#141d2e',
            borderRadius: 10,
            border: '1px solid rgba(59, 130, 246, 0.45)',
          }}
        >
          {Array.from({ length: previewDim * previewDim }).map((_, idx) => (
            <div
              key={idx}
              style={{
                width: 28,
                height: 28,
                borderRadius: 5,
                background: 'rgba(59, 130, 246, 0.16)',
                border: '1px solid rgba(59, 130, 246, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 8.5,
                fontFamily: 'var(--font-mono)',
                color: '#93c5fd',
              }}
            >
              MAC
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <span className="ip-meta-chip">Scratchpad: {gArch.sp_capacity_kb} KiB</span>
          <span className="ip-meta-chip">Accumulator: {gArch.acc_capacity_kb} KiB (INT32)</span>
          <span className="ip-meta-chip">
            Cmd Queue: {inst.command_capacity ?? 32} · Patch Table: {inst.patch_capacity ?? 32}
          </span>
        </div>
      </div>
    </div>
  );
}

function GenericIpDesigner({ name, inst }) {
  const cat = IP_CATALOG[inst.type] || IP_CATALOG.pool;
  return (
    <div className="cgra-mesh-wrap" style={{ gap: 14 }}>
      <Cpu size={32} color={cat.color} />
      <div style={{ fontSize: 15, fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
        {name} — {cat.label} ({cat.role})
      </div>
      <div style={{ color: 'var(--text-secondary)', maxWidth: 520, textAlign: 'center', lineHeight: 1.55 }}>
        {inst.type === 'pool'
          ? 'Streaming Max/Avg Pool accelerator attached via RoCC/AutoLink. Pulls tiles directly from upstream CGRA SPM over TileLink and writes strided outputs straight to DRAM without a publication SPM.'
          : inst.type === 'aes'
            ? 'Streaming AES crypto engine. Starts reading on AutoLink requestCopy, holds reportCopy until payload drains, and streams ciphertext directly over TileLink.'
            : 'OpenFPGA frame-based k4 LUT fabric exposed as a TileLink MMIO peripheral. Supports runtime bitstream programming (note: concurrent CGRA + OpenFPGA is currently unsupported in Chipyard).'}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <span className="ip-meta-chip">Interface: {cat.roccOpcode}</span>
        {inst.element_bits ? <span className="ip-meta-chip">Element Width: {inst.element_bits}-bit</span> : null}
        {inst.line_buffer_entries ? (
          <span className="ip-meta-chip">Line Buffer: {inst.line_buffer_entries} entries</span>
        ) : null}
        {inst.fabric ? <span className="ip-meta-chip">Fabric: {inst.fabric}</span> : null}
      </div>
    </div>
  );
}

export default function IpDetailDesigner({
  instanceName,
  spec,
  onBack,
  onUpdateInstance,
}) {
  const inst = spec.communication?.instances?.[instanceName];
  if (!inst) {
    return (
      <div className="tab-main">
        <div className="pane-header">
          <button type="button" className="btn btn-sm" onClick={onBack}>
            <ArrowLeft size={13} />
            Back to SoC Architecture
          </button>
        </div>
        <div className="pane-body">Instance &quot;{instanceName}&quot; no longer exists.</div>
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
            Back to SoC Architecture
          </button>
          <span style={{ color: 'var(--text-muted)' }}>/</span>
          <Grid size={14} color={cat.color} />
          <strong style={{ fontFamily: 'var(--font-mono)' }}>{instanceName}</strong>
          <span
            style={{
              fontSize: 11,
              padding: '2px 8px',
              borderRadius: 999,
              background: cat.bg,
              color: cat.color,
              border: `1px solid ${cat.border}`,
              fontWeight: 600,
            }}
          >
            {cat.label} Microarchitecture
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)', fontSize: 11.5 }}>
          <Sliders size={12} />
          Scroll wheel to zoom · Drag background to pan · Tune ports &amp; slots in right Inspector
        </div>
      </div>

      <div className="pane-body">
        {inst.type === 'cgra' ? (
          <CgraFlowDesigner
            name={instanceName}
            inst={inst}
            spec={spec}
            onUpdateInstance={onUpdateInstance}
          />
        ) : inst.type === 'gemmini' ? (
          <GemminiDesigner
            name={instanceName}
            inst={inst}
            onUpdateInstance={onUpdateInstance}
          />
        ) : (
          <GenericIpDesigner name={instanceName} inst={inst} />
        )}
      </div>
    </div>
  );
}
