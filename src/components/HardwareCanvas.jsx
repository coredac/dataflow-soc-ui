import React from 'react';
import { Layers, Plus, Server, Sliders } from 'lucide-react';
import { IP_CATALOG } from '../core/presets.js';
import {
  formatBytes,
  formatHex,
  getCgraArch,
  getGemminiArch,
} from '../core/socModel.js';

/**
 * Interactive SoC Architecture Schematic:
 * - Rocket RISC-V Host (RoCC / RoCCGroup) + System DRAM
 * - TileLink System Bus / Crossbar (Payload DMA / MMIO / SPM)
 * - AutoLink Control Fabric (Dependencies / Slots / Job Launch)
 * - Attached Accelerator IP blocks with live bus taps, × remove, and "Design IP →" drill-down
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
  const instances = spec.communication?.instances || {};
  const stages = spec.communication?.stages || [];
  const bufferSlots = spec.communication?.buffer_slots || {};
  const capacity = spec.communication?.capacity || {};
  const ctrlBits = spec.execution?.ctrl_count_bits ?? 11;
  const runCap = spec.communication?.run_capacity ?? 1;

  const instanceEntries = Object.entries(instances);
  const usesRoCCGroup = instanceEntries.length > 3;

  // Schematic geometry
  const ipCardW = 178;
  const ipCardH = 128;
  const ipGap = 24;
  const padX = 36;
  const count = Math.max(1, instanceEntries.length);
  const svgW = Math.max(880, padX * 2 + count * ipCardW + (count - 1) * ipGap);
  const svgH = 420;

  const tileLinkY = 132;
  const autoLinkY = 192;
  const ipRowY = 256;

  const busLeft = padX;
  const busRight = svgW - padX;
  const busW = busRight - busLeft;

  // Center the IP row across the bus
  const totalIpW = instanceEntries.length * ipCardW + Math.max(0, instanceEntries.length - 1) * ipGap;
  const ipStartX = Math.max(padX, (svgW - totalIpW) / 2);

  return (
    <div className="tab-main">
      <div className="pane-header">
        <div className="pane-title">
          <Layers size={15} color="#60a5fa" />
          <span>SoC Interconnect &amp; Accelerator Schematic</span>
          <span className="pane-subtitle">
            {instanceEntries.length} IPs on TileLink · {usesRoCCGroup ? 'RoCCGroup' : 'Direct RoCC'}
          </span>
        </div>

        <div className="add-ip-bar">
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Attach IP to Bus:</span>
          {Object.values(IP_CATALOG).map((item) => (
            <button
              key={item.type}
              type="button"
              className="btn btn-sm"
              style={{ borderColor: item.border }}
              onClick={() => onAddInstance(item.type)}
            >
              <Plus size={11} color={item.color} />
              {item.label}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onSelect({ kind: 'soc' })}
          >
            <Sliders size={12} />
            SoC Globals
          </button>
        </div>
      </div>

      <div className="pane-body">
        {/* Interactive Bus / NoC Schematic SVG */}
        <div className="schematic-wrap">
          <svg
            width={svgW}
            height={svgH}
            viewBox={`0 0 ${svgW} ${svgH}`}
            style={{ display: 'block', margin: '0 auto' }}
          >
            <defs>
              <linearGradient id="tilelink-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.35" />
                <stop offset="50%" stopColor="#2563eb" stopOpacity="0.48" />
                <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.35" />
              </linearGradient>
              <linearGradient id="autolink-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#059669" stopOpacity="0.28" />
                <stop offset="50%" stopColor="#10b981" stopOpacity="0.42" />
                <stop offset="100%" stopColor="#059669" stopOpacity="0.28" />
              </linearGradient>
            </defs>

            {/* TOP ROW: Rocket Core (left), RoCC / MMIO Controller (center), System DRAM (right) */}
            {/* Rocket Core */}
            <g
              transform={`translate(${busLeft}, 22)`}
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
              y1={90}
              x2={busLeft + 90}
              y2={tileLinkY}
              stroke="#3b82f6"
              strokeWidth="2.5"
            />
            <circle cx={busLeft + 90} cy={tileLinkY} r="4" fill="#60a5fa" />
            <text
              x={busLeft + 98}
              y={114}
              fill="#93c5fd"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              MMIO / DMA
            </text>

            {/* Rocket -> AutoLink Root tap */}
            <line
              x1={busLeft + 210}
              y1={90}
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
              y={114}
              fill={execMode === 'Manual' ? '#64748b' : '#6ee7b7'}
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              AutoLinkRoot
            </text>

            {/* System DRAM (top right) */}
            <g
              transform={`translate(${busRight - 220}, 22)`}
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
              y1={90}
              x2={busRight - 110}
              y2={tileLinkY}
              stroke="#3b82f6"
              strokeWidth="2.5"
            />
            <circle cx={busRight - 110} cy={tileLinkY} r="4" fill="#60a5fa" />
            <text
              x={busRight - 102}
              y={114}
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
                stroke="#3b82f6"
                strokeWidth="1.6"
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

            {/* ATTACHED IP NODES + BUS TAPS */}
            {instanceEntries.length === 0 ? (
              <g transform={`translate(${svgW / 2 - 170}, ${ipRowY + 20})`}>
                <rect
                  width={340}
                  height={72}
                  rx={10}
                  fill="rgba(15, 23, 42, 0.7)"
                  stroke="#475569"
                  strokeDasharray="6 4"
                />
                <text
                  x={170}
                  y={32}
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="12.5"
                  fontWeight="600"
                >
                  No Accelerators Attached to TileLink
                </text>
                <text x={170} y={52} textAnchor="middle" fill="#64748b" fontSize="11">
                  Click &quot;+ Gemmini / VectorCGRA / Pool / AES&quot; above to attach an IP
                </text>
              </g>
            ) : (
              instanceEntries.map(([name, inst], idx) => {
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
                    {/* TileLink vertical tap (payload) */}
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

                    {/* AutoLink vertical tap (control) */}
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

                    {/* IP Hardware Block */}
                    <g
                      transform={`translate(${x}, ${y})`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => onSelect({ kind: 'instance', id: name })}
                      onDoubleClick={() => onDrillDownIp(name)}
                    >
                      <rect
                        width={ipCardW}
                        height={ipCardH}
                        rx={10}
                        fill="#141d2e"
                        stroke={isSelected ? '#38bdf8' : cat.color}
                        strokeWidth={isSelected ? 2.5 : 1.5}
                      />
                      {/* Top accent bar */}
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
                        >
                          ×
                        </text>
                      </g>

                      {/* Instance Name */}
                      <text
                        x={12}
                        y={27}
                        fill="#f8fafc"
                        fontSize="13.5"
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {name}
                      </text>

                      {/* IP Type Label */}
                      <text
                        x={12}
                        y={44}
                        fill={cat.color}
                        fontSize="10.5"
                        fontWeight="600"
                      >
                        {cat.label}
                      </text>

                      {/* Microarchitecture summary */}
                      <text
                        x={12}
                        y={62}
                        fill="#94a3b8"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {microLine}
                      </text>

                      {/* Slots / Stages info */}
                      <text
                        x={12}
                        y={79}
                        fill="#64748b"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {slots ? `slots:${slots} · ` : ''}
                        {mappedStages.length} stage{mappedStages.length === 1 ? '' : 's'}
                      </text>

                      {/* Design IP Drill-Down Button */}
                      <g
                        transform={`translate(12, ${ipCardH - 34})`}
                        style={{ cursor: 'pointer' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDrillDownIp(name);
                        }}
                      >
                        <rect
                          width={ipCardW - 24}
                          height={24}
                          rx={6}
                          fill={cat.bg}
                          stroke={cat.color}
                          strokeWidth="1.2"
                        />
                        <text
                          x={(ipCardW - 24) / 2}
                          y={15.5}
                          textAnchor="middle"
                          fill="#f8fafc"
                          fontSize="10.5"
                          fontWeight="600"
                          style={{ pointerEvents: 'none' }}
                        >
                          Design {cat.label} →
                        </text>
                      </g>
                    </g>
                  </g>
                );
              })
            )}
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
