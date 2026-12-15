import yaml from 'js-yaml';
import { IP_CATALOG } from './presets.js';

/**
 * Pure, serializable SoC state mutations & YAML serialization.
 * Designed so both the React UI and a future Runner / MCP Server
 * can invoke the exact same operations on the CGRA-SoC schema.
 */

export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function parseHexOrInt(val, fallback = 0) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^0x[0-9a-f]+$/i.test(trimmed)) return parseInt(trimmed, 16);
    const parsed = parseInt(trimmed, 10);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return fallback;
}

export function formatHex(num) {
  return '0x' + Math.max(0, Math.floor(num)).toString(16).toUpperCase().padStart(8, '0');
}

export function formatBytes(bytes) {
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(bytes % 1024 === 0 ? 0 : 1)} KiB`;
  return `${bytes} B`;
}

/**
 * Normalize an incoming CGRA-SoC YAML object into our canonical editor shape.
 */
export function normalizeSocSpec(raw) {
  const spec = deepClone(raw || {});
  spec.interface = {
    num_tile_inports: 4,
    num_tile_outports: 4,
    num_fu_inports: 4,
    num_fu_outports: 2,
    data_nbits: 32,
    predicate_nbits: 1,
    ...(spec.interface || {}),
  };
  spec.memory = {
    data_mem_size_global: 128,
    data_mem_size_per_bank: 16,
    num_banks_per_cgra: 8,
    num_registers_per_reg_bank: 8,
    mem_access_is_combinational: true,
    ...(spec.memory || {}),
  };
  if (spec.memory.gemmini_external_spm) {
    spec.memory.gemmini_external_spm.base_address =
      typeof spec.memory.gemmini_external_spm.base_address === 'number'
        ? formatHex(spec.memory.gemmini_external_spm.base_address)
        : spec.memory.gemmini_external_spm.base_address;
  }
  if (spec.memory.cgra_spm_window) {
    spec.memory.cgra_spm_window.base_address =
      typeof spec.memory.cgra_spm_window.base_address === 'number'
        ? formatHex(spec.memory.cgra_spm_window.base_address)
        : spec.memory.cgra_spm_window.base_address;
  }
  spec.execution = {
    ctrl_count_bits: 11,
    ...(spec.execution || {}),
  };
  spec.communication = {
    instances: {},
    buffer_slots: {},
    buffers: {},
    stages: [],
    dependencies: [],
    fusion_groups: [],
    ...(spec.communication || {}),
  };

  // If YAML omitted explicit instances (e.g. tiles.yaml / gca.yaml), infer them from stages
  if (Object.keys(spec.communication.instances).length === 0 && spec.communication.stages.length > 0) {
    for (const st of spec.communication.stages) {
      const ep = st.endpoint;
      if (ep && !spec.communication.instances[ep]) {
        const inferredType = ep.startsWith('gemmini')
          ? 'gemmini'
          : ep.startsWith('cgra')
            ? 'cgra'
            : ep.startsWith('pool')
              ? 'pool'
              : ep.startsWith('aes')
                ? 'aes'
                : 'cgra';
        spec.communication.instances[ep] = { type: inferredType };
      }
    }
  }
  return spec;
}

/**
 * Compute physical memory map regions matching MultiAccelRocketConfig rules in docs/contracts.md.
 */
export function computeMemoryMap(spec) {
  const regions = [];
  const instances = spec.communication?.instances || {};
  const gemSpm = spec.memory?.gemmini_external_spm;
  const cgraWin = spec.memory?.cgra_spm_window;

  let gemCursor = gemSpm ? parseHexOrInt(gemSpm.base_address, 0x60000000) : 0x60000000;
  const gemSize = gemSpm ? parseHexOrInt(gemSpm.size_bytes, 65536) : 65536;

  let cgraCursor = cgraWin ? parseHexOrInt(cgraWin.base_address, 0x60040000) : 0x60040000;
  const cgraSize = cgraWin ? parseHexOrInt(cgraWin.size_bytes, 512) : 512;

  for (const [name, inst] of Object.entries(instances)) {
    if (inst.type === 'gemmini') {
      const base = inst.base_address ? parseHexOrInt(inst.base_address, gemCursor) : gemCursor;
      const size = inst.size_bytes ? parseHexOrInt(inst.size_bytes, gemSize) : gemSize;
      regions.push({
        id: `${name}_spm`,
        instance: name,
        type: 'gemmini',
        label: `${name} Ext SPM`,
        base,
        size,
        end: base + size,
        slots: spec.communication?.buffer_slots?.[name] ?? 0,
      });
      gemCursor = Math.max(gemCursor, base + size);
    } else if (inst.type === 'cgra') {
      const base = inst.base_address ? parseHexOrInt(inst.base_address, cgraCursor) : cgraCursor;
      const size = inst.size_bytes ? parseHexOrInt(inst.size_bytes, cgraSize) : cgraSize;
      regions.push({
        id: `${name}_win`,
        instance: name,
        type: 'cgra',
        label: `${name} SPM Window`,
        base,
        size,
        end: base + size,
        slots: spec.communication?.buffer_slots?.[name] ?? 0,
      });
      cgraCursor = Math.max(cgraCursor, base + size);
    }
  }

  regions.sort((a, b) => a.base - b.base);

  // Detect overlaps
  for (let i = 0; i < regions.length; i++) {
    regions[i].overlap = false;
  }
  for (let i = 0; i < regions.length - 1; i++) {
    if (regions[i].end > regions[i + 1].base) {
      regions[i].overlap = true;
      regions[i + 1].overlap = true;
    }
  }
  return regions;
}

// --- Pure Action Dispatchers (Agent/MCP-friendly) ---

export const socActions = {
  addInstance(spec, type, pos = null) {
    const next = deepClone(spec);
    const catalog = IP_CATALOG[type] || IP_CATALOG.cgra;
    const instances = next.communication.instances;
    let idx = 0;
    while (instances[`${type}${idx}`]) idx++;
    const name = `${type}${idx}`;
    instances[name] = {
      ...deepClone(catalog.defaultParams),
      ...(pos ? { pos } : {}),
    };
    if (catalog.supportsBufferSlots && catalog.defaultBufferSlots > 0) {
      next.communication.buffer_slots = next.communication.buffer_slots || {};
      next.communication.buffer_slots[name] = catalog.defaultBufferSlots;
    }
    return { spec: next, createdId: name };
  },

  moveInstance(spec, instanceName, pos) {
    const next = deepClone(spec);
    if (!next.communication.instances[instanceName]) return next;
    next.communication.instances[instanceName].pos = {
      x: Math.round(pos.x),
      y: Math.round(pos.y),
    };
    return next;
  },

  removeInstance(spec, instanceName) {
    const next = deepClone(spec);
    delete next.communication.instances[instanceName];
    if (next.communication.buffer_slots) {
      delete next.communication.buffer_slots[instanceName];
    }
    if (next.communication.capacity?.jobs) {
      delete next.communication.capacity.jobs[instanceName];
    }
    return next;
  },

  updateInstance(spec, instanceName, patch) {
    const next = deepClone(spec);
    if (!next.communication.instances[instanceName]) return next;
    next.communication.instances[instanceName] = {
      ...next.communication.instances[instanceName],
      ...patch,
    };
    return next;
  },

  setBufferSlots(spec, instanceName, slots) {
    const next = deepClone(spec);
    next.communication.buffer_slots = next.communication.buffer_slots || {};
    if (slots <= 0) {
      delete next.communication.buffer_slots[instanceName];
    } else {
      next.communication.buffer_slots[instanceName] = Number(slots);
    }
    return next;
  },

  addStage(spec, { name, endpoint, jobs } = {}) {
    const next = deepClone(spec);
    const existingNames = new Set(next.communication.stages.map((s) => s.name));
    let stageName = name || 'stage';
    if (existingNames.has(stageName)) {
      let i = 1;
      while (existingNames.has(`${stageName}${i}`)) i++;
      stageName = `${stageName}${i}`;
    }
    const defaultEndpoint = endpoint || Object.keys(next.communication.instances)[0] || 'cgra0';
    const stageObj = { name: stageName, endpoint: defaultEndpoint };
    if (jobs && jobs > 1) stageObj.jobs = Number(jobs);
    next.communication.stages.push(stageObj);
    return { spec: next, createdName: stageName };
  },

  removeStage(spec, stageName) {
    const next = deepClone(spec);
    next.communication.stages = next.communication.stages.filter((s) => s.name !== stageName);
    next.communication.dependencies = next.communication.dependencies.filter(
      (d) => d.source !== stageName && d.destination !== stageName,
    );
    return next;
  },

  updateStage(spec, oldName, patch) {
    const next = deepClone(spec);
    const idx = next.communication.stages.findIndex((s) => s.name === oldName);
    if (idx === -1) return next;
    const updated = { ...next.communication.stages[idx], ...patch };
    if (updated.jobs !== undefined && (updated.jobs === '' || Number(updated.jobs) <= 1)) {
      delete updated.jobs;
    } else if (updated.jobs !== undefined) {
      updated.jobs = Number(updated.jobs);
    }
    next.communication.stages[idx] = updated;
    if (patch.name && patch.name !== oldName) {
      for (const dep of next.communication.dependencies) {
        if (dep.source === oldName) dep.source = patch.name;
        if (dep.destination === oldName) dep.destination = patch.name;
      }
    }
    return next;
  },

  addDependency(spec, dep) {
    const next = deepClone(spec);
    next.communication.dependencies.push({
      source: dep.source || 'input_ready',
      destination: dep.destination,
      ...(dep.size_bytes ? { size_bytes: Number(dep.size_bytes) } : {}),
      ...(dep.format ? { format: dep.format } : {}),
      ...(dep.source_format ? { source_format: dep.source_format } : {}),
      ...(dep.destination_offset ? { destination_offset: Number(dep.destination_offset) } : {}),
      ...(dep.buffer ? { buffer: dep.buffer } : {}),
    });
    return next;
  },

  removeDependency(spec, index) {
    const next = deepClone(spec);
    next.communication.dependencies.splice(index, 1);
    return next;
  },

  updateDependency(spec, index, patch) {
    const next = deepClone(spec);
    if (!next.communication.dependencies[index]) return next;
    const merged = { ...next.communication.dependencies[index], ...patch };
    for (const key of ['size_bytes', 'destination_offset']) {
      if (merged[key] === '' || merged[key] === undefined || merged[key] === null || Number(merged[key]) === 0) {
        delete merged[key];
      } else {
        merged[key] = Number(merged[key]);
      }
    }
    for (const key of ['format', 'source_format', 'buffer']) {
      if (!merged[key]) delete merged[key];
    }
    next.communication.dependencies[index] = merged;
    return next;
  },

  updateMemory(spec, section, patch) {
    const next = deepClone(spec);
    if (section === 'root') {
      next.memory = { ...next.memory, ...patch };
    } else {
      next.memory[section] = { ...(next.memory[section] || {}), ...patch };
    }
    return next;
  },

  updateExecution(spec, patch) {
    const next = deepClone(spec);
    next.execution = { ...(next.execution || {}), ...patch };
    return next;
  },

  updateCommunicationMeta(spec, patch) {
    const next = deepClone(spec);
    next.communication = { ...next.communication, ...patch };
    return next;
  },

  loadRuntimeGraph(spec, graphObj) {
    const next = deepClone(spec);
    next.communication.buffers = deepClone(graphObj.buffers || {});
    next.communication.stages = deepClone(graphObj.stages || []);
    next.communication.dependencies = deepClone(graphObj.dependencies || []);
    return next;
  },

  clearTaskAssignments(spec) {
    const next = deepClone(spec);
    next.communication.stages = (next.communication.stages || []).map((st) => ({
      ...st,
      endpoint: '',
      mappedBy: null,
    }));
    return next;
  },

  /**
   * Fuse two tasks (draggedTask dropped onto targetTask) into a single Amoeba Fusion Group.
   * All tasks in the group share the target task's IP endpoint (if assigned).
   */
  fuseTasks(spec, sourceTask, targetTask) {
    if (!sourceTask || !targetTask || sourceTask === targetTask) return spec;
    const next = deepClone(spec);
    const groups = next.communication.fusion_groups || [];

    const srcIdx = groups.findIndex((g) => g.tasks.includes(sourceTask));
    const dstIdx = groups.findIndex((g) => g.tasks.includes(targetTask));

    if (srcIdx !== -1 && srcIdx === dstIdx) return spec; // already fused together

    let mergedTasks = [];
    if (srcIdx !== -1 && dstIdx !== -1) {
      mergedTasks = Array.from(new Set([...groups[dstIdx].tasks, ...groups[srcIdx].tasks]));
      const keep = Math.min(srcIdx, dstIdx);
      const drop = Math.max(srcIdx, dstIdx);
      groups[keep] = {
        ...groups[keep],
        tasks: mergedTasks,
      };
      groups.splice(drop, 1);
    } else if (dstIdx !== -1) {
      mergedTasks = Array.from(new Set([...groups[dstIdx].tasks, sourceTask]));
      groups[dstIdx].tasks = mergedTasks;
    } else if (srcIdx !== -1) {
      mergedTasks = Array.from(new Set([...groups[srcIdx].tasks, targetTask]));
      groups[srcIdx].tasks = mergedTasks;
    } else {
      mergedTasks = [targetTask, sourceTask];
      groups.push({
        id: `fuse_${Date.now().toString(36)}`,
        name: `fused(${mergedTasks.join('+')})`,
        tasks: mergedTasks,
      });
    }

    // Align IP assignment across all tasks in the fused group
    const dstStage = next.communication.stages.find((s) => s.name === targetTask);
    const srcStage = next.communication.stages.find((s) => s.name === sourceTask);
    const sharedEndpoint = dstStage?.endpoint || srcStage?.endpoint || '';
    if (sharedEndpoint) {
      for (const st of next.communication.stages) {
        if (mergedTasks.includes(st.name)) {
          st.endpoint = sharedEndpoint;
        }
      }
    }

    next.communication.fusion_groups = groups;
    return next;
  },

  unfuseGroup(spec, groupId) {
    const next = deepClone(spec);
    next.communication.fusion_groups = (next.communication.fusion_groups || []).filter(
      (g) => g.id !== groupId,
    );
    return next;
  },

  /**
   * Amoeba Taskflow -> SoC IP mapper (respects existing Fusion Groups so fused tasks
   * land on the same physical IP, while separate tasks can still share an IP via time-multiplexing).
   */
  amoebaAutoMap(spec) {
    const next = deepClone(spec);
    const instances = next.communication.instances || {};
    const byType = { gemmini: [], cgra: [], pool: [], aes: [], openfpga: [] };
    for (const [name, inst] of Object.entries(instances)) {
      if (byType[inst.type]) byType[inst.type].push(name);
    }
    const cursors = { gemmini: 0, cgra: 0, pool: 0, aes: 0, openfpga: 0 };
    const pick = (type) => {
      const list = byType[type];
      if (!list || list.length === 0) return null;
      const chosen = list[cursors[type] % list.length];
      cursors[type]++;
      return chosen;
    };

    const allNames = Object.keys(instances);
    const inferEndpoint = (taskName) => {
      const n = (taskName || '').toLowerCase();
      if (/conv|gemm|matmul|proj|score|value|qk|fc|linear|mlp/.test(n)) {
        return pick('gemmini') || pick('cgra') || allNames[0] || '';
      }
      if (/pool/.test(n)) {
        return pick('pool') || pick('cgra') || allNames[0] || '';
      }
      if (/aes|decrypt|encrypt|cipher/.test(n)) {
        return pick('aes') || pick('cgra') || allNames[0] || '';
      }
      if (/lut|fpga|bcd|gcd|and|or/.test(n)) {
        return pick('openfpga') || pick('cgra') || allNames[0] || '';
      }
      return pick('cgra') || pick('gemmini') || allNames[0] || '';
    };

    // Map each fusion group as a single unit onto one IP
    const groups = next.communication.fusion_groups || [];
    const groupEndpoint = new Map();
    for (const g of groups) {
      const ep = inferEndpoint(g.tasks[0] || g.name);
      for (const t of g.tasks) {
        groupEndpoint.set(t, ep);
      }
    }

    next.communication.stages = (next.communication.stages || []).map((st) => {
      const target = groupEndpoint.has(st.name)
        ? groupEndpoint.get(st.name)
        : inferEndpoint(st.name);
      return {
        ...st,
        endpoint: target,
        mappedBy: 'amoeba',
      };
    });
    return next;
  },
};

export const DEFAULT_CGRA_ARCH = {
  rows: 4,
  cols: 4,
  ctrl_mem_items: 64,
  topology: 'mesh',
  fu_types: ['add', 'sub', 'mul', 'shft', 'logic', 'cmp', 'phi', 'sel', 'ld', 'st'],
  tile_overrides: {},
};

export const DEFAULT_GEMMINI_ARCH = {
  meshRows: 16,
  meshCols: 16,
  sp_capacity_kb: 128,
  acc_capacity_kb: 64,
  dataflow: 'WS',
  loop_conv: true,
};

export function getCgraArch(inst) {
  return {
    ...DEFAULT_CGRA_ARCH,
    ...(inst?.arch || {}),
    tile_overrides: { ...(inst?.arch?.tile_overrides || {}) },
  };
}

export function getGemminiArch(inst) {
  return {
    ...DEFAULT_GEMMINI_ARCH,
    ...(inst?.arch || {}),
  };
}

/**
 * Serialize a VectorCGRA instance's microarchitecture to CGRA-Flow compatible arch.yaml.
 */
export function toCgraArchYaml(instanceName, inst, spec) {
  const arch = getCgraArch(inst);
  const archObj = {
    architecture: {
      name: `${instanceName}_vectorcgra`,
      version: '1.0',
    },
    cgra_defaults: {
      rows: arch.rows,
      columns: arch.cols,
      ctrl_mem_items: arch.ctrl_mem_items,
      topology: arch.topology,
      data_nbits: spec.interface?.data_nbits ?? 32,
      data_mem_size_global: spec.memory?.data_mem_size_global ?? 128,
      num_banks_per_cgra: spec.memory?.num_banks_per_cgra ?? 8,
      functional_units: arch.fu_types,
    },
    ...(Object.keys(arch.tile_overrides).length > 0
      ? { tile_overrides: arch.tile_overrides }
      : {}),
  };
  return yaml.dump(archObj, { indent: 2, lineWidth: 100, noRefs: true });
}

/**
 * Serialize SoC spec into clean CGRA-SoC compatible YAML.
 */
export function toSocYaml(spec) {
  const out = deepClone(spec);
  if (out.communication) {
    if (out.communication.instances) {
      for (const inst of Object.values(out.communication.instances)) {
        // Keep UI-only microarchitecture detail & canvas coordinates out of soc.yaml
        delete inst.arch;
        delete inst.pos;
      }
    }
    delete out.communication.fusion_groups;
    if (out.communication.stages) {
      out.communication.stages = out.communication.stages.map((st) => {
        const clean = { ...st };
        delete clean.mappedBy;
        return clean;
      });
    }
    if (out.communication.buffers && Object.keys(out.communication.buffers).length === 0) {
      delete out.communication.buffers;
    }
    if (out.communication.buffer_slots && Object.keys(out.communication.buffer_slots).length === 0) {
      delete out.communication.buffer_slots;
    }
  }
  const dumped = yaml.dump(out, {
    indent: 2,
    lineWidth: 120,
    noRefs: true,
    quotingType: '"',
  });
  // Unquote hex addresses like "0x60000000" -> 0x60000000 to match CGRA-SoC style
  return dumped.replace(/base_address:\s*["'](0x[0-9a-fA-F]+)["']/g, 'base_address: $1');
}

export function fromSocYaml(yamlText) {
  const parsed = yaml.load(yamlText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('YAML must parse to a top-level mapping object.');
  }
  return normalizeSocSpec(parsed);
}

export function toGraphYaml(spec, graphName = 'custom_graph') {
  const graph = {
    name: graphName,
    ...(spec.communication?.buffers && Object.keys(spec.communication.buffers).length > 0
      ? { buffers: spec.communication.buffers }
      : {}),
    stages: spec.communication?.stages || [],
    dependencies: spec.communication?.dependencies || [],
  };
  return yaml.dump(graph, { indent: 2, lineWidth: 120, noRefs: true });
}

export function generateCliCommands(spec, meta = {}) {
  const socFile = meta.file || 'configs/soc/autolink/custom_soc.yaml';
  const archFile = meta.archYaml || 'configs/arch/arch.yaml';
  const testSrc = meta.testSrc || 'tests/cgra-gemmini/integration/graph.c';
  const instanceCount = Object.keys(spec.communication?.instances || {}).length;
  const chipyardConfig =
    meta.chipyardConfig || (instanceCount > 3 ? 'MultiAccelRocketConfig' : 'CgraPoolTileRocketConfig');

  return {
    genAutoLink: `.venv/bin/python scripts/generate_auto_links.py --soc-yaml ${socFile}`,
    genRuntimeGraph: `.venv/bin/python scripts/generate_auto_links.py --soc-yaml ${socFile} --graph-yaml configs/graphs/custom_graph.yaml`,
    runSim: `CONFIG=${chipyardConfig} TEST_SRC=${testSrc} LOADMEM=1 ./run-chipyard-cgra-gemmini-demo.sh --arch-yaml ${archFile} --soc-yaml ${socFile} --rebuild`,
    runNoRebuild: `CONFIG=${chipyardConfig} TEST_SRC=${testSrc} LOADMEM=1 ./run-chipyard-cgra-gemmini-demo.sh --arch-yaml ${archFile} --soc-yaml ${socFile}`,
  };
}
