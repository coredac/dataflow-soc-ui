import React, { useState } from 'react';
import {
  BarChart3,
  Container,
  Cpu,
  Play,
  RefreshCw,
  Sparkles,
  Terminal,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { toSocYaml } from '../core/socModel.js';

export default function RunBenchmarksTab({ spec, preset, execMode, validation }) {
  const [runnerUrl, setRunnerUrl] = useState('http://127.0.0.1:8090');
  const [runnerStatus, setRunnerStatus] = useState('offline'); // 'offline' | 'checking' | 'connected'
  const [rebuildRtl, setRebuildRtl] = useState(false);
  const [runningJob, setRunningJob] = useState(null);
  const [logs, setLogs] = useState([
    '[runner] Ready. Connect a local CGRA-SoC Docker runner or click any action to preview execution.',
  ]);

  const appendLog = (line) => {
    setLogs((prev) => [...prev, line]);
  };

  const checkRunner = async () => {
    setRunnerStatus('checking');
    try {
      const res = await fetch(`${runnerUrl.replace(/\/$/, '')}/health`, {
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        setRunnerStatus('connected');
        appendLog(`[docker] Connected to CGRA-SoC Docker runner at ${runnerUrl}`);
        return;
      }
    } catch {
      // fall through to offline
    }
    setRunnerStatus('offline');
    appendLog(`[docker] No live runner detected at ${runnerUrl} (using local preview mode).`);
  };

  const runAction = async (actionKey, label) => {
    if (!validation.valid && actionKey !== 'amoeba') {
      appendLog(`[error] Blocked "${label}": fix ${validation.errorCount} contract error(s) first.`);
      return;
    }

    setRunningJob(actionKey);
    appendLog(`\n$ [docker-runner] Starting: ${label} (${preset?.name}, mode=${execMode})`);

    if (runnerStatus === 'connected') {
      try {
        const res = await fetch(`${runnerUrl.replace(/\/$/, '')}/api/run`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: actionKey,
            preset: preset?.id,
            execMode,
            rebuildRtl,
            socYaml: toSocYaml(spec),
          }),
        });
        const data = await res.json();
        appendLog(data.output || `[docker] Completed with status ${res.status}`);
      } catch (err) {
        appendLog(`[docker] Request failed: ${err.message}`);
      } finally {
        setRunningJob(null);
      }
      return;
    }

    // Preview / dry-run trace when Docker runner isn't started yet
    const stepsByAction = {
      amoeba: [
        '[amoeba] mlir-amoeba-opt --taskflow-to-soc --target-soc=soc.yaml',
        `[amoeba] Lowered ${(spec.communication?.stages || []).length} Taskflow tasks → Neura / Gemmini / Pool backends`,
        '[amoeba] Generated runtime graph descriptor & CGRA II schedules ✓',
      ],
      rtl: [
        '[chisel] scripts/generate_auto_links.py --soc-yaml soc.yaml → AutoLinkParams.scala',
        '[rtl]    scripts/generate_single_cgra.py → VectorCGRA SystemVerilog',
        `[chipyard] Elaborating ${preset?.chipyardConfig || 'MultiAccelRocketConfig'} (Chisel → Verilog) ✓`,
      ],
      sim: [
        rebuildRtl
          ? '[verilator] Rebuilding Chipyard Verilator binary (--rebuild)...'
          : '[verilator] Reusing cached Verilator simulator binary (fast path)',
        `[sim] Running ${preset?.testSrc || 'workload.c'} in ${execMode} mode...`,
        `[sim] PASS — verified output tensors, cycles=${(preset?.benchmarks?.[0]?.totalCycles || 168000).toLocaleString()} ✓`,
      ],
    };

    const lines = stepsByAction[actionKey] || [];
    for (const l of lines) {
      await new Promise((r) => setTimeout(r, 320));
      appendLog(l);
    }
    appendLog('[tip] Start the local CGRA-SoC Docker runner to execute on real Verilator / Chipyard hardware.');
    setRunningJob(null);
  };

  const benchmarks = preset?.benchmarks || [];
  const maxCycles = Math.max(1, ...benchmarks.map((b) => b.totalCycles));

  return (
    <div className="tab-main">
      <div className="pane-header">
        <div className="pane-title">
          <Container size={15} color="#34d399" />
          <span>Docker Runner &amp; Benchmarks</span>
          <span className="pane-subtitle">
            One-click Amoeba · Chisel/Verilog · Verilator execution
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            className={`status-pill ${runnerStatus === 'connected' ? 'valid' : 'warn'}`}
            style={{ cursor: 'default' }}
          >
            {runnerStatus === 'connected' ? <Wifi size={12} /> : <WifiOff size={12} />}
            {runnerStatus === 'connected'
              ? 'Docker Connected'
              : runnerStatus === 'checking'
                ? 'Checking…'
                : 'Docker Offline (Preview Mode)'}
          </span>
          <input
            type="text"
            className="field-input"
            style={{ width: 195 }}
            value={runnerUrl}
            onChange={(e) => setRunnerUrl(e.target.value)}
            aria-label="Docker Runner Endpoint"
          />
          <button type="button" className="btn btn-sm" onClick={checkRunner}>
            <RefreshCw size={12} />
            Connect
          </button>
        </div>
      </div>

      <div className="pane-body">
        {/* One-Click Docker Action Controls */}
        <div className="field-group">
          <div className="field-group-title">
            <span>One-Click Pipeline Execution (via Docker Runner)</span>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 11.5,
                textTransform: 'none',
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={rebuildRtl}
                onChange={(e) => setRebuildRtl(e.target.checked)}
              />
              Rebuild Verilator RTL (--rebuild)
            </label>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-emerald"
              disabled={Boolean(runningJob)}
              onClick={() => runAction('amoeba', 'Amoeba Taskflow Mapping')}
            >
              <Sparkles size={13} />
              {runningJob === 'amoeba' ? 'Mapping…' : 'Run Amoeba Mapping'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={Boolean(runningJob)}
              onClick={() => runAction('rtl', 'Generate Chisel / Verilog RTL')}
            >
              <Cpu size={13} />
              {runningJob === 'rtl' ? 'Generating RTL…' : 'Generate Chisel / Verilog'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={Boolean(runningJob)}
              onClick={() => runAction('sim', 'Chipyard Verilator Simulation')}
            >
              <Play size={13} />
              {runningJob === 'sim' ? 'Simulating…' : 'Run Verilator Simulation'}
            </button>
          </div>

          <div
            style={{
              background: '#060911',
              border: '1px solid var(--border-subtle)',
              borderRadius: 8,
              padding: '10px 12px',
              fontFamily: 'var(--font-mono)',
              fontSize: 11.5,
              lineHeight: 1.55,
              color: '#cbd5e1',
              minHeight: 140,
              maxHeight: 220,
              overflow: 'auto',
              whiteSpace: 'pre-wrap',
            }}
          >
            {logs.join('\n')}
          </div>

          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Terminal size={12} />
            Local container launch: <code>docker run --rm -p 127.0.0.1:8090:8090 ghcr.io/coredac/cgra-soc:runner</code>
          </div>
        </div>

        {/* Reference Benchmarks */}
        <div className="field-group">
          <div className="field-group-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <BarChart3 size={14} color="#60a5fa" />
              Verified Cycle Benchmarks — {preset?.name}
            </span>
            <span>Manual vs Hybrid vs Automatic</span>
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
