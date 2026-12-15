import React, { useMemo, useState } from 'react';
import TopBar from './components/TopBar.jsx';
import HardwareCanvas from './components/HardwareCanvas.jsx';
import IpDetailDesigner from './components/IpDetailDesigner.jsx';
import DataflowGraph from './components/DataflowGraph.jsx';
import ContractsYamlTab from './components/ContractsYamlTab.jsx';
import RunBenchmarksTab from './components/RunBenchmarksTab.jsx';
import InspectorPanel from './components/InspectorPanel.jsx';
import { SOC_PRESETS } from './core/presets.js';
import {
  deepClone,
  fromSocYaml,
  normalizeSocSpec,
  socActions,
  toSocYaml,
} from './core/socModel.js';
import { validateSocSpec } from './core/validator.js';

export default function App() {
  const [activePresetId, setActivePresetId] = useState(SOC_PRESETS[0].id);
  const [spec, setSpec] = useState(() => normalizeSocSpec(deepClone(SOC_PRESETS[0].spec)));
  const [activeTab, setActiveTab] = useState('arch'); // 'arch' | 'dataflow' | 'yaml' | 'run'
  const [drillDownIp, setDrillDownIp] = useState(null); // instance name when inside IP designer
  const [execMode, setExecMode] = useState('Automatic');
  const [selection, setSelection] = useState({ kind: 'soc' });

  const activePreset = useMemo(
    () => SOC_PRESETS.find((p) => p.id === activePresetId) || SOC_PRESETS[0],
    [activePresetId],
  );

  const validation = useMemo(() => validateSocSpec(spec), [spec]);

  const instanceCount = Object.keys(spec.communication?.instances || {}).length;
  const stageCount = (spec.communication?.stages || []).length;

  const handleSelectPreset = (presetId) => {
    const found = SOC_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setActivePresetId(found.id);
    setSpec(normalizeSocSpec(deepClone(found.spec)));
    setDrillDownIp(null);
    setSelection({ kind: 'soc' });
  };

  const handleExportYaml = () => {
    const yamlText = toSocYaml(spec);
    const blob = new Blob([yamlText], { type: 'text/yaml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activePresetId}_soc.yaml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportYaml = (yamlText) => {
    try {
      const parsed = fromSocYaml(yamlText);
      setSpec(parsed);
      setDrillDownIp(null);
      setSelection({ kind: 'soc' });
    } catch (err) {
      alert(`Failed to import YAML: ${err.message}`);
    }
  };

  const handleApplyYaml = (yamlText) => {
    const parsed = fromSocYaml(yamlText);
    setSpec(parsed);
  };

  const showInspector = activeTab === 'arch' || activeTab === 'dataflow';

  return (
    <div className="app-shell">
      <TopBar
        presets={SOC_PRESETS}
        activePresetId={activePresetId}
        onSelectPreset={handleSelectPreset}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== 'arch') setDrillDownIp(null);
        }}
        execMode={execMode}
        onChangeExecMode={setExecMode}
        validation={validation}
        instanceCount={instanceCount}
        stageCount={stageCount}
        onExportYaml={handleExportYaml}
        onImportYaml={handleImportYaml}
      />

      <div className="workspace">
        {activeTab === 'arch' ? (
          drillDownIp ? (
            <IpDetailDesigner
              instanceName={drillDownIp}
              spec={spec}
              onBack={() => setDrillDownIp(null)}
              onUpdateInstance={(name, patch) =>
                setSpec(socActions.updateInstance(spec, name, patch))
              }
            />
          ) : (
            <HardwareCanvas
              spec={spec}
              execMode={execMode}
              memoryRegions={validation.memoryRegions}
              selection={selection}
              onSelect={setSelection}
              onAddInstance={(type) => {
                const { spec: next, createdId } = socActions.addInstance(spec, type);
                setSpec(next);
                setSelection({ kind: 'instance', id: createdId });
              }}
              onRemoveInstance={(name) => {
                setSpec(socActions.removeInstance(spec, name));
                if (selection?.kind === 'instance' && selection.id === name) {
                  setSelection({ kind: 'soc' });
                }
              }}
              onDrillDownIp={(name) => {
                setSelection({ kind: 'instance', id: name });
                setDrillDownIp(name);
              }}
            />
          )
        ) : null}

        {activeTab === 'dataflow' ? (
          <DataflowGraph
            spec={spec}
            selection={selection}
            onSelect={setSelection}
            onAddStage={() => {
              const { spec: next, createdName } = socActions.addStage(spec);
              setSpec(next);
              setSelection({ kind: 'stage', id: createdName });
            }}
            onAddDependency={(dep) => {
              const next = socActions.addDependency(spec, dep);
              setSpec(next);
              setSelection({
                kind: 'dependency',
                id: next.communication.dependencies.length - 1,
              });
            }}
            onLoadRuntimeGraph={(graphObj) => {
              setSpec(socActions.loadRuntimeGraph(spec, graphObj));
              setSelection({ kind: 'soc' });
            }}
          />
        ) : null}

        {activeTab === 'yaml' ? (
          <ContractsYamlTab
            spec={spec}
            preset={activePreset}
            validation={validation}
            onApplyYaml={handleApplyYaml}
          />
        ) : null}

        {activeTab === 'run' ? (
          <RunBenchmarksTab spec={spec} preset={activePreset} execMode={execMode} />
        ) : null}

        {showInspector ? (
          <InspectorPanel
            spec={spec}
            selection={selection}
            validation={validation}
            onUpdateInstance={(name, patch) => setSpec(socActions.updateInstance(spec, name, patch))}
            onRemoveInstance={(name) => {
              setSpec(socActions.removeInstance(spec, name));
              if (drillDownIp === name) setDrillDownIp(null);
              setSelection({ kind: 'soc' });
            }}
            onSetBufferSlots={(name, slots) => setSpec(socActions.setBufferSlots(spec, name, slots))}
            onUpdateStage={(oldName, patch) => {
              setSpec(socActions.updateStage(spec, oldName, patch));
              if (patch.name && patch.name !== oldName) {
                setSelection({ kind: 'stage', id: patch.name });
              }
            }}
            onRemoveStage={(name) => {
              setSpec(socActions.removeStage(spec, name));
              setSelection({ kind: 'soc' });
            }}
            onUpdateDependency={(idx, patch) =>
              setSpec(socActions.updateDependency(spec, idx, patch))
            }
            onRemoveDependency={(idx) => {
              setSpec(socActions.removeDependency(spec, idx));
              setSelection({ kind: 'soc' });
            }}
            onUpdateMemory={(section, patch) =>
              setSpec(socActions.updateMemory(spec, section, patch))
            }
            onUpdateExecution={(patch) => setSpec(socActions.updateExecution(spec, patch))}
            onUpdateCommMeta={(patch) => setSpec(socActions.updateCommunicationMeta(spec, patch))}
          />
        ) : null}
      </div>
    </div>
  );
}
