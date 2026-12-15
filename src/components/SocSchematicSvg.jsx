import React, { useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { IP_CATALOG } from '../core/presets.js';
import { getCgraArch, getGemminiArch } from '../core/socModel.js';
import { usePanZoom } from '../core/usePanZoom.js';

/**
 * Shared SoC Architecture Schematic SVG with smooth Figma-style Pan & Zoom:
 *  - Wheel zooms smoothly toward cursor
 *  - Click & drag empty background pans freely in 2D
 *  - mode="design"  (SoC Architecture tab): free-form 2D drag-drop from IP Library,
 *                    drag placed IPs anywhere, × to detach, click to open microarch designer.
 *  - mode="mapping" (Dataflow & Workload tab): carries over the exact SoC layout & 2D positions
 *                    you designed, tinting used IPs and dimming unused IPs with mapped task badges.
 */
export default function SocSchematicSvg({
  spec,
  execMode,
  mode = 'design',
  initialZoom = 1,
  selection,
  draggingPaletteType,
  tasksByEndpoint = {},
  fusionGroups = [],
  hoveredEndpoint,
  hoveredTaskEndpoint,
  onHoverEndpoint,
  onSelectSoc,
  onAddInstance,
  onMoveInstance,
  onRemoveInstance,
  onDrillDownIp,
}) {
  const {
    containerRef,
    view,
    isPanning,
    onBackgroundPointerDown,
    onBackgroundPointerMove,
    onBackgroundPointerUp,
    zoomBy,
    resetView,
    clientToWorld,
  } = usePanZoom({ initialZoom });

  const [dropPreview, setDropPreview] = useState(null);
  const [movingIp, setMovingIp] = useState(null);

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

  const defaultRowW =
    instanceEntries.length * ipCardW + Math.max(0, instanceEntries.length - 1) * ipGap;
  const worldW = Math.max(1020, defaultRowW + padX * 2);

  const tileLinkY = 196;
  const autoLinkY = 244;
  const busLeft = padX;
  const busRight = worldW - padX;
  const busW = busRight - busLeft;

  const defaultStartX = Math.max(padX, (worldW - defaultRowW) / 2);

  const getIpPos = (name, inst, idx) => {
    if (movingIp && movingIp.name === name) {
      return { x: movingIp.curX, y: movingIp.curY };
    }
    if (inst.pos && typeof inst.pos.x === 'number' && typeof inst.pos.y === 'number') {
      return inst.pos;
    }
    return {
      x: defaultStartX + idx * (ipCardW + ipGap),
      y: 326,
    };
  };

  // Design-mode drag-and-drop from IP Palette
  const handleDragOver = (e) => {
    if (mode !== 'design') return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const pt = clientToWorld(e.clientX, e.clientY);
    setDropPreview({ x: pt.x - ipCardW / 2, y: pt.y - ipCardH / 2 });
  };

  const handleDragLeave = (e) => {
    if (mode !== 'design') return;
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setDropPreview(null);
    }
  };

  const handleDrop = (e) => {
    if (mode !== 'design') return;
    e.preventDefault();
    const droppedType = e.dataTransfer.getData('text/plain') || draggingPaletteType;
    const pt = clientToWorld(e.clientX, e.clientY);
    const pos = { x: Math.round(pt.x - ipCardW / 2), y: Math.round(pt.y - ipCardH / 2) };
    setDropPreview(null);
    if (droppedType && IP_CATALOG[droppedType]) {
      onAddInstance?.(droppedType, pos);
    }
  };

  // Pointer drag for repositioning IPs in design mode
  const handleIpPointerDown = (e, name, pos) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (mode !== 'design') {
      onDrillDownIp?.(name);
      return;
    }
    const pt = clientToWorld(e.clientX, e.clientY);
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
    if (movingIp) {
      const pt = clientToWorld(e.clientX, e.clientY);
      const dx = pt.x - movingIp.startX;
      const dy = pt.y - movingIp.startY;
      const moved = movingIp.moved || Math.hypot(dx, dy) >= 6;
      setMovingIp((prev) =>
        prev ? { ...prev, curX: prev.origX + dx, curY: prev.origY + dy, moved } : null,
      );
      return;
    }
    onBackgroundPointerMove(e);
  };

  const handleSvgPointerUp = () => {
    if (movingIp) {
      const finished = movingIp;
      setMovingIp(null);
      if (finished.moved) {
        onMoveInstance?.(finished.name, { x: finished.curX, y: finished.curY });
      } else {
        onDrillDownIp?.(finished.name);
      }
      return;
    }
    onBackgroundPointerUp();
  };

  const renderBusTaps = (x, y, hasAutoLink, isPreview = false, dimmed = false) => {
    const isAboveBus = y + ipCardH / 2 < tileLinkY + 17;
    const tlTapX = Math.max(busLeft + 10, Math.min(busRight - 10, x + 44));
    const alTapX = Math.max(busLeft + 10, Math.min(busRight - 10, x + ipCardW - 44));
    const ipEdgeY = isAboveBus ? y + ipCardH : y;
    const tlBusY = isAboveBus ? tileLinkY : tileLinkY + 32;
    const alBusY = isAboveBus ? autoLinkY : autoLinkY + 28;
    const tapOpacity = dimmed ? 0.25 : 1;

    return (
      <g opacity={tapOpacity}>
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

        {hasAutoLink ? (
          <>
            <line
              x1={alTapX}
              y1={alBusY}
              x2={alTapX}
              y2={ipEdgeY}
              stroke={
                isPreview ? '#34d399' : execMode === 'Manual' ? '#475569' : '#10b981'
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
    <div
      ref={containerRef}
      className={`schematic-wrap panzoom-viewport ${dropPreview ? 'drop-active' : ''}`}
      style={{
        height: mode === 'mapping' ? 340 : undefined,
        minHeight: mode === 'mapping' ? 300 : 440,
        flex: mode === 'mapping' ? 'none' : 1,
        cursor: isPanning ? 'grabbing' : 'grab',
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onPointerDown={onBackgroundPointerDown}
      onPointerMove={handleSvgPointerMove}
      onPointerUp={handleSvgPointerUp}
      onPointerLeave={handleSvgPointerUp}
    >
      {/* Floating Zoom / Recenter HUD */}
      <div
        className="canvas-hud"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button type="button" onClick={() => zoomBy(-0.15)} title="Zoom Out">
          <ZoomOut size={12} />
        </button>
        <button
          type="button"
          onClick={resetView}
          title="Reset Pan & Zoom"
          style={{ fontFamily: 'var(--font-mono)', minWidth: 44 }}
        >
          {Math.round(view.zoom * 100)}%
        </button>
        <button type="button" onClick={() => zoomBy(0.15)} title="Zoom In">
          <ZoomIn size={12} />
        </button>
        <button type="button" onClick={resetView} title="Recenter View">
          <Maximize2 size={11} />
        </button>
      </div>

      <svg
        width="100%"
        height="100%"
        style={{ display: 'block', userSelect: 'none' }}
      >
        <defs>
          <linearGradient id={`tl-grad-${mode}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.35" />
            <stop offset="50%" stopColor="#2563eb" stopOpacity="0.52" />
            <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.35" />
          </linearGradient>
          <linearGradient id={`al-grad-${mode}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#059669" stopOpacity="0.28" />
            <stop offset="50%" stopColor="#10b981" stopOpacity="0.44" />
            <stop offset="100%" stopColor="#059669" stopOpacity="0.28" />
          </linearGradient>
        </defs>

        <g transform={`translate(${view.panX}, ${view.panY}) scale(${view.zoom})`}>
          {/* Rocket Core */}
          <g
            transform={`translate(${busLeft}, 24)`}
            style={{ cursor: onSelectSoc ? 'pointer' : 'default' }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onSelectSoc?.()}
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

          {/* System DRAM */}
          <g
            transform={`translate(${busRight - 215}, 24)`}
            style={{ cursor: onSelectSoc ? 'pointer' : 'default' }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onSelectSoc?.()}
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

          {/* TILELINK SYSTEM BUS */}
          <g transform={`translate(${busLeft}, ${tileLinkY})`}>
            <rect
              width={busW}
              height={32}
              rx={7}
              fill={`url(#tl-grad-${mode})`}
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

          {/* AUTOLINK CONTROL FABRIC */}
          <g transform={`translate(${busLeft}, ${autoLinkY})`}>
            <rect
              width={busW}
              height={28}
              rx={7}
              fill={execMode === 'Manual' ? 'rgba(30,41,59,0.5)' : `url(#al-grad-${mode})`}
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

          {/* ATTACHED IP BLOCKS */}
          {instanceEntries.map(([name, inst], idx) => {
            const cat = IP_CATALOG[inst.type] || IP_CATALOG.cgra;
            const pos = getIpPos(name, inst, idx);
            const isSelected = selection?.kind === 'instance' && selection.id === name;
            const isBeingDragged = movingIp?.name === name && movingIp.moved;
            const mappedStages =
              mode === 'mapping'
                ? tasksByEndpoint[name] || []
                : stages.filter((s) => s.endpoint === name);
            const slots = bufferSlots[name];
            const hasAutoLink = inst.type !== 'openfpga';

            const isMappingMode = mode === 'mapping';
            const isUsed = mappedStages.length > 0;
            const isDimmed = isMappingMode && !isUsed;
            const isHighlighted =
              isMappingMode && (hoveredEndpoint === name || hoveredTaskEndpoint === name);

            const fusedHere =
              isMappingMode &&
              fusionGroups.some(
                (g) =>
                  g.tasks.length > 1 &&
                  g.tasks.every((t) => mappedStages.some((m) => m.name === t)),
              );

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

            const fillCol = isMappingMode
              ? isUsed
                ? cat.bg
                : '#0d1320'
              : isBeingDragged
                ? '#1b2842'
                : '#141d2e';

            const strokeCol =
              isSelected || isBeingDragged || isHighlighted
                ? '#38bdf8'
                : isDimmed
                  ? '#334155'
                  : fusedHere
                    ? '#f59e0b'
                    : cat.color;

            return (
              <g key={name}>
                {renderBusTaps(pos.x, pos.y, hasAutoLink, false, isDimmed)}

                <g
                  transform={`translate(${pos.x}, ${pos.y})`}
                  opacity={isDimmed ? 0.36 : 1}
                  style={{
                    cursor:
                      mode === 'design' ? (isBeingDragged ? 'grabbing' : 'grab') : 'pointer',
                  }}
                  onMouseEnter={() => onHoverEndpoint?.(name)}
                  onMouseLeave={() => onHoverEndpoint?.(null)}
                  onPointerDown={(e) => handleIpPointerDown(e, name, pos)}
                >
                  <title>
                    {mode === 'design'
                      ? `Click to design ${name} microarchitecture · Drag to move anywhere`
                      : `Click to open ${name} (${cat.label}) microarchitecture designer`}
                  </title>
                  <rect
                    width={ipCardW}
                    height={ipCardH}
                    rx={10}
                    fill={fillCol}
                    stroke={strokeCol}
                    strokeWidth={isSelected || isBeingDragged || isHighlighted ? 2.5 : 1.6}
                  />
                  <rect
                    width={ipCardW}
                    height={5}
                    rx={2}
                    fill={isDimmed ? '#475569' : cat.color}
                  />

                  {mode === 'design' ? (
                    <g
                      transform={`translate(${ipCardW - 24}, 11)`}
                      style={{ cursor: 'pointer' }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveInstance?.(name);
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
                  ) : null}

                  <text
                    x={12}
                    y={27}
                    fill={isDimmed ? '#64748b' : '#f8fafc'}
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
                    fill={isDimmed ? '#475569' : cat.color}
                    fontSize="10.5"
                    fontWeight="600"
                    style={{ pointerEvents: 'none' }}
                  >
                    {cat.label}
                  </text>

                  {isMappingMode ? (
                    <>
                      <text
                        x={12}
                        y={65}
                        fill={isUsed ? '#f8fafc' : '#64748b'}
                        fontSize="10"
                        fontWeight={isUsed ? '600' : '400'}
                        fontFamily="JetBrains Mono, monospace"
                        style={{ pointerEvents: 'none' }}
                      >
                        {isUsed
                          ? mappedStages
                              .map((s) => s.name)
                              .join(' + ')
                              .slice(0, 22)
                          : 'Unused'}
                      </text>
                      <text
                        x={12}
                        y={83}
                        fill={
                          !isUsed
                            ? '#475569'
                            : fusedHere
                              ? '#fde68a'
                              : mappedStages.length > 1
                                ? '#93c5fd'
                                : '#a7f3d0'
                        }
                        fontSize="9.5"
                        fontFamily="JetBrains Mono, monospace"
                        style={{ pointerEvents: 'none' }}
                      >
                        {!isUsed
                          ? 'idle'
                          : fusedHere
                            ? `Fused (${mappedStages.length} tasks)`
                            : mappedStages.length > 1
                              ? `Shared · time-mux (${mappedStages.length})`
                              : 'Active · 1 task'}
                      </text>
                      <text
                        x={12}
                        y={99}
                        fill="#94a3b8"
                        fontSize="9"
                        style={{ pointerEvents: 'none' }}
                      >
                        Click to design IP →
                      </text>
                    </>
                  ) : (
                    <>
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
                    </>
                  )}
                </g>
              </g>
            );
          })}

          {/* Drop Preview */}
          {dropPreview && mode === 'design' ? (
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
        </g>
      </svg>
    </div>
  );
}
