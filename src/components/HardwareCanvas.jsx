import React, { useState } from 'react';
import { GripVertical, Layers, Server, Sliders, ZoomIn, ZoomOut } from 'lucide-react';
import { IP_CATALOG } from '../core/presets.js';
import { formatBytes, formatHex } from '../core/socModel.js';
import SocSchematicSvg from './SocSchematicSvg.jsx';

export default function HardwareCanvas({
  spec,
  execMode,
  memoryRegions,
  selection,
  onSelect,
  onAddInstance,
  onMoveInstance,
  onRemoveInstance,
  onDrillDownIp,
}) {
  const [draggingPaletteType, setDraggingPaletteType] = useState(null);
  const [zoom, setZoom] = useState(1);

  const clampZoom = (z) => Math.max(0.5, Math.min(1.8, Math.round(z * 10) / 10));

  const handlePaletteDragStart = (e, type) => {
    setDraggingPaletteType(type);
    e.dataTransfer.setData('text/plain', type);
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <div className="tab-main">
      <div className="pane-header">
        <div className="pane-title">
          <Layers size={15} color="#60a5fa" />
          <span>SoC Interconnect &amp; Accelerator Schematic</span>
          <span className="pane-subtitle">
            Drag IPs anywhere · Drag placed IPs to rearrange · Click IP to design microarch
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="segmented" role="group" aria-label="Zoom Controls">
            <button
              type="button"
              onClick={() => setZoom((z) => clampZoom(z - 0.1))}
              title="Zoom Out"
            >
              <ZoomOut size={13} />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              title="Reset Zoom to 100%"
              style={{ fontFamily: 'var(--font-mono)', minWidth: 46 }}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => clampZoom(z + 0.1))}
              title="Zoom In"
            >
              <ZoomIn size={13} />
            </button>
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
      </div>

      <div className="pane-body">
        {/* Draggable IP Palette */}
        <div className="ip-palette">
          <span className="ip-palette-label">IP Library (drag anywhere onto canvas):</span>
          {Object.values(IP_CATALOG).map((item) => (
            <div
              key={item.type}
              draggable
              onDragStart={(e) => handlePaletteDragStart(e, item.type)}
              onDragEnd={() => setDraggingPaletteType(null)}
              className="ip-palette-chip"
              style={{
                borderColor: item.border,
                background: item.bg,
              }}
              title={`Drag ${item.label} and drop anywhere on the SoC canvas`}
            >
              <GripVertical size={13} color={item.color} />
              <span style={{ color: '#f8fafc', fontWeight: 600 }}>{item.label}</span>
              <span style={{ color: 'var(--text-secondary)', fontSize: 10.5 }}>{item.role}</span>
            </div>
          ))}
        </div>

        {/* Shared Interactive SoC Schematic */}
        <SocSchematicSvg
          spec={spec}
          execMode={execMode}
          mode="design"
          zoom={zoom}
          selection={selection}
          draggingPaletteType={draggingPaletteType}
          onSelectSoc={() => onSelect({ kind: 'soc' })}
          onAddInstance={(type, pos) => {
            setDraggingPaletteType(null);
            onAddInstance(type, pos);
          }}
          onMoveInstance={onMoveInstance}
          onRemoveInstance={onRemoveInstance}
          onDrillDownIp={onDrillDownIp}
        />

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
