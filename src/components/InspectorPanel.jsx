import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Sliders,
  Trash2,
  XCircle,
} from 'lucide-react';
import { IP_CATALOG } from '../core/presets.js';

export default function InspectorPanel({
  spec,
  selection,
  validation,
  onDrillDownIp,
  onInspectTaskMapping,
  onUpdateInstance,
  onRemoveInstance,
  onSetBufferSlots,
  onUpdateStage,
  onRemoveStage,
  onUpdateDependency,
  onRemoveDependency,
  onUpdateMemory,
  onUpdateExecution,
  onUpdateCommMeta,
}) {
  const instances = spec.communication?.instances || {};
  const stages = spec.communication?.stages || [];
  const dependencies = spec.communication?.dependencies || [];
  const bufferSlots = spec.communication?.buffer_slots || {};
  const buffers = spec.communication?.buffers || {};

  const renderEditor = () => {
    if (selection?.kind === 'instance' && instances[selection.id]) {
      const name = selection.id;
      const inst = instances[name];
      const cat = IP_CATALOG[inst.type] || IP_CATALOG.cgra;

      return (
        <div className="field-group">
          <div className="field-group-title">
            <span>Instance: {name}</span>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => onRemoveInstance(name)}
            >
              <Trash2 size={11} />
              Delete
            </button>
          </div>

          {onDrillDownIp ? (
            <button
              type="button"
              className="btn btn-emerald"
              style={{ justifyContent: 'center' }}
              onClick={() => onDrillDownIp(name)}
            >
              Open {cat.label} Microarchitecture Designer →
            </button>
          ) : null}

          <div className="field-row">
            <label className="field-label">IP Type</label>
            <select
              className="field-select"
              value={inst.type}
              onChange={(e) => onUpdateInstance(name, { type: e.target.value })}
            >
              {Object.values(IP_CATALOG).map((c) => (
                <option key={c.type} value={c.type}>
                  {c.label} ({c.type})
                </option>
              ))}
            </select>
          </div>

          {cat.supportsBufferSlots ? (
            <div className="field-row">
              <label className="field-label">AutoLink Buffer Slots (SPM double/multi-buffering)</label>
              <input
                type="number"
                min={0}
                max={16}
                className="field-input"
                value={bufferSlots[name] ?? 0}
                onChange={(e) => onSetBufferSlots(name, Number(e.target.value))}
              />
            </div>
          ) : null}

          {inst.type === 'cgra' ? (
            <>
              <div className="field-row-2">
                <div className="field-row">
                  <label className="field-label">Packed Words</label>
                  <input
                    type="number"
                    className="field-input"
                    value={inst.packed_words ?? ''}
                    placeholder="e.g. 128"
                    onChange={(e) =>
                      onUpdateInstance(name, {
                        packed_words: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                  />
                </div>
                <div className="field-row">
                  <label className="field-label">Output Format</label>
                  <select
                    className="field-select"
                    value={inst.output_format || ''}
                    onChange={(e) =>
                      onUpdateInstance(name, {
                        output_format: e.target.value || undefined,
                      })
                    }
                  >
                    <option value="">int32 (default)</option>
                    <option value="int8">int8 (packed)</option>
                  </select>
                </div>
              </div>
              <div className="field-row">
                <label className="field-label">Packet Capacity</label>
                <input
                  type="number"
                  className="field-input"
                  value={inst.packet_capacity ?? ''}
                  placeholder="e.g. 192"
                  onChange={(e) =>
                    onUpdateInstance(name, {
                      packet_capacity: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                />
              </div>
            </>
          ) : null}

          {inst.type === 'gemmini' ? (
            <div className="field-row-2">
              <div className="field-row">
                <label className="field-label">Command Capacity</label>
                <input
                  type="number"
                  className="field-input"
                  value={inst.command_capacity ?? ''}
                  placeholder="e.g. 64"
                  onChange={(e) =>
                    onUpdateInstance(name, {
                      command_capacity: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                />
              </div>
              <div className="field-row">
                <label className="field-label">Patch Capacity</label>
                <input
                  type="number"
                  className="field-input"
                  value={inst.patch_capacity ?? ''}
                  placeholder="e.g. 64"
                  onChange={(e) =>
                    onUpdateInstance(name, {
                      patch_capacity: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                />
              </div>
            </div>
          ) : null}

          {inst.type === 'pool' ? (
            <div className="field-row-2">
              <div className="field-row">
                <label className="field-label">Element Bits</label>
                <select
                  className="field-select"
                  value={inst.element_bits ?? 8}
                  onChange={(e) =>
                    onUpdateInstance(name, { element_bits: Number(e.target.value) })
                  }
                >
                  <option value={8}>8-bit</option>
                  <option value={16}>16-bit</option>
                  <option value={32}>32-bit</option>
                </select>
              </div>
              <div className="field-row">
                <label className="field-label">Line Buffer Entries</label>
                <input
                  type="number"
                  className="field-input"
                  value={inst.line_buffer_entries ?? ''}
                  placeholder="e.g. 128"
                  onChange={(e) =>
                    onUpdateInstance(name, {
                      line_buffer_entries: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                />
              </div>
            </div>
          ) : null}
        </div>
      );
    }

    if (selection?.kind === 'stage') {
      const stage = stages.find((s) => s.name === selection.id);
      if (stage) {
        return (
          <div className="field-group">
            <div className="field-group-title">
              <span>Stage: {stage.name}</span>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => onRemoveStage(stage.name)}
              >
                <Trash2 size={11} />
                Delete
              </button>
            </div>

            <div className="field-row">
              <label className="field-label">Stage Name</label>
              <input
                type="text"
                className="field-input"
                value={stage.name}
                onChange={(e) => onUpdateStage(stage.name, { name: e.target.value })}
              />
            </div>

            <div className="field-row">
              <label className="field-label">Physical Endpoint (IP Assignment)</label>
              <select
                className="field-select"
                value={stage.endpoint || ''}
                onChange={(e) =>
                  onUpdateStage(stage.name, {
                    endpoint: e.target.value,
                    mappedBy: e.target.value ? 'manual' : null,
                  })
                }
              >
                <option value="">— Unassigned (Run Amoeba or pick IP) —</option>
                {Object.keys(instances).map((ep) => (
                  <option key={ep} value={ep}>
                    {ep} ({instances[ep].type})
                  </option>
                ))}
              </select>
            </div>

            {stage.endpoint && instances[stage.endpoint] && onInspectTaskMapping ? (
              <button
                type="button"
                className="btn btn-primary"
                style={{ justifyContent: 'center' }}
                onClick={() => onInspectTaskMapping(stage.name)}
              >
                Inspect Fine-Grained Mapping on {stage.endpoint} →
              </button>
            ) : null}

            <div className="field-row">
              <label className="field-label">Jobs Reserved for Stage</label>
              <input
                type="number"
                min={1}
                max={32}
                className="field-input"
                value={stage.jobs ?? 1}
                onChange={(e) => onUpdateStage(stage.name, { jobs: Number(e.target.value) })}
              />
            </div>
          </div>
        );
      }
    }

    if (selection?.kind === 'dependency') {
      const dep = dependencies[selection.id];
      if (dep) {
        return (
          <div className="field-group">
            <div className="field-group-title">
              <span>AutoLink Edge #{selection.id + 1}</span>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => onRemoveDependency(selection.id)}
              >
                <Trash2 size={11} />
                Delete
              </button>
            </div>

            <div className="field-row-2">
              <div className="field-row">
                <label className="field-label">Source</label>
                <select
                  className="field-select"
                  value={dep.source}
                  onChange={(e) => onUpdateDependency(selection.id, { source: e.target.value })}
                >
                  <option value="input_ready">input_ready</option>
                  {stages.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-row">
                <label className="field-label">Destination</label>
                <select
                  className="field-select"
                  value={dep.destination}
                  onChange={(e) =>
                    onUpdateDependency(selection.id, { destination: e.target.value })
                  }
                >
                  {stages.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field-row-2">
              <div className="field-row">
                <label className="field-label">Payload Size (bytes)</label>
                <input
                  type="number"
                  min={0}
                  className="field-input"
                  value={dep.size_bytes ?? ''}
                  placeholder="control-only"
                  onChange={(e) =>
                    onUpdateDependency(selection.id, { size_bytes: e.target.value })
                  }
                />
              </div>
              <div className="field-row">
                <label className="field-label">Dest Offset (bytes)</label>
                <input
                  type="number"
                  min={0}
                  className="field-input"
                  value={dep.destination_offset ?? ''}
                  placeholder="0"
                  onChange={(e) =>
                    onUpdateDependency(selection.id, { destination_offset: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="field-row-2">
              <div className="field-row">
                <label className="field-label">Format</label>
                <select
                  className="field-select"
                  value={dep.format || ''}
                  onChange={(e) => onUpdateDependency(selection.id, { format: e.target.value })}
                >
                  <option value="">raw / default</option>
                  <option value="int8">int8</option>
                  <option value="int32">int32</option>
                </select>
              </div>
              <div className="field-row">
                <label className="field-label">Source Format</label>
                <select
                  className="field-select"
                  value={dep.source_format || ''}
                  onChange={(e) =>
                    onUpdateDependency(selection.id, { source_format: e.target.value })
                  }
                >
                  <option value="">default</option>
                  <option value="int8">int8</option>
                  <option value="int32">int32</option>
                </select>
              </div>
            </div>

            {Object.keys(buffers).length > 0 ? (
              <div className="field-row">
                <label className="field-label">Named Buffer</label>
                <select
                  className="field-select"
                  value={dep.buffer || ''}
                  onChange={(e) => onUpdateDependency(selection.id, { buffer: e.target.value })}
                >
                  <option value="">(direct SPM transfer)</option>
                  {Object.keys(buffers).map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
        );
      }
    }

    // Default: SoC Global Memory & Fabric settings
    return (
      <>
        <div className="field-group">
          <div className="field-group-title">
            <span>SPM Address Windows</span>
          </div>
          <div className="field-row-2">
            <div className="field-row">
              <label className="field-label">Gemmini Ext SPM Base</label>
              <input
                type="text"
                className="field-input"
                value={spec.memory?.gemmini_external_spm?.base_address ?? '0x60000000'}
                onChange={(e) =>
                  onUpdateMemory('gemmini_external_spm', { base_address: e.target.value })
                }
              />
            </div>
            <div className="field-row">
              <label className="field-label">Size (bytes)</label>
              <input
                type="number"
                className="field-input"
                value={spec.memory?.gemmini_external_spm?.size_bytes ?? 65536}
                onChange={(e) =>
                  onUpdateMemory('gemmini_external_spm', { size_bytes: Number(e.target.value) })
                }
              />
            </div>
          </div>

          <div className="field-row-2">
            <div className="field-row">
              <label className="field-label">CGRA SPM Window Base</label>
              <input
                type="text"
                className="field-input"
                value={spec.memory?.cgra_spm_window?.base_address ?? '0x60040000'}
                onChange={(e) =>
                  onUpdateMemory('cgra_spm_window', { base_address: e.target.value })
                }
              />
            </div>
            <div className="field-row">
              <label className="field-label">Size (bytes)</label>
              <input
                type="number"
                className="field-input"
                value={spec.memory?.cgra_spm_window?.size_bytes ?? 512}
                onChange={(e) =>
                  onUpdateMemory('cgra_spm_window', { size_bytes: Number(e.target.value) })
                }
              />
            </div>
          </div>
        </div>

        <div className="field-group">
          <div className="field-group-title">
            <span>CGRA Memory &amp; Fabric</span>
          </div>
          <div className="field-row-2">
            <div className="field-row">
              <label className="field-label">Global Mem (words)</label>
              <input
                type="number"
                className="field-input"
                value={spec.memory?.data_mem_size_global ?? 128}
                onChange={(e) =>
                  onUpdateMemory('root', { data_mem_size_global: Number(e.target.value) })
                }
              />
            </div>
            <div className="field-row">
              <label className="field-label">Per Bank (words)</label>
              <input
                type="number"
                className="field-input"
                value={spec.memory?.data_mem_size_per_bank ?? 16}
                onChange={(e) =>
                  onUpdateMemory('root', { data_mem_size_per_bank: Number(e.target.value) })
                }
              />
            </div>
          </div>

          <div className="field-row-2">
            <div className="field-row">
              <label className="field-label">ctrl_count_bits</label>
              <input
                type="number"
                min={8}
                max={24}
                className="field-input"
                value={spec.execution?.ctrl_count_bits ?? 11}
                onChange={(e) =>
                  onUpdateExecution({ ctrl_count_bits: Number(e.target.value) })
                }
              />
            </div>
            <div className="field-row">
              <label className="field-label">run_capacity</label>
              <input
                type="number"
                min={1}
                max={64}
                className="field-input"
                value={spec.communication?.run_capacity ?? 1}
                onChange={(e) =>
                  onUpdateCommMeta({ run_capacity: Number(e.target.value) })
                }
              />
            </div>
          </div>
        </div>
      </>
    );
  };

  return (
    <aside className="inspector">
      <div className="pane-header">
        <div className="pane-title">
          <Sliders size={14} color="#94a3b8" />
          <span>Inspector &amp; Contracts</span>
        </div>
      </div>

      <div className="inspector-body">{renderEditor()}</div>

      <div className="diag-panel">
        <div className="field-group-title" style={{ marginBottom: 4 }}>
          <span>Hardware Contract Validator</span>
          <span>docs/contracts.md</span>
        </div>
        {validation.diagnostics.map((d, i) => (
          <div key={`${d.code}-${i}`} className={`diag-item ${d.level}`}>
            {d.level === 'error' ? (
              <XCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
            ) : d.level === 'warning' ? (
              <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
            ) : (
              <CheckCircle2 size={14} style={{ flexShrink: 0, marginTop: 1 }} />
            )}
            <div>
              <span className="diag-code">{d.code}</span>
              <span>{d.message}</span>
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}
