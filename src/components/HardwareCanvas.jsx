import React, { useState } from 'react';
import { GripVertical, Layers, Server, Sliders } from 'lucide-react';
import { IP_CATALOG } from '../core/presets.js';
import {
  formatBytes,
  formatHex,
  getCgraArch,
  getGemminiArch,
} from '../core/socModel.js';

/**
 * Interactive SoC Architecture Schematic:
 * - Drag-and-drop IP Palette onto the TileLink + AutoLink Bus
 * - Single-click any attached IP block to jump directly into its fine-grained Microarchitecture Designer
 * - Click × on any IP block to detach it from the bus
 */
export default function HardwareCanvas({
  spec,
  execMode,
  memoryRegions,
  selection,
  onSelect,
  onAddInstance,
  onRemoveInstance,
  onDrillDownIp,
}) {
  const [draggingType, setDraggingType] = useState(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const instances = spec.communication?.instances || {};
  const stages = spec.communication?.stages || [];
  const bufferSlots = spec.communication?.buffer_slots || {};
  const capacity = spec.communication?.capacity || {};
  const ctrlBits = spec.execution?.ctrl_count_bits ?? 11;
  const runCap = spec.communication?.run_capacity ?? 1;

  const instanceEntries = Object.entries(instances);
  const usesRoCCGroup = instanceEntries.length > 3;

  // Schematic geometry (reserve room for drop-slot when dragging)
  const ipCardW = 178;
  const ipCardH = 114;
  const ipGap = 24;
  const padX = 36;
  const slotCount = instanceEntries.length + (isDragOver ? 1 : 0);
  const count = Math.max(1, slotCount);
  const svgW = Math.max(880, padX * 2 + count * ipCardW + (count - 1) * ipGap);
  const svgH = 404;

  const tileLinkY = 128;
  const autoLinkY = 186;
  const ipRowY = 248;

  const busLeft = padX;
  const busRight = svgW - padX;
  const busW = busRight - busLeft;

  const totalIpW = slotCount * ipCardW + Math.max(0, slotCount - 1) * ipGap;
  const ipStartX = Math.max(padX, (svgW - totalIpW) / 2);

  const handleDragStart = (e, type) => {
    setDraggingType(type);
    e.dataTransfer.setData('text/plain', type);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const droppedType = e.dataTransfer.getData('text/plain') || draggingType;
    setIsDragOver(false);
    setDraggingType(null);
    if (droppedType && IP_CATALOG[droppedType]) {
      onAddInstance(droppedType);
    }
  };

  return (
    <div className="tab-main">
      <div className="pane-header">
        <div className="pane-title">
          <Layers size={15} color="#60a5fa" />
          <span>SoC Interconnect &amp; Accelerator Schematic</span>
          <span className="pane-subtitle">
            Drag IPs onto the TileLink bus · Click any IP to open fine-grained designer
          </span>
        </div>

        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onSelect({ kind: 'soc' })}
        >
          <Sliders size={12} />
          SoC Globals
        </button>
      </div>

      <div className="pane-body">
        {/* Draggable IP Palette */}
        <div className="ip-palette">
          <span className="ip-palette-label">IP Library (drag onto bus):</span>
          {Object.values(IP_CATALOG).map((item) => (
            <div
              key={item.type}
              draggable
              onDragStart={(e) => handleDragStart(e, item.type)}
              onDragEnd={() => {
                setDraggingType(null);
                setIsDragOver(false);
              }}
              className="ip-palette-chip"
              style={{
                borderColor: item.border,
                background: item.bg,
              }}
              title={`Drag ${item.label} onto the TileLink bus below`}
            >
              <GripVertical size={13} color={item.color} />
              <span style={{ color: '#f8fafc', fontWeight: 600 }}>{item.label}</span>
              <span style={{ color: 'var(--text-secondary)', fontSize: 10.5 }}>{item.role}</span>
            </div>
          ))}
        </div>

        {/* Interactive Bus / NoC Schematic SVG (Drop Target) */}
        <div
          className={`schematic-wrap ${isDragOver ? 'drop-active' : ''}`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <svg
            width={svgW}
            height={svgH}
            viewBox={`0 0 ${svgW} ${svgH}`}
            style={{ display: 'block', margin: '0 auto' }}
          >
            <defs>
              <linearGradient id="tilelink-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.35" />
                <stop offset="50%" stopColor="#2563eb" stopOpacity="0.52" />
                <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.35" />
              </linearGradient>
              <linearGradient id="autolink-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#059669" stopOpacity="0.28" />
                <stop offset="50%" stopColor="#10b981" stopOpacity="0.44" />
                <stop offset="100%" stopColor="#059669" stopOpacity="0.28" />
              </linearGradient>
            </defs>

            {/* Rocket Core */}
            <g
              transform={`translate(${busLeft}, 20)`}
              style={{ cursor: 'pointer' }}
              onClick={() => onSelect({ kind: 'soc' })}
            >
              <rect
                width={255}
                height={68}
                rx={10}
                fill="#131d31"
                stroke="#60a5fa"
                strokeWidth="1.6"
              />
              <rect width={6} height={68} rx={3} fill="#3b82f6" />
              <text x={18} y={26} fill="#f8fafc" fontSize="13" fontWeight="700">
                Rocket RISC-V Host Core
              </text>
              <text
                x={18}
                y={44}
                fill="#93c5fd"
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {usesRoCCGroup ? 'RoCCGroup (custom0/funct127)' : 'Direct RoCC (custom0..3)'}
              </text>
              <text x={18} y={59} fill="#64748b" fontSize="10">
                Configures jobs, MMIO &amp; input_ready
              </text>
            </g>

            {/* Rocket -> TileLink tap */}
            <line
              x1={busLeft + 90}
              y1={88}
              x2={busLeft + 90}
              y2={tileLinkY}
              stroke="#3b82f6"
              strokeWidth="2.5"
            />
            <circle cx={busLeft + 90} cy={tileLinkY} r="4" fill="#60a5fa" />
            <text
              x={busLeft + 98}
              y={111}
              fill="#93c5fd"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              MMIO / DMA
            </text>

            {/* Rocket -> AutoLink Root tap */}
            <line
              x1={busLeft + 210}
              y1={88}
              x2={busLeft + 210}
              y2={autoLinkY}
              stroke={execMode === 'Manual' ? '#475569' : '#10b981'}
              strokeWidth="2"
              strokeDasharray={execMode === 'Manual' ? '4 4' : undefined}
            />
            <circle
              cx={busLeft + 210}
              cy={autoLinkY}
              r="4"
              fill={execMode === 'Manual' ? '#64748b' : '#34d399'}
            />
            <text
              x={busLeft + 218}
              y={111}
              fill={execMode === 'Manual' ? '#64748b' : '#6ee7b7'}
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              AutoLinkRoot
            </text>

            {/* System DRAM */}
            <g
              transform={`translate(${busRight - 220}, 20)`}
              style={{ cursor: 'pointer' }}
              onClick={() => onSelect({ kind: 'soc' })}
            >
              <rect
                width={220}
                height={68}
                rx={10}
                fill="#131d31"
                stroke="#94a3b8"
                strokeWidth="1.4"
              />
              <text x={16} y={26} fill="#f8fafc" fontSize="13" fontWeight="700">
                System DRAM
              </text>
              <text
                x={16}
                y={44}
                fill="#cbd5e1"
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
              >
                TileLink Memory Port
              </text>
              <text x={16} y={59} fill="#64748b" fontSize="10">
                Weights · Inputs · Named Buffers
              </text>
            </g>

            {/* DRAM -> TileLink tap */}
            <line
              x1={busRight - 110}
              y1={88}
              x2={busRight - 110}
              y2={tileLinkY}
              stroke="#3b82f6"
              strokeWidth="2.5"
            />
            <circle cx={busRight - 110} cy={tileLinkY} r="4" fill="#60a5fa" />
            <text
              x={busRight - 102}
              y={111}
              fill="#93c5fd"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              Payload
            </text>

            {/* TILELINK SYSTEM BUS BAR */}
            <g transform={`translate(${busLeft}, ${tileLinkY})`}>
              <rect
                width={busW}
                height={34}
                rx={7}
                fill="url(#tilelink-grad)"
                stroke={isDragOver ? '#38bdf8' : '#3b82f6'}
                strokeWidth={isDragOver ? 2.4 : 1.6}
              />
              <text
                x={16}
                y={21}
                fill="#dbeafe"
                fontSize="11.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                TileLink System Bus / Crossbar
              </text>
              <text
                x={busW - 16}
                y={21}
                textAnchor="end"
                fill="#93c5fd"
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
              >
                Payload Data · Accelerator DMA · Shared SPM &amp; DRAM Access
              </text>
            </g>

            {/* AUTOLINK CONTROL FABRIC BAR */}
            <g transform={`translate(${busLeft}, ${autoLinkY})`}>
              <rect
                width={busW}
                height={30}
                rx={7}
                fill={execMode === 'Manual' ? 'rgba(30,41,59,0.5)' : 'url(#autolink-grad)'}
                stroke={execMode === 'Manual' ? '#475569' : '#10b981'}
                strokeWidth="1.4"
                strokeDasharray={execMode === 'Manual' ? '6 4' : undefined}
              />
              <text
                x={16}
                y={19}
                fill={execMode === 'Manual' ? '#94a3b8' : '#d1fae5'}
                fontSize="11"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {execMode === 'Manual'
                  ? 'AutoLink Control Fabric (Bypassed — CPU Manual Mode)'
                  : 'AutoLink Control Fabric (Ready/Valid Control Only — No Payload)'}
              </text>
              <text
                x={busW - 16}
                y={19}
                textAnchor="end"
                fill={execMode === 'Manual' ? '#64748b' : '#6ee7b7'}
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                runs={runCap} · ctrl={ctrlBits}b{capacity.results ? ` · res=${capacity.results}` : ''}
              </text>
            </g>

            {/* ATTACHED IP NODES (Single-click directly opens fine-grained designer!) */}
            {instanceEntries.map(([name, inst], idx) => {
              const cat = IP_CATALOG[inst.type] || IP_CATALOG.cgra;
              const x = ipStartX + idx * (ipCardW + ipGap);
              const y = ipRowY;
              const isSelected = selection?.kind === 'instance' && selection.id === name;
              const mappedStages = stages.filter((s) => s.endpoint === name);
              const slots = bufferSlots[name];
              const hasAutoLink = inst.type !== 'openfpga';

              const tlTapX = x + 46;
              const alTapX = x + ipCardW - 46;

              let microLine = cat.role;
              if (inst.type === 'cgra') {
                const arch = getCgraArch(inst);
                microLine = `${arch.rows}×${arch.cols} ${arch.topology} · ${arch.fu_types.length} FUs`;
              } else if (inst.type === 'gemmini') {
                const gArch = getGemminiArch(inst);
                microLine = `${gArch.meshRows}×${gArch.meshCols} ${gArch.dataflow} · ${gArch.sp_capacity_kb}KB SP`;
              } else if (inst.type === 'pool') {
                microLine = `${inst.element_bits ?? 8}-bit · ${inst.line_buffer_entries ?? 128} linebuf`;
              }

              return (
                <g key={name}>
                  {/* TileLink vertical tap */}
                  <line
                    x1={tlTapX}
                    y1={tileLinkY + 34}
                    x2={tlTapX}
                    y2={y}
                    stroke="#3b82f6"
                    strokeWidth="2.2"
                  />
                  <circle cx={tlTapX} cy={tileLinkY + 34} r="3.8" fill="#60a5fa" />
                  <circle cx={tlTapX} cy={y} r="3.5" fill="#60a5fa" />

                  {/* AutoLink vertical tap */}
                  {hasAutoLink ? (
                    <>
                      <line
                        x1={alTapX}
                        y1={autoLinkY + 30}
                        x2={alTapX}
                        y2={y}
                        stroke={execMode === 'Manual' ? '#475569' : '#10b981'}
                        strokeWidth="1.8"
                        strokeDasharray={execMode === 'Manual' ? '4 3' : undefined}
                      />
                      <circle
                        cx={alTapX}
                        cy={autoLinkY + 30}
                        r="3.5"
                        fill={execMode === 'Manual' ? '#64748b' : '#34d399'}
                      />
                      <circle
                        cx={alTapX}
                        cy={y}
                        r="3.2"
                        fill={execMode === 'Manual' ? '#64748b' : '#34d399'}
                      />
                    </>
                  ) : null}

                  {/* IP Hardware Block — single click opens fine-grained designer directly! */}
                  <g
                    transform={`translate(${x}, ${y})`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => onDrillDownIp(name)}
                  >
                    <title>Click to open {name} ({cat.label}) microarchitecture designer</title>
                    <rect
                      width={ipCardW}
                      height={ipCardH}
                      rx={10}
                      fill="#141d2e"
                      stroke={isSelected ? '#38bdf8' : cat.color}
                      strokeWidth={isSelected ? 2.4 : 1.5}
                    />
                    <rect width={ipCardW} height={5} rx={2} fill={cat.color} />

                    {/* Remove × button */}
                    <g
                      transform={`translate(${ipCardW - 24}, 12)`}
                      style={{ cursor: 'pointer' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveInstance(name);
                      }}
                    >
                      <title>Detach {name} from TileLink bus</title>
                      <rect
                        width={17}
                        height={17}
                        rx={4}
                        fill="rgba(244, 63, 94, 0.14)"
                        stroke="rgba(244, 63, 94, 0.45)"
                        strokeWidth="1"
                      />
                      <text
                        x={8.5}
                        y={12.5}
                        textAnchor="middle"
                        fill="#fda4af"
                        fontSize="12"
                        fontWeight="700"
                        style={{ pointerEvents: 'none' }}
                      >
                        ×
                      </text>
                    </g>

                    <text
                      x={12}
                      y={28}
                      fill="#f8fafc"
                      fontSize="13.5"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                      style={{ pointerEvents: 'none' }}
                    >
                      {name}
                    </text>

                    <text
                      x={12}
                      y={46}
                      fill={cat.color}
                      fontSize="10.5"
                      fontWeight="600"
                      style={{ pointerEvents: 'none' }}
                    >
                      {cat.label}
                    </text>

                    <text
                      x={12}
                      y={66}
                      fill="#94a3b8"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                      style={{ pointerEvents: 'none' }}
                    >
                      {microLine}
                    </text>

                    <text
                      x={12}
                      y={84}
                      fill="#64748b"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                      style={{ pointerEvents: 'none' }}
                    >
                      {slots ? `slots:${slots} · ` : ''}
                      {mappedStages.length} task{mappedStages.length === 1 ? '' : 's'}
                    </text>

                    <text
                      x={12}
                      y={102}
                      fill={cat.color}
                      fontSize="9.5"
                      fontWeight="600"
                      style={{ pointerEvents: 'none' }}
                    >
                      Click to design microarch →
                    </text>
                  </g>
                </g>
              );
            })}

            {/* Live Drop-Slot Preview when dragging an IP from the Palette */}
            {isDragOver ? (
              (() => {
                const idx = instanceEntries.length;
                const x = ipStartX + idx * (ipCardW + ipGap);
                const y = ipRowY;
                const cat = IP_CATALOG[draggingType] || IP_CATALOG.cgra;
                return (
                  <g>
                    <line
                      x1={x + 46}
                      y1={tileLinkY + 34}
                      x2={x + 46}
                      y2={y}
                      stroke="#38bdf8"
                      strokeWidth="2.2"
                      strokeDasharray="4 3"
                    />
                    <line
                      x1={x + ipCardW - 46}
                      y1={autoLinkY + 30}
                      x2={x + ipCardW - 46}
                      y2={y}
                      stroke="#34d399"
                      strokeWidth="1.8"
                      strokeDasharray="4 3"
                    />
                    <g transform={`translate(${x}, ${y})`}>
                      <rect
                        width={ipCardW}
                        height={ipCardH}
                        rx={10}
                        fill="rgba(56, 189, 248, 0.1)"
                        stroke="#38bdf8"
                        strokeWidth="2"
                        strokeDasharray="6 4"
                      />
                      <text
                        x={ipCardW / 2}
                        y={ipCardH / 2 - 4}
                        textAnchor="middle"
                        fill="#7dd3fc"
                        fontSize="12"
                        fontWeight="700"
                      >
                        Drop to Attach
                      </text>
                      <text
                        x={ipCardW / 2}
                        y={ipCardH / 2 + 15}
                        textAnchor="middle"
                        fill={cat.color}
                        fontSize="11"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {cat.label}
                      </text>
                    </g>
                  </g>
                );
              })()
            ) : null}

            {instanceEntries.length === 0 && !isDragOver ? (
              <g transform={`translate(${svgW / 2 - 180}, ${ipRowY + 14})`}>
                <rect
                  width={360}
                  height={78}
                  rx={10}
                  fill="rgba(15, 23, 42, 0.7)"
                  stroke="#475569"
                  strokeDasharray="6 4"
                />
                <text
                  x={180}
                  y={34}
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="12.5"
                  fontWeight="600"
                >
                  Drag an IP from the Palette above onto the Bus
                </text>
                <text x={180} y={54} textAnchor="middle" fill="#64748b" fontSize="11">
                  Gemmini · VectorCGRA · Pool · AES · OpenFPGA
                </text>
              </g>
            ) : null}
          </svg>
        </div>

        {/* Physical Memory Map */}
        <div className="mem-map-box">
          <div className="mem-map-header">
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Server size={13} color="#94a3b8" />
              Physical SPM Address Map (TileLink)
            </span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
              CGRA Local: {spec.memory?.data_mem_size_global ?? 128}w (
              {spec.memory?.num_banks_per_cgra ?? 8} banks)
            </span>
          </div>

          <div className="mem-region-grid">
            {memoryRegions.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                No SPM-backed instances attached.
              </div>
            ) : (
              memoryRegions.map((reg) => {
                const cat = IP_CATALOG[reg.type] || IP_CATALOG.cgra;
                return (
                  <div
                    key={reg.id}
                    className={`mem-region ${reg.overlap ? 'overlap' : ''}`}
                    style={{ borderLeft: `3px solid ${reg.overlap ? '#f43f5e' : cat.color}` }}
                  >
                    <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                      {reg.label}
                    </span>
                    <span className="mem-addr">
                      {formatHex(reg.base)} → {formatHex(reg.end)}
                      {reg.overlap ? ' ⚠ OVERLAP' : ''}
                    </span>
                    <span className="mem-size">{formatBytes(reg.size)}</span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
