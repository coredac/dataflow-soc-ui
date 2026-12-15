import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Terminal,
} from 'lucide-react';
import { generateCliCommands, toGraphYaml, toSocYaml } from '../core/socModel.js';

export default function BottomDrawer({
  spec,
  preset,
  execMode,
  onApplyYaml,
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [tab, setTab] = useState('yaml');
  const [yamlMode, setYamlMode] = useState('soc');
  const [draft, setDraft] = useState('');
  const [yamlError, setYamlError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  const generatedYaml = yamlMode === 'soc' ? toSocYaml(spec) : toGraphYaml(spec, preset?.id || 'custom');

  useEffect(() => {
    setDraft(generatedYaml);
    setYamlError('');
  }, [generatedYaml]);

  const cli = generateCliCommands(spec, preset);

  const handleCopy = (key, text) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1400);
  };

  const handleApply = () => {
    try {
      onApplyYaml(draft);
      setYamlError('');
    } catch (err) {
      setYamlError(err.message || String(err));
    }
  };

  const benchmarks = preset?.benchmarks || [];
  const maxCycles = Math.max(1, ...benchmarks.map((b) => b.totalCycles));

  return (
    <section className={`bottom-drawer ${collapsed ? 'collapsed' : ''}`}>
      <div className="drawer-tabs">
        <div className="drawer-tab-list">
          <button
            type="button"
            className={`drawer-tab ${tab === 'yaml' ? 'active' : ''}`}
            onClick={() => {
              setTab('yaml');
              setCollapsed(false);
            }}
          >
            <Code2 size={13} />
            Live YAML ({yamlMode === 'soc' ? 'soc.yaml' : 'graph.yaml'})
          </button>
          <button
            type="button"
            className={`drawer-tab ${tab === 'cli' ? 'active' : ''}`}
            onClick={() => {
              setTab('cli');
              setCollapsed(false);
            }}
          >
            <Terminal size={13} />
            CGRA-SoC Commands
          </button>
          <button
            type="button"
            className={`drawer-tab ${tab === 'bench' ? 'active' : ''}`}
            onClick={() => {
              setTab('bench');
              setCollapsed(false);
            }}
          >
            <BarChart3 size={13} />
            Reference Benchmarks ({execMode})
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {tab === 'yaml' && !collapsed ? (
            <>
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
                  Apply YAML
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => handleCopy('yaml', draft)}
              >
                {copiedKey === 'yaml' ? <Check size={12} /> : <Copy size={12} />}
                {copiedKey === 'yaml' ? 'Copied' : 'Copy'}
              </button>
            </>
          ) : null}

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand drawer' : 'Collapse drawer'}
          >
            {collapsed ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>
      </div>

      {!collapsed ? (
        <div className="drawer-body">
          {tab === 'yaml' ? (
            <div style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {yamlError ? (
                <div className="diag-item error" style={{ padding: '4px 8px' }}>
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
          ) : null}

          {tab === 'cli' ? (
            <div className="cli-grid">
              {[
                { key: 'gen', title: '1. Generate AutoLink Scala / Headers', cmd: cli.genAutoLink },
                { key: 'sim', title: '2. Build & Run Chipyard Verilator Sim (--rebuild)', cmd: cli.runSim },
                { key: 'fast', title: '3. Fast Iteration (Reuse Compiled Simulator)', cmd: cli.runNoRebuild },
                { key: 'graph', title: '4. Emit Runtime Graph Descriptor (No RTL Rebuild)', cmd: cli.genRuntimeGraph },
              ].map((item) => (
                <div key={item.key} className="cli-card">
                  <div className="field-group-title">
                    <span>{item.title}</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleCopy(item.key, item.cmd)}
                    >
                      {copiedKey === item.key ? <Check size={11} /> : <Copy size={11} />}
                      {copiedKey === item.key ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <div className="cli-code">{item.cmd}</div>
                </div>
              ))}
            </div>
          ) : null}

          {tab === 'bench' ? (
            <div className="bench-list">
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                <strong>{preset?.name}:</strong> {preset?.summary}
              </div>
              {benchmarks.map((b) => {
                const totalPct = Math.max(8, Math.round((b.totalCycles / maxCycles) * 100));
                const overlapPct = Math.round((b.overlapCycles / b.totalCycles) * 100);
                return (
                  <div key={b.mode} className="bench-row">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontFamily: 'var(--font-mono)',
                        fontSize: 11.5,
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>{b.mode}</span>
                      <span>
                        {b.totalCycles.toLocaleString()} cycles
                        {b.overlapCycles > 0
                          ? ` · overlap ${b.overlapCycles.toLocaleString()} (${overlapPct}%)`
                          : ' · sequential'}
                      </span>
                    </div>
                    <div className="bench-bar-track">
                      <div
                        className="bench-bar-total"
                        style={{ width: `${Math.max(4, totalPct - overlapPct * 0.4)}%` }}
                      />
                      {b.overlapCycles > 0 ? (
                        <div
                          className="bench-bar-overlap"
                          style={{ width: `${Math.max(3, overlapPct * 0.4)}%` }}
                        />
                      ) : null}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{b.note}</div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
