import { computeMemoryMap, formatHex, parseHexOrInt } from './socModel.js';

/**
 * Static Hardware Contract Validator encoding rules from
 * CGRA-SoC/docs/contracts.md and docs/accelerator-modes.md.
 *
 * Returns an array of diagnostics:
 *   { level: 'error' | 'warning' | 'info', code: string, message: string, target?: string }
 */
export function validateSocSpec(spec) {
  const diags = [];
  const comm = spec.communication || {};
  const instances = comm.instances || {};
  const stages = comm.stages || [];
  const deps = comm.dependencies || [];
  const buffers = comm.buffers || {};
  const bufferSlots = comm.buffer_slots || {};
  const capacity = comm.capacity || {};

  // 1. Hardware combination note: CGRA + OpenFPGA is architecturally valid (TileLink MMIO + RoCC),
  //    but current CGRA-SoC Chipyard configs do not yet instantiate both together.
  const types = new Set(Object.values(instances).map((i) => i.type));
  if (types.has('cgra') && types.has('openfpga')) {
    diags.push({
      level: 'warning',
      code: 'CHIPYARD_CONFIG_PENDING',
      message:
        'CGRA + OpenFPGA is architecturally valid (RoCC + TileLink MMIO), but CGRA-SoC does not yet ship a combined Chipyard Scala config (see docs/contracts.md § CGRA + FPGA).',
    });
  }

  if (Object.keys(instances).length === 0) {
    diags.push({
      level: 'error',
      code: 'NO_INSTANCES',
      message: 'SoC has no accelerator instances declared under communication.instances.',
    });
  }

  // 2. Stage uniqueness & endpoint existence
  const stageMap = new Map();
  const jobsPerEndpoint = {};
  for (const st of stages) {
    if (!st.name) {
      diags.push({ level: 'error', code: 'STAGE_NO_NAME', message: 'A stage is missing a name.' });
      continue;
    }
    if (stageMap.has(st.name)) {
      diags.push({
        level: 'error',
        code: 'DUPLICATE_STAGE',
        message: `Duplicate stage name "${st.name}". Stage names must be unique.`,
        target: st.name,
      });
    }
    stageMap.set(st.name, st);

    if (!st.endpoint) {
      diags.push({
        level: 'warning',
        code: 'UNASSIGNED_TASK',
        message: `Task "${st.name}" is not yet assigned to an IP. Click "Auto-Map with Amoeba" or pick an endpoint in the Inspector.`,
        target: st.name,
      });
    } else if (!instances[st.endpoint]) {
      diags.push({
        level: 'error',
        code: 'UNKNOWN_ENDPOINT',
        message: `Stage "${st.name}" references unknown endpoint "${st.endpoint}".`,
        target: st.name,
      });
    } else {
      const inst = instances[st.endpoint];
      if (inst.type === 'cgra' && st.output?.buffer) {
        diags.push({
          level: 'error',
          code: 'CGRA_OUTPUT_BUFFER',
          message: `Stage "${st.name}" targets CGRA "${st.endpoint}", which does not accept an explicit output.buffer (results stay in local SPM).`,
          target: st.name,
        });
      }
      const jobCount = Number(st.jobs || 1);
      jobsPerEndpoint[st.endpoint] = (jobsPerEndpoint[st.endpoint] || 0) + jobCount;
    }

    if (st.output?.buffer && !buffers[st.output.buffer]) {
      diags.push({
        level: 'error',
        code: 'UNKNOWN_BUFFER',
        message: `Stage "${st.name}" writes to undeclared buffer "${st.output.buffer}".`,
        target: st.name,
      });
    }
  }

  // 3. Dependency endpoint & buffer checks + DAG acyclicity
  const adj = new Map();
  const inDegree = new Map();
  for (const st of stages) {
    adj.set(st.name, []);
    inDegree.set(st.name, 0);
  }

  let hasInputReadyRoot = false;
  deps.forEach((dep, idx) => {
    const src = dep.source;
    const dst = dep.destination;
    if (src === 'input_ready') {
      hasInputReadyRoot = true;
    } else if (!stageMap.has(src)) {
      diags.push({
        level: 'error',
        code: 'UNKNOWN_DEP_SOURCE',
        message: `Dependency #${idx + 1} references unknown source stage "${src}".`,
      });
    }
    if (!stageMap.has(dst)) {
      diags.push({
        level: 'error',
        code: 'UNKNOWN_DEP_DEST',
        message: `Dependency #${idx + 1} references unknown destination stage "${dst}".`,
      });
    }
    if (dep.buffer && !buffers[dep.buffer]) {
      diags.push({
        level: 'error',
        code: 'UNKNOWN_DEP_BUFFER',
        message: `Dependency "${src} → ${dst}" references undeclared buffer "${dep.buffer}".`,
      });
    }
    if (src !== 'input_ready' && stageMap.has(src) && stageMap.has(dst)) {
      adj.get(src).push(dst);
      inDegree.set(dst, (inDegree.get(dst) || 0) + 1);
    }
  });

  // Topological sort (Kahn's algorithm) for cycle detection
  const queue = [];
  for (const [name, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(name);
  }
  let visited = 0;
  while (queue.length > 0) {
    const cur = queue.shift();
    visited++;
    for (const nxt of adj.get(cur) || []) {
      const nextDeg = inDegree.get(nxt) - 1;
      inDegree.set(nxt, nextDeg);
      if (nextDeg === 0) queue.push(nxt);
    }
  }
  if (visited < stages.length) {
    diags.push({
      level: 'error',
      code: 'GRAPH_CYCLE',
      message: 'AutoLink dependency graph contains a cycle. Default and runtime graphs must be DAGs.',
    });
  }

  if (stages.length > 0 && !hasInputReadyRoot) {
    diags.push({
      level: 'warning',
      code: 'LEGACY_EXTERNAL_ROOT',
      message:
        'Graph is not rooted at "input_ready". Legacy externally triggered graphs do not support runtime graph replacement (auto_link_load).',
    });
  }

  // 4. Capacity checks (stages, dependencies, per-endpoint jobs)
  if (capacity.stages !== undefined && stages.length > Number(capacity.stages)) {
    diags.push({
      level: 'error',
      code: 'CAPACITY_STAGES',
      message: `Graph has ${stages.length} stages, exceeding communication.capacity.stages (${capacity.stages}).`,
    });
  }
  if (capacity.dependencies !== undefined && deps.length > Number(capacity.dependencies)) {
    diags.push({
      level: 'error',
      code: 'CAPACITY_DEPS',
      message: `Graph has ${deps.length} dependencies, exceeding communication.capacity.dependencies (${capacity.dependencies}).`,
    });
  }
  if (capacity.jobs) {
    for (const [ep, needed] of Object.entries(jobsPerEndpoint)) {
      const limit = capacity.jobs[ep];
      if (limit !== undefined && needed > Number(limit)) {
        diags.push({
          level: 'error',
          code: 'CAPACITY_JOBS',
          message: `Endpoint "${ep}" requires ${needed} jobs across stages, exceeding capacity.jobs.${ep} (${limit}).`,
          target: ep,
        });
      }
    }
  }

  // 5. Buffer slots check
  for (const [ep, slots] of Object.entries(bufferSlots)) {
    if (!instances[ep]) {
      diags.push({
        level: 'warning',
        code: 'ORPHAN_BUFFER_SLOTS',
        message: `buffer_slots.${ep} is set for an undeclared instance "${ep}".`,
      });
    } else if (instances[ep].type === 'pool' || instances[ep].type === 'aes') {
      diags.push({
        level: 'warning',
        code: 'STREAMING_BUFFER_SLOTS',
        message: `Streaming endpoint "${ep}" (${instances[ep].type}) does not use publication SPM buffer_slots.`,
      });
    } else if (Number(slots) < 1) {
      diags.push({
        level: 'error',
        code: 'INVALID_BUFFER_SLOTS',
        message: `buffer_slots.${ep} must be >= 1.`,
      });
    }
  }

  // 6. Memory map overlap check
  const memRegions = computeMemoryMap(spec);
  for (let i = 0; i < memRegions.length - 1; i++) {
    const a = memRegions[i];
    const b = memRegions[i + 1];
    if (a.end > b.base) {
      diags.push({
        level: 'error',
        code: 'MEM_OVERLAP',
        message: `Address overlap: ${a.label} [${formatHex(a.base)}, ${formatHex(a.end)}) overlaps ${b.label} [${formatHex(b.base)}, ${formatHex(b.end)}).`,
      });
    }
  }

  // 7. CGRA bank geometry consistency
  const mem = spec.memory || {};
  const globalWords = parseHexOrInt(mem.data_mem_size_global, 0);
  const bankWords = parseHexOrInt(mem.data_mem_size_per_bank, 0);
  const numBanks = parseHexOrInt(mem.num_banks_per_cgra, 0);
  if (globalWords > 0 && bankWords > 0 && numBanks > 0 && bankWords * numBanks !== globalWords) {
    diags.push({
      level: 'warning',
      code: 'CGRA_MEM_GEOMETRY',
      message: `CGRA memory geometry mismatch: num_banks_per_cgra (${numBanks}) × data_mem_size_per_bank (${bankWords}) = ${numBanks * bankWords} ≠ data_mem_size_global (${globalWords}).`,
    });
  }

  // 8. Control counter width info
  const ctrlBits = Number(spec.execution?.ctrl_count_bits || 11);
  if (ctrlBits < 11 || ctrlBits > 24) {
    diags.push({
      level: 'warning',
      code: 'CTRL_COUNT_BITS',
      message: `execution.ctrl_count_bits=${ctrlBits} is outside typical VectorCGRA range [11, 16] (max ${(1 << ctrlBits) - 1} steps).`,
    });
  }

  // 9. Helpful summary when valid
  const errors = diags.filter((d) => d.level === 'error');
  const warnings = diags.filter((d) => d.level === 'warning');
  if (errors.length === 0 && warnings.length === 0) {
    diags.push({
      level: 'info',
      code: 'CONTRACT_OK',
      message: `All CGRA-SoC hardware contracts satisfied (${Object.keys(instances).length} IPs, ${stages.length} stages, ${deps.length} edges, max ${(1 << ctrlBits) - 1} ctrl steps).`,
    });
  }

  return {
    valid: errors.length === 0,
    errorCount: errors.length,
    warningCount: warnings.length,
    diagnostics: diags,
    memoryRegions: memRegions,
  };
}
