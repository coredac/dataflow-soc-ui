import React, { useState } from 'react';
import { BarChart3, Check, Copy, Terminal } from 'lucide-react';
import { generateCliCommands } from '../core/socModel.js';

export default function RunBenchmarksTab({ spec, preset, execMode }) {
  const [copiedKey, setCopiedKey] = useState('');
  const cli = generateCliCommands(spec, preset);

  const handleCopy = (key, text) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1400);
  };

  const benchmarks = preset?.benchmarks || [];
  const maxCycles = Math.max(1, ...benchmarks.map((b) => b.totalCycles));

  return (
    <div className="tab-main">
      <div className="pane-header">
        <div className="pane-title">
          <Terminal size={15} color="#34d399" />
          <span>Run Commands &amp; Reference Benchmarks</span>
          <span className="pane-subtitle">
            Active Mode: {execMode} · Target: {preset?.chipyardConfig || 'MultiAccelRocketConfig'}
          </span>
        </div>
      </div>

      <div className="pane-body">
        <div className="field-group">
          <div className="field-group-title">
            <span>CGRA-SoC Build &amp; Simulation Commands</span>
            <span>Copy into coredac/CGRA-SoC</span>
          </div>
          <div className="cli-grid">
            {[
              { key: 'gen', title: '1. Generate AutoLink Scala & Headers', cmd: cli.genAutoLink },
              { key: 'sim', title: '2. Build & Run Chipyard Verilator Sim (--rebuild)', cmd: cli.runSim },
              { key: 'fast', title: '3. Fast Iteration (Reuse Compiled Simulator)', cmd: cli.runNoRebuild },
              { key: 'graph', title: '4. Emit Runtime Graph Header (No RTL Rebuild)', cmd: cli.genRuntimeGraph },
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
        </div>

        <div className="field-group">
          <div className="field-group-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <BarChart3 size={14} color="#60a5fa" />
              Reference Benchmarks — {preset?.name}
            </span>
            <span>CGRA-SoC Verified Measurements</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            {preset?.summary}
          </div>
          <div className="bench-list">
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
                      fontSize: 12,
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
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{b.note}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
