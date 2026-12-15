import React, { useRef, useState } from 'react';
import { GripVertical, Layers, Server, Sliders } from 'lucide-react';
import { IP_CATALOG } from '../core/presets.js';
import {
  formatBytes,
  formatHex,
  getCgraArch,
  getGemminiArch,
} from '../core/socModel.js';

/**
 * Interactive Free-Form 2D SoC Architecture Schematic:
 * - Drag IPs from the Palette and drop them ANYWHERE on the canvas (above or below the bus)
 * - Drag already-placed IP blocks freely to reposition them; TileLink & AutoLink taps auto-route
 * - Single-click any IP block (< 6px drag) to jump directly into its fine-grained designer
 * - Click × on any IP block to detach it
 */
export default function HardwareCanvas({
  spec,
  execMode,
  memoryRegions,
  selection,
  onSelect,
  onAddInstance,
  onMoveInstance,
  onRemoveInstance,
  onDrillDownIp,
}) {
  const svgRef = useRef(null);
  const [draggingPaletteType, setDraggingPaletteType] = useState(null);
  const [dropPreview, setDropPreview] = useState(null); // { x, y }
  const [movingIp, setMovingIp] = useState(null); // { name, startX, startY, origX, origY, curX, curY, moved }

  const instances = spec.communication?.instances || {};
  const stages = spec.communication?.stages || [];
  const bufferSlots = spec.communication?.buffer_slots || {};
  const capacity = spec.communication?.capacity || {};
  const ctrlBits = spec.execution?.ctrl_count_bits ?? 11;
  const runCap = spec.communication?.run_capacity ?? 1;

  const instanceEntries = Object.entries(instances);
  const usesRoCCGroup = instanceEntries.length > 3;

  const ipCardW = 174;
  const ipCardH = 108;
  const ipGap = 22;
  const padX = 34;

  // Canvas dimensions — generous 2D space above & below the central TileLink/AutoLink bus
  const defaultRowW = instanceEntries.length * ipCardW + Math.max(0, instanceEntries.length - 1) * ipGap;
  const svgW = Math.max(1020, defaultRowW + padX * 2);
  const svgH = 510;

  const tileLinkY = 200;
  const autoLinkY = 248;
  const busLeft = padX;
  const busRight = svgW - padX;
  const busW = busRight - busLeft;

  const defaultStartX = Math.max(padX, (svgW - defaultRowW) / 2);

  const getIpPos = (name, inst, idx) => {
    if (movingIp && movingIp.name === name) {
      return { x: movingIp.curX, y: movingIp.curY };
    }
    if (inst.pos && typeof inst.pos.x === 'number' && typeof inst.pos.y === 'number') {
      return inst.pos;
    }
    // Default neat placement below the AutoLink bus
    return {
      x: defaultStartX + idx * (ipCardW + ipGap),
      y: 332,
    };
  };

  // Convert client pointer to SVG coordinate space
  const clientToSvg = (clientX, clientY) => {
    const svg = svgRef.current;
    if (!svg) return { x: 200, y: 330 };
    const rect = svg.getBoundingClientRect();
    const scaleX = svgW / rect.width;
    const scaleY = svgH / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  const clampPos = (x, y) => ({
    x: Math.max(12, Math.min(svgW - ipCardW - 12, x)),
    y: Math.max(12, Math.min(svgH - ipCardH - 12, y)),
  });

  // Palette HTML5 drag-and-drop handlers
  const handlePaletteDragStart = (e, type) => {
    setDraggingPaletteType(type);
    e.dataTransfer.setData('text/plain', type);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleCanvasDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const pt = clientToSvg(e.clientX, e.clientY);
    setDropPreview(clampPos(pt.x - ipCardW / 2, pt.y - ipCardH / 2));
  };

  const handleCanvasDragLeave = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setDropPreview(null);
    }
  };

  const handleCanvasDrop = (e) => {
    e.preventDefault();
    const droppedType = e.dataTransfer.getData('text/plain') || draggingPaletteType;
    const pt = clientToSvg(e.clientX, e.clientY);
    const pos = clampPos(pt.x - ipCardW / 2, pt.y - ipCardH / 2);
    setDropPreview(null);
    setDraggingPaletteType(null);
    if (droppedType && IP_CATALOG[droppedType]) {
      onAddInstance(droppedType, pos);
    }
  };

  // Pointer drag to freely reposition existing IP blocks (or click to open microarch designer)
  const handleIpPointerDown = (e, name, pos) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const pt = clientToSvg(e.clientX, e.clientY);
    setMovingIp({
      name,
      startX: pt.x,
      startY: pt.y,
      origX: pos.x,
      origY: pos.y,
      curX: pos.x,
      curY: pos.y,
      moved: false,
    });
  };

  const handleSvgPointerMove = (e) => {
    if (!movingIp) return;
    const pt = clientToSvg(e.clientX, e.clientY);
    const dx = pt.x - movingIp.startX;
    const dy = pt.y - movingIp.startY;
    const moved = movingIp.moved || Math.hypot(dx, dy) >= 6;
    const clamped = clampPos(movingIp.origX + dx, movingIp.origY + dy);
    setMovingIp((prev) => (prev ? { ...prev, curX: clamped.x, curY: clamped.y, moved } : null));
  };

  const handleSvgPointerUp = () => {
    if (!movingIp) return;
    const finished = movingIp;
    setMovingIp(null);
    if (finished.moved) {
      onMoveInstance(finished.name, { x: finished.curX, y: finished.curY });
    } else {
      onDrillDownIp(finished.name);
    }
  };

  // Helper to compute clean bus tap line from IP (whether above or below the bus!)
  const renderBusTaps = (x, y, hasAutoLink, isPreview = false) => {
    const isAboveBus = y + ipCardH / 2 < tileLinkY + 17;
    const tlTapX = Math.max(busLeft + 10, Math.min(busRight - 10, x + 44));
    const alTapX = Math.max(busLeft + 10, Math.min(busRight - 10, x + ipCardW - 44));
    const ipEdgeY = isAboveBus ? y + ipCardH : y;
    const tlBusY = isAboveBus ? tileLinkY : tileLinkY + 32;
    const alBusY = isAboveBus ? autoLinkY : autoLinkY + 28;

    return (
      <g>
        {/* TileLink tap */}
        <line
          x1={tlTapX}
          y1={tlBusY}
          x2={tlTapX}
          y2={ipEdgeY}
          stroke={isPreview ? '#38bdf8' : '#3b82f6'}
          strokeWidth="2.2"
          strokeDasharray={isPreview ? '4 3' : undefined}
        />
        <circle cx={tlTapX} cy={tlBusY} r="3.6" fill="#60a5fa" />
        <circle cx={tlTapX} cy={ipEdgeY} r="3.2" fill="#60a5fa" />

        {/* AutoLink tap */}
        {hasAutoLink ? (
          <>
            <line
              x1={alTapX}
              y1={alBusY}
              x2={alTapX}
              y2={ipEdgeY}
              stroke={
                isPreview
                  ? '#34d399'
                  : execMode === 'Manual'
                    ? '#475569'
                    : '#10b981'
              }
              strokeWidth="1.8"
              strokeDasharray={isPreview || execMode === 'Manual' ? '4 3' : undefined}
            />
            <circle
              cx={alTapX}
              cy={alBusY}
              r="3.2"
              fill={execMode === 'Manual' ? '#64748b' : '#34d399'}
            />
            <circle
              cx={alTapX}
              cy={ipEdgeY}
              r="3"
              fill={execMode === 'Manual' ? '#64748b' : '#34d399'}
            />
          </>
        ) : null}
      </g>
    );
  };

  return (
    <div className="tab-main">
      <div className="pane-header">
        <div className="pane-title">
          <Layers size={15} color="#60a5fa" />
          <span>SoC Interconnect &amp; Accelerator Schematic</span>
          <span className="pane-subtitle">
            Drag IPs anywhere on canvas · Drag placed IPs to rearrange · Click IP to design microarch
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
          <span className="ip-palette-label">IP Library (drag anywhere onto canvas):</span>
          {Object.values(IP_CATALOG).map((item) => (
            <div
              key={item.type}
              draggable
              onDragStart={(e) => handlePaletteDragStart(e, item.type)}
              onDragEnd={() => {
                setDraggingPaletteType(null);
                setDropPreview(null);
              }}
              className="ip-palette-chip"
              style={{
                borderColor: item.border,
                background: item.bg,
              }}
              title={`Drag ${item.label} and drop anywhere on the SoC canvas`}
            >
              <GripVertical size={13} color={item.color} />
              <span style={{ color: '#f8fafc', fontWeight: 600 }}>{item.label}</span>
              <span style={{ color: 'var(--text-secondary)', fontSize: 10.5 }}>{item.role}</span>
            </div>
          ))}
        </div>

        {/* Free-Form 2D SoC Schematic SVG */}
        <div
          className={`schematic-wrap ${dropPreview ? 'drop-active' : ''}`}
          onDragOver={handleCanvasDragOver}
          onDragLeave={handleCanvasDragLeave}
          onDrop={handleCanvasDrop}
        >
          <svg
            ref={svgRef}
            width={svgW}
            height={svgH}
            viewBox={`0 0 ${svgW} ${svgH}`}
            style={{ display: 'block', margin: '0 auto', userSelect: 'none' }}
            onPointerMove={handleSvgPointerMove}
            onPointerUp={handleSvgPointerUp}
            onPointerLeave={handleSvgPointerUp}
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

            {/* Rocket Core (Top Left) */}
            <g
              transform={`translate(${busLeft}, 24)`}
              style={{ cursor: 'pointer' }}
              onClick={() => onSelect({ kind: 'soc' })}
            >
              <rect
                width={245}
                height={66}
                rx={10}
                fill="#131d31"
                stroke="#60a5fa"
                strokeWidth="1.6"
              />
              <rect width={6} height={66} rx={3} fill="#3b82f6" />
              <text x={18} y={25} fill="#f8fafc" fontSize="13" fontWeight="700">
                Rocket RISC-V Host Core
              </text>
              <text
                x={18}
                y={43}
                fill="#93c5fd"
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {usesRoCCGroup ? 'RoCCGroup (custom0/funct127)' : 'Direct RoCC (custom0..3)'}
              </text>
              <text x={18} y={58} fill="#64748b" fontSize="10">
                MMIO, job setup &amp; input_ready
              </text>
            </g>

            {/* Rocket -> TileLink & AutoLink */}
            <line
              x1={busLeft + 76}
              y1={90}
              x2={busLeft + 76}
              y2={tileLinkY}
              stroke="#3b82f6"
              strokeWidth="2.4"
            />
            <circle cx={busLeft + 76} cy={tileLinkY} r="4" fill="#60a5fa" />
            <line
              x1={busLeft + 188}
              y1={90}
              x2={busLeft + 188}
              y2={autoLinkY}
              stroke={execMode === 'Manual' ? '#475569' : '#10b981'}
              strokeWidth="2"
              strokeDasharray={execMode === 'Manual' ? '4 4' : undefined}
            />
            <circle
              cx={busLeft + 188}
              cy={autoLinkY}
              r="3.8"
              fill={execMode === 'Manual' ? '#64748b' : '#34d399'}
            />

            {/* System DRAM (Top Right) */}
            <g
              transform={`translate(${busRight - 215}, 24)`}
              style={{ cursor: 'pointer' }}
              onClick={() => onSelect({ kind: 'soc' })}
            >
              <rect
                width={215}
                height={66}
                rx={10}
                fill="#131d31"
                stroke="#94a3b8"
                strokeWidth="1.4"
              />
              <text x={16} y={25} fill="#f8fafc" fontSize="13" fontWeight="700">
                System DRAM
              </text>
              <text
                x={16}
                y={43}
                fill="#cbd5e1"
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
              >
                TileLink Memory Port
              </text>
              <text x={16} y={58} fill="#64748b" fontSize="10">
                Weights · Inputs · Named Buffers
              </text>
            </g>
            <line
              x1={busRight - 108}
              y1={90}
              x2={busRight - 108}
              y2={tileLinkY}
              stroke="#3b82f6"
              strokeWidth="2.4"
            />
            <circle cx={busRight - 108} cy={tileLinkY} r="4" fill="#60a5fa" />

            {/* CENTRAL TILELINK SYSTEM BUS BAR */}
            <g transform={`translate(${busLeft}, ${tileLinkY})`}>
              <rect
                width={busW}
                height={32}
                rx={7}
                fill="url(#tilelink-grad)"
                stroke={dropPreview ? '#38bdf8' : '#3b82f6'}
                strokeWidth={dropPreview ? 2.2 : 1.6}
              />
              <text
                x={16}
                y={20}
                fill="#dbeafe"
                fontSize="11.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                TileLink System Bus / Crossbar
              </text>
              <text
                x={busW - 16}
                y={20}
                textAnchor="end"
                fill="#93c5fd"
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
              >
                Payload Data · Accelerator DMA · Shared SPM &amp; DRAM
              </text>
            </g>

            {/* CENTRAL AUTOLINK CONTROL FABRIC BAR */}
            <g transform={`translate(${busLeft}, ${autoLinkY})`}>
              <rect
                width={busW}
                height={28}
                rx={7}
                fill={execMode === 'Manual' ? 'rgba(30,41,59,0.5)' : 'url(#autolink-grad)'}
                stroke={execMode === 'Manual' ? '#475569' : '#10b981'}
                strokeWidth="1.4"
                strokeDasharray={execMode === 'Manual' ? '6 4' : undefined}
              />
              <text
                x={16}
                y={18}
                fill={execMode === 'Manual' ? '#94a3b8' : '#d1fae5'}
                fontSize="11"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {execMode === 'Manual'
                  ? 'AutoLink Control Fabric (Bypassed — CPU Manual Mode)'
                  : 'AutoLink Control Fabric (Ready/Valid Control Only)'}
              </text>
              <text
                x={busW - 16}
                y={18}
                textAnchor="end"
                fill={execMode === 'Manual' ? '#64748b' : '#6ee7b7'}
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                runs={runCap} · ctrl={ctrlBits}b{capacity.results ? ` · res=${capacity.results}` : ''}
              </text>
            </g>

            {/* ATTACHED IP NODES (Free-form 2D placement!) */}
            {instanceEntries.map(([name, inst], idx) => {
              const cat = IP_CATALOG[inst.type] || IP_CATALOG.cgra;
              const pos = getIpPos(name, inst, idx);
              const isSelected = selection?.kind === 'instance' && selection.id === name;
              const isBeingDragged = movingIp?.name === name && movingIp.moved;
              const mappedStages = stages.filter((s) => s.endpoint === name);
              const slots = bufferSlots[name];
              const hasAutoLink = inst.type !== 'openfpga';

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
                  {renderBusTaps(pos.x, pos.y, hasAutoLink, false)}

                  <g
                    transform={`translate(${pos.x}, ${pos.y})`}
                    style={{ cursor: isBeingDragged ? 'grabbing' : 'grab' }}
                    onPointerDown={(e) => handleIpPointerDown(e, name, pos)}
                  >
                    <title>Click to design {name} microarchitecture · Drag to move anywhere</title>
                    <rect
                      width={ipCardW}
                      height={ipCardH}
                      rx={10}
                      fill={isBeingDragged ? '#1b2842' : '#141d2e'}
                      stroke={isSelected || isBeingDragged ? '#38bdf8' : cat.color}
                      strokeWidth={isSelected || isBeingDragged ? 2.4 : 1.5}
                    />
                    <rect width={ipCardW} height={5} rx={2} fill={cat.color} />

                    {/* Remove × button */}
                    <g
                      transform={`translate(${ipCardW - 24}, 11)`}
                      style={{ cursor: 'pointer' }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveInstance(name);
                      }}
                    >
                      <title>Detach {name} from SoC</title>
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
                      y={27}
                      fill="#f8fafc"
                      fontSize="13"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                      style={{ pointerEvents: 'none' }}
                    >
                      {name}
                    </text>

                    <text
                      x={12}
                      y={44}
                      fill={cat.color}
                      fontSize="10.5"
                      fontWeight="600"
                      style={{ pointerEvents: 'none' }}
                    >
                      {cat.label}
                    </text>

                    <text
                      x={12}
                      y={63}
                      fill="#94a3b8"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                      style={{ pointerEvents: 'none' }}
                    >
                      {microLine}
                    </text>

                    <text
                      x={12}
                      y={80}
                      fill="#64748b"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                      style={{ pointerEvents: 'none' }}
                    >
                      {slots ? `slots:${slots} · ` : ''}
                      {mappedStages.length} task{mappedStages.length === 1 ? '' : 's'}
                    </text>

                    <text
                      x={12}
                      y={97}
                      fill={cat.color}
                      fontSize="9.5"
                      fontWeight="600"
                      style={{ pointerEvents: 'none' }}
                    >
                      Click to design · Drag to move
                    </text>
                  </g>
                </g>
              );
            })}

            {/* Live Free-Form Drop Preview at exact cursor position */}
            {dropPreview ? (
              (() => {
                const cat = IP_CATALOG[draggingPaletteType] || IP_CATALOG.cgra;
                return (
                  <g style={{ pointerEvents: 'none' }}>
                    {renderBusTaps(dropPreview.x, dropPreview.y, cat.type !== 'openfpga', true)}
                    <g transform={`translate(${dropPreview.x}, ${dropPreview.y})`}>
                      <rect
                        width={ipCardW}
                        height={ipCardH}
                        rx={10}
                        fill="rgba(56, 189, 248, 0.12)"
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
                        Drop Here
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
