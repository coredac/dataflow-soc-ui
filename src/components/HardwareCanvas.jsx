import React from 'react';
import { Cpu, HardDrive, Layers, Plus, Server, Sliders } from 'lucide-react';
import { IP_CATALOG } from '../core/presets.js';
import { formatBytes, formatHex } from '../core/socModel.js';

export default function HardwareCanvas({
  spec,
  execMode,
  memoryRegions,
  selection,
  highlightedEndpoint,
  onSelect,
  onAddInstance,
}) {
  const instances = spec.communication?.instances || {};
  const stages = spec.communication?.stages || [];
  const bufferSlots = spec.communication?.buffer_slots || {};
  const capacity = spec.communication?.capacity || {};
  const ctrlBits = spec.execution?.ctrl_count_bits ?? 11;
  const runCap = spec.communication?.run_capacity ?? 1;

  const instanceEntries = Object.entries(instances);
  const usesRoCCGroup = instanceEntries.length > 3;

  return (
    <section className="pane">
      <div className="pane-header">
        <div className="pane-title">
          <Layers size={15} color="#60a5fa" />
          <span>SoC Hardware Architecture</span>
          <span className="pane-subtitle">
            {instanceEntries.length} IPs · {usesRoCCGroup ? 'RoCCGroup' : 'Direct RoCC'}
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
        {/* Host + Interconnect Tier */}
        <div className="host-tier">
          <div className="host-row">
            <div className="host-chip">
              <Cpu size={16} color="#93c5fd" />
              <div>
                <strong>Rocket RISC-V Host</strong>
                <span>{usesRoCCGroup ? 'RoCCGroup (custom0/funct127)' : 'Direct RoCC opcodes'}</span>
              </div>
            </div>
            <div className="host-chip">
              <HardDrive size={16} color="#cbd5e1" />
              <div>
                <strong>System DRAM</strong>
                <span>Weights · Biases · Symbolic Buffers</span>
              </div>
            </div>
          </div>

          <div className="fabric-bars">
            <div className="fabric-bar tilelink">
              <span>TileLink System Bus (Payload)</span>
              <span>DMA / SPM / DRAM</span>
            </div>
            <div className={`fabric-bar ${execMode === 'Manual' ? 'manual' : 'autolink'}`}>
              <span>
                {execMode === 'Manual'
                  ? 'AutoLink Bypassed (CPU Manual)'
                  : 'AutoLink Control Fabric'}
              </span>
              <span>
                runs={runCap} · ctrl={ctrlBits}b
                {capacity.results ? ` · res=${capacity.results}` : ''}
              </span>
            </div>
          </div>
        </div>

        {/* Add Accelerator Toolbar */}
        <div className="add-ip-bar">
          <span style={{ fontSize: 11, color: 'var(--text-muted)', marginRight: 2 }}>
            Add IP:
          </span>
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
        </div>

        {/* Accelerator Instance Cards */}
        <div className="ip-grid">
          {instanceEntries.map(([name, inst]) => {
            const cat = IP_CATALOG[inst.type] || IP_CATALOG.cgra;
            const mappedStages = stages.filter((s) => s.endpoint === name);
            const slots = bufferSlots[name];
            const isSelected = selection?.kind === 'instance' && selection.id === name;
            const isHighlighted = highlightedEndpoint === name;

            return (
              <div
                key={name}
                className={`ip-card ${isSelected ? 'selected' : ''} ${
                  isHighlighted ? 'highlighted' : ''
                }`}
                style={{ borderTop: `3px solid ${cat.color}` }}
                onClick={() => onSelect({ kind: 'instance', id: name })}
              >
                <div className="ip-card-top">
                  <span className="ip-name">{name}</span>
                  <span
                    className="ip-type-badge"
                    style={{
                      background: cat.bg,
                      color: cat.color,
                      border: `1px solid ${cat.border}`,
                    }}
                  >
                    {cat.label}
                  </span>
                </div>

                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{cat.role}</div>

                <div className="ip-meta">
                  {slots ? <span className="ip-meta-chip">slots: {slots}</span> : null}
                  {inst.packed_words ? (
                    <span className="ip-meta-chip">packed: {inst.packed_words}w</span>
                  ) : null}
                  {inst.output_format ? (
                    <span className="ip-meta-chip">out: {inst.output_format}</span>
                  ) : null}
                  {inst.command_capacity ? (
                    <span className="ip-meta-chip">cmds: {inst.command_capacity}</span>
                  ) : null}
                  {inst.packet_capacity ? (
                    <span className="ip-meta-chip">pkts: {inst.packet_capacity}</span>
                  ) : null}
                  {inst.element_bits ? (
                    <span className="ip-meta-chip">{inst.element_bits}-bit</span>
                  ) : null}
                  {capacity.jobs?.[name] ? (
                    <span className="ip-meta-chip">jobCap: {capacity.jobs[name]}</span>
                  ) : null}
                </div>

                <div className="ip-stages">
                  {mappedStages.length === 0 ? (
                    <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                      Idle (available to runtime graphs)
                    </span>
                  ) : (
                    mappedStages.map((st) => (
                      <span
                        key={st.name}
                        className="stage-tag"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelect({ kind: 'stage', id: st.name });
                        }}
                      >
                        {st.name}
                        {st.jobs && st.jobs > 1 ? ` ×${st.jobs}` : ''}
                      </span>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Memory Map */}
        <div className="mem-map-box">
          <div className="mem-map-header">
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Server size={13} color="#94a3b8" />
              Physical SPM Address Map (TileLink)
            </span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>
              CGRA Local: {spec.memory?.data_mem_size_global ?? 128}w (
              {spec.memory?.num_banks_per_cgra ?? 8} banks)
            </span>
          </div>

          <div className="mem-region-list">
            {memoryRegions.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                No SPM-backed instances declared.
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
                      {reg.slots ? ` (${reg.slots} slots)` : ''}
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
    </section>
  );
}
