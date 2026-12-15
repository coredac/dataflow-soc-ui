import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { toGraphYaml, toSocYaml } from '../core/socModel.js';

export default function ContractsYamlTab({ spec, preset, validation, onApplyYaml }) {
  const [yamlMode, setYamlMode] = useState('soc');
  const [draft, setDraft] = useState('');
  const [yamlError, setYamlError] = useState('');
  const [copied, setCopied] = useState(false);

  const generatedYaml =
    yamlMode === 'soc' ? toSocYaml(spec) : toGraphYaml(spec, preset?.id || 'custom');

  useEffect(() => {
    setDraft(generatedYaml);
    setYamlError('');
  }, [generatedYaml]);

  const handleApply = () => {
    try {
      onApplyYaml(draft);
      setYamlError('');
    } catch (err) {
      setYamlError(err.message || String(err));
    }
  };

  const handleCopy = () => {
    navigator.clipboard?.writeText(draft);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="tab-main">
      <div className="pane-header">
        <div className="pane-title">
          <Code2 size={15} color="#60a5fa" />
          <span>RTL Generation Config (Chisel / Verilog Input)</span>
          <span className="pane-subtitle">
            Feeds generate_auto_links.py &amp; Chipyard Chisel elaboration · validated before build
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="segmented">
            <button
              type="button"
              className={yamlMode === 'soc' ? 'active' : ''}
              onClick={() => setYamlMode('soc')}
            >
              soc.yaml
            </button>
            <button
              type="button"
              className={yamlMode === 'graph' ? 'active' : ''}
              onClick={() => setYamlMode('graph')}
            >
              graph.yaml
            </button>
          </div>
          {yamlMode === 'soc' ? (
            <button type="button" className="btn btn-sm btn-primary" onClick={handleApply}>
              Apply YAML Changes
            </button>
          ) : null}
          <button type="button" className="btn btn-sm" onClick={handleCopy}>
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? 'Copied' : 'Copy YAML'}
          </button>
        </div>
      </div>

      <div className="pane-body">
        <div className="split-2col">
          {/* Left: Full-height YAML Editor */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minHeight: 0 }}>
            {yamlError ? (
              <div className="diag-item error">
                <XCircle size={15} style={{ flexShrink: 0 }} />
                <span>YAML Parse Error: {yamlError}</span>
              </div>
            ) : null}
            <textarea
              className="yaml-editor"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              readOnly={yamlMode === 'graph'}
              spellCheck={false}
            />
          </div>

          {/* Right: Contract Diagnostics Dashboard */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="field-group">
              <div className="field-group-title">
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ShieldCheck size={14} color="#34d399" />
                  Static Hardware Contract Diagnostics
                </span>
                <span>docs/contracts.md</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {validation.diagnostics.map((d, i) => (
                  <div key={`${d.code}-${i}`} className={`diag-item ${d.level}`}>
                    {d.level === 'error' ? (
                      <XCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                    ) : d.level === 'warning' ? (
                      <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                    ) : (
                      <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                    )}
                    <div>
                      <span className="diag-code">{d.code}</span>
                      <span>{d.message}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
