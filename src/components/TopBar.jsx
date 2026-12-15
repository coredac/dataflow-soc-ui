import React, { useRef } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Cpu,
  Download,
  FileCode2,
  GitBranch,
  Layers,
  Upload,
  XCircle,
} from 'lucide-react';

export default function TopBar({
  presets,
  activePresetId,
  onSelectPreset,
  activeTab,
  onSelectTab,
  execMode,
  onChangeExecMode,
  validation,
  instanceCount,
  stageCount,
  onExportYaml,
  onImportYaml,
}) {
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      onImportYaml(String(ev.target?.result || ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const statusClass = !validation.valid
    ? 'error'
    : validation.warningCount > 0
      ? 'warn'
      : 'valid';

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <div className="brand-icon">
              <Cpu size={17} />
            </div>
            <div>
              <div className="brand-title">Dataflow SoC UI</div>
              <div className="brand-sub">coredac/CGRA-SoC</div>
            </div>
          </div>

          <select
            className="preset-select"
            value={activePresetId}
            onChange={(e) => onSelectPreset(e.target.value)}
            aria-label="Select SoC Preset"
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.tag})
              </option>
            ))}
          </select>
        </div>

        <div className="topbar-center">
          <div className="segmented" role="group" aria-label="Execution Mode">
            {['Manual', 'Hybrid', 'Automatic'].map((mode) => (
              <button
                key={mode}
                type="button"
                className={execMode === mode ? 'active' : ''}
                onClick={() => onChangeExecMode(mode)}
              >
                {mode}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`status-pill ${statusClass}`}
            onClick={() => onSelectTab('yaml')}
            title="View Hardware Contract Diagnostics"
          >
            {!validation.valid ? (
              <>
                <XCircle size={13} />
                <span>
                  {validation.errorCount} Contract Error{validation.errorCount > 1 ? 's' : ''}
                </span>
              </>
            ) : validation.warningCount > 0 ? (
              <>
                <AlertTriangle size={13} />
                <span>
                  Valid ({validation.warningCount} Warn{validation.warningCount > 1 ? 's' : ''})
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 size={13} />
                <span>Contracts Valid</span>
              </>
            )}
          </button>
        </div>

        <div className="topbar-right">
          <input
            ref={fileInputRef}
            type="file"
            accept=".yaml,.yml"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
          <button
            type="button"
            className="btn"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={13} />
            Import YAML
          </button>
          <button type="button" className="btn btn-primary" onClick={onExportYaml}>
            <Download size={13} />
            Export soc.yaml
          </button>
        </div>
      </header>

      <nav className="nav-tabs-bar" aria-label="Workspace Sections">
        <div className="nav-tabs">
          <button
            type="button"
            className={`nav-tab ${activeTab === 'arch' ? 'active' : ''}`}
            onClick={() => onSelectTab('arch')}
          >
            <Layers size={14} />
            <span>SoC Architecture</span>
            <span className="nav-badge">{instanceCount} IPs</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'dataflow' ? 'active' : ''}`}
            onClick={() => onSelectTab('dataflow')}
          >
            <GitBranch size={14} />
            <span>Dataflow &amp; Workload</span>
            <span className="nav-badge">{stageCount} stages</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'yaml' ? 'active' : ''}`}
            onClick={() => onSelectTab('yaml')}
          >
            <FileCode2 size={14} />
            <span>RTL Gen &amp; Config</span>
            <span className={`nav-badge ${validation.errorCount > 0 ? 'error' : ''}`}>
              {validation.errorCount > 0 ? `${validation.errorCount} err` : 'OK'}
            </span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'run' ? 'active' : ''}`}
            onClick={() => onSelectTab('run')}
          >
            <BarChart3 size={14} />
            <span>Run &amp; Benchmarks</span>
          </button>
        </div>

        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
          {activeTab === 'arch'
            ? 'Click an IP to inspect · Click "Design <IP> →" or double-click to edit microarchitecture'
            : activeTab === 'dataflow'
              ? 'Use Amoeba to map Taskflow tasks to SoC IPs · Click "Inspect Mapping →" for II-cycle / systolic detail'
              : activeTab === 'yaml'
                ? 'YAML configs that drive Chisel/Verilog generation in CGRA-SoC + pre-elaboration contract checks'
                : 'Connect to local CGRA-SoC Docker runner for one-click RTL gen & Verilator simulation'}
        </div>
      </nav>
    </>
  );
}
