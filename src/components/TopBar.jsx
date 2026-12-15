import React, { useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Upload,
  XCircle,
} from 'lucide-react';

export default function TopBar({
  presets,
  activePresetId,
  onSelectPreset,
  execMode,
  onChangeExecMode,
  validation,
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

        <div className={`status-pill ${statusClass}`}>
          {!validation.valid ? (
            <>
              <XCircle size={13} />
              <span>{validation.errorCount} Contract Error{validation.errorCount > 1 ? 's' : ''}</span>
            </>
          ) : validation.warningCount > 0 ? (
            <>
              <AlertTriangle size={13} />
              <span>Valid ({validation.warningCount} Warning{validation.warningCount > 1 ? 's' : ''})</span>
            </>
          ) : (
            <>
              <CheckCircle2 size={13} />
              <span>Contracts Valid</span>
            </>
          )}
        </div>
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
  );
}
