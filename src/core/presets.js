// Authentic presets derived directly from https://github.com/coredac/CGRA-SoC/tree/master/configs/soc/autolink

export const IP_CATALOG = {
  gemmini: {
    type: 'gemmini',
    label: 'Gemmini',
    role: 'Systolic GEMM / Conv',
    color: '#3b82f6',
    bg: 'rgba(59, 130, 246, 0.12)',
    border: 'rgba(59, 130, 246, 0.45)',
    roccOpcode: 'custom3 (or RoCCGroup)',
    supportsBufferSlots: true,
    defaultParams: {
      type: 'gemmini',
      command_capacity: 32,
      patch_capacity: 32,
    },
    defaultBufferSlots: 2,
  },
  cgra: {
    type: 'cgra',
    label: 'VectorCGRA',
    role: 'Spatial Dataflow Array',
    color: '#10b981',
    bg: 'rgba(16, 185, 129, 0.12)',
    border: 'rgba(16, 185, 129, 0.45)',
    roccOpcode: 'custom0 (or RoCCGroup)',
    supportsBufferSlots: true,
    defaultParams: {
      type: 'cgra',
      output_format: 'int32',
      packed_words: 128,
      packet_capacity: 64,
    },
    defaultBufferSlots: 2,
  },
  pool: {
    type: 'pool',
    label: 'Pool',
    role: 'Streaming Max/Avg Pool',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.12)',
    border: 'rgba(245, 158, 11, 0.45)',
    roccOpcode: 'custom2 (or RoCCGroup)',
    supportsBufferSlots: false,
    defaultParams: {
      type: 'pool',
      element_bits: 8,
      line_buffer_entries: 128,
    },
    defaultBufferSlots: 0,
  },
  aes: {
    type: 'aes',
    label: 'AES',
    role: 'Streaming Crypto Engine',
    color: '#a855f7',
    bg: 'rgba(168, 85, 247, 0.12)',
    border: 'rgba(168, 85, 247, 0.45)',
    roccOpcode: 'custom1',
    supportsBufferSlots: false,
    defaultParams: {
      type: 'aes',
    },
    defaultBufferSlots: 0,
  },
  openfpga: {
    type: 'openfpga',
    label: 'OpenFPGA',
    role: 'TileLink MMIO Fabric',
    color: '#ec4899',
    bg: 'rgba(236, 72, 153, 0.12)',
    border: 'rgba(236, 72, 153, 0.45)',
    roccOpcode: 'TileLink MMIO',
    supportsBufferSlots: false,
    defaultParams: {
      type: 'openfpga',
      fabric: 'k4_frame_4x4_w40',
    },
    defaultBufferSlots: 0,
  },
};

export const RUNTIME_GRAPHS = {
  local: {
    name: 'local',
    description: '2-stage local SPM transfer (Gemmini0 -> CGRA0)',
    buffers: {},
    stages: [
      { name: 'matmul', endpoint: 'gemmini0' },
      { name: 'activation', endpoint: 'cgra0' },
    ],
    dependencies: [
      { source: 'input_ready', destination: 'matmul' },
      { source: 'matmul', destination: 'activation', size_bytes: 128 },
    ],
  },
  dram: {
    name: 'dram',
    description: '4-stage SPM/DRAM mixed graph with named buffers (logits, pooled)',
    buffers: {
      logits: { address: 'logits', size_bytes: 128, format: 'int32' },
      pooled: { address: 'pooled', size_bytes: 8, format: 'int8' },
    },
    stages: [
      { name: 'matmul', endpoint: 'gemmini1', output: { buffer: 'logits' } },
      { name: 'activation', endpoint: 'cgra1' },
      { name: 'pool', endpoint: 'pool', output: { buffer: 'pooled' } },
      { name: 'tail', endpoint: 'cgra0' },
    ],
    dependencies: [
      { source: 'input_ready', destination: 'matmul' },
      { source: 'matmul', destination: 'activation', buffer: 'logits' },
      { source: 'activation', destination: 'pool', size_bytes: 32, format: 'int8' },
      { source: 'pool', destination: 'tail', buffer: 'pooled' },
    ],
  },
  block_load: {
    name: 'block_load',
    description: 'Parallel QK / V preloading rooted at input_ready',
    buffers: {},
    stages: [
      { name: 'qk', endpoint: 'gemmini0' },
      { name: 'v', endpoint: 'gemmini1' },
    ],
    dependencies: [
      { source: 'input_ready', destination: 'qk' },
      { source: 'input_ready', destination: 'v' },
    ],
  },
};

export const SOC_PRESETS = [
  {
    id: 'resnet',
    name: 'ResNet-8 Projected Residual',
    file: 'configs/soc/autolink/resnet.yaml',
    chipyardConfig: 'MultiAccelRocketConfig',
    testSrc: 'tests/cgra-gemmini/resnet/resnet.c',
    archYaml: 'configs/arch/arch.yaml',
    tag: 'Fan-out + Join',
    summary:
      '5-IP heterogeneous SoC (2x Gemmini, 2x VectorCGRA, 1x Pool) running projected residual blocks with halo tiling, fan-out conv1/projection, and CGRA1 add+ReLU join.',
    benchmarks: [
      { mode: 'Manual', totalCycles: 4120000, overlapCycles: 0, note: 'CPU-coordinated tile loop' },
      { mode: 'Hybrid (Auto Block)', totalCycles: 3480000, overlapCycles: 185000, note: 'AutoLink inside projected residual blocks' },
    ],
    spec: {
      interface: {
        num_tile_inports: 4,
        num_tile_outports: 4,
        num_fu_inports: 4,
        num_fu_outports: 2,
        data_nbits: 32,
        predicate_nbits: 1,
      },
      memory: {
        data_mem_size_global: 32768,
        data_mem_size_per_bank: 4096,
        num_banks_per_cgra: 8,
        num_registers_per_reg_bank: 8,
        mem_access_is_combinational: true,
        gemmini_external_spm: {
          base_address: '0x60000000',
          size_bytes: 131072,
        },
        cgra_spm_window: {
          base_address: '0x60040000',
          size_bytes: 131072,
        },
      },
      execution: {
        ctrl_count_bits: 14,
      },
      communication: {
        run_capacity: 2,
        instances: {
          gemmini0: { type: 'gemmini' },
          gemmini1: { type: 'gemmini' },
          cgra0: { type: 'cgra', packed_words: 32768 },
          cgra1: { type: 'cgra', output_format: 'int8', packed_words: 32768 },
          pool: { type: 'pool', element_bits: 8, line_buffer_entries: 128 },
        },
        buffer_slots: {
          gemmini0: 4,
          gemmini1: 2,
          cgra0: 2,
          cgra1: 2,
        },
        stages: [
          { name: 'conv1', endpoint: 'gemmini0', jobs: 2 },
          { name: 'projection', endpoint: 'gemmini0', jobs: 2 },
          { name: 'relu', endpoint: 'cgra0' },
          { name: 'conv2', endpoint: 'gemmini1', jobs: 2 },
          { name: 'add', endpoint: 'cgra1', jobs: 2 },
        ],
        dependencies: [
          { source: 'input_ready', destination: 'conv1' },
          { source: 'input_ready', destination: 'projection' },
          { source: 'conv1', destination: 'relu', size_bytes: 2048, source_format: 'int8' },
          { source: 'relu', destination: 'conv2', size_bytes: 2048, format: 'int8' },
          { source: 'projection', destination: 'add', destination_offset: 8192, size_bytes: 1024, source_format: 'int8' },
          { source: 'conv2', destination: 'add', size_bytes: 1024, source_format: 'int8' },
        ],
      },
    },
  },
  {
    id: 'gpt2',
    name: 'GPT-2 Block / Attention',
    file: 'configs/soc/autolink/gpt2.yaml',
    chipyardConfig: 'MultiAccelRocketConfig',
    testSrc: 'tests/cgra-gemmini/gpt2/auto_block.c',
    archYaml: 'configs/arch/attention.yaml',
    tag: 'Transformer + GCN',
    summary:
      '2x Gemmini + 1x VectorCGRA with 32-entry run cache, 32 jobs/endpoint, 512 result slots, and 16-bit execution counter. Supports GPT-2 prefill blocks, causal Attention, and GCN.',
    benchmarks: [
      { mode: 'MHA Hybrid (2-head)', totalCycles: 1844011, overlapCycles: 49966, note: 'CPU projections + Auto attention core' },
      { mode: 'MHA Auto (2-head)', totalCycles: 1834488, overlapCycles: 49966, note: 'Single-launch cached head sequence' },
      { mode: 'MHA Auto (12-head)', totalCycles: 12502648, overlapCycles: 299796, note: 'GPT-2 Small hidden=768, 132 reports' },
    ],
    spec: {
      interface: {
        num_tile_inports: 4,
        num_tile_outports: 4,
        num_fu_inports: 4,
        num_fu_outports: 2,
        data_nbits: 32,
        predicate_nbits: 1,
      },
      memory: {
        data_mem_size_global: 32768,
        data_mem_size_per_bank: 4096,
        num_banks_per_cgra: 8,
        num_registers_per_reg_bank: 8,
        mem_access_is_combinational: true,
        gemmini_external_spm: {
          base_address: '0x60000000',
          size_bytes: 131072,
        },
        cgra_spm_window: {
          base_address: '0x60040000',
          size_bytes: 131072,
        },
      },
      execution: {
        ctrl_count_bits: 16,
      },
      communication: {
        run_capacity: 32,
        instances: {
          gemmini0: { type: 'gemmini', command_capacity: 64, patch_capacity: 64 },
          gemmini1: { type: 'gemmini', command_capacity: 64, patch_capacity: 64 },
          cgra0: { type: 'cgra', packed_words: 32768, packet_capacity: 192 },
        },
        capacity: {
          results: 512,
          jobs: {
            gemmini0: 32,
            gemmini1: 32,
            cgra0: 32,
          },
        },
        buffer_slots: {
          gemmini0: 2,
          gemmini1: 2,
          cgra0: 2,
        },
        stages: [
          { name: 'scores', endpoint: 'gemmini0' },
          { name: 'softmax', endpoint: 'cgra0', jobs: 3 },
          { name: 'values', endpoint: 'gemmini1' },
        ],
        dependencies: [
          { source: 'input_ready', destination: 'scores' },
          { source: 'scores', destination: 'softmax', size_bytes: 8192 },
          { source: 'softmax', destination: 'values', size_bytes: 2048, format: 'int8' },
        ],
      },
    },
  },
  {
    id: 'tiles',
    name: 'Tiled Conv → ReLU → Pool',
    file: 'configs/soc/autolink/tiles.yaml',
    chipyardConfig: 'CgraPoolTileRocketConfig',
    testSrc: 'tests/cgra-gemmini/integration/pool_tiles.c',
    archYaml: 'configs/arch/arch.yaml',
    tag: '3-IP Tiled Overlap',
    summary:
      'Classic 3-stage CNN pipeline with double-buffered SPM slots per buffered IP, INT8 packed transfers, and cross-IP tile overlap.',
    benchmarks: [
      { mode: 'Manual', totalCycles: 215000, overlapCycles: 0, note: 'Sequential per-tile execution' },
      { mode: 'Automatic (2 slots)', totalCycles: 168000, overlapCycles: 34200, note: 'All 3 IPs overlapped across tiles' },
    ],
    spec: {
      interface: {
        num_tile_inports: 4,
        num_tile_outports: 4,
        num_fu_inports: 4,
        num_fu_outports: 2,
        data_nbits: 32,
        predicate_nbits: 1,
      },
      memory: {
        data_mem_size_global: 128,
        data_mem_size_per_bank: 16,
        num_banks_per_cgra: 8,
        num_registers_per_reg_bank: 8,
        mem_access_is_combinational: true,
        gemmini_external_spm: {
          base_address: '0x60000000',
          size_bytes: 65536,
        },
        cgra_spm_window: {
          base_address: '0x60010000',
          size_bytes: 512,
          packed_words: 128,
        },
      },
      execution: {
        ctrl_count_bits: 11,
      },
      communication: {
        instances: {
          gemmini: { type: 'gemmini' },
          cgra: { type: 'cgra', packed_words: 128 },
          pool: { type: 'pool', element_bits: 8 },
        },
        buffer_slots: {
          gemmini: 2,
          cgra: 2,
        },
        stages: [
          { name: 'gemmini', endpoint: 'gemmini' },
          { name: 'cgra', endpoint: 'cgra' },
          { name: 'pool', endpoint: 'pool' },
        ],
        dependencies: [
          { source: 'input_ready', destination: 'gemmini' },
          { source: 'gemmini', destination: 'cgra', size_bytes: 64, source_format: 'int8' },
          { source: 'cgra', destination: 'pool', size_bytes: 64, format: 'int8' },
        ],
      },
    },
  },
  {
    id: 'multi',
    name: '5-IP Chain (Multi-Instance)',
    file: 'configs/soc/autolink/multi.yaml',
    chipyardConfig: 'MultiAccelRocketConfig',
    testSrc: 'tests/cgra-gemmini/integration/multi_auto.c',
    archYaml: 'configs/arch/arch.yaml',
    tag: 'RoCCGroup 5-IP',
    summary:
      'Two Gemmini instances, two independent VectorCGRAs, and one Pool sharing RoCCGroup, running an 8-tile 5-stage pipeline.',
    benchmarks: [
      { mode: 'Manual', totalCycles: 192000, overlapCycles: 0, note: 'Sequential 8 tiles across 5 IPs' },
      { mode: 'Automatic', totalCycles: 128500, overlapCycles: 41800, note: 'Independent slot allocation across 5 IPs' },
    ],
    spec: {
      interface: {
        num_tile_inports: 4,
        num_tile_outports: 4,
        num_fu_inports: 4,
        num_fu_outports: 2,
        data_nbits: 32,
        predicate_nbits: 1,
      },
      memory: {
        data_mem_size_global: 128,
        data_mem_size_per_bank: 16,
        num_banks_per_cgra: 8,
        num_registers_per_reg_bank: 8,
        mem_access_is_combinational: true,
        gemmini_external_spm: {
          base_address: '0x60000000',
          size_bytes: 65536,
        },
        cgra_spm_window: {
          base_address: '0x60020000',
          size_bytes: 512,
        },
      },
      execution: {
        ctrl_count_bits: 11,
      },
      communication: {
        instances: {
          gemmini0: { type: 'gemmini' },
          gemmini1: { type: 'gemmini' },
          cgra0: { type: 'cgra', packed_words: 64 },
          cgra1: { type: 'cgra' },
          pool: { type: 'pool' },
        },
        buffer_slots: {
          gemmini0: 2,
          gemmini1: 2,
          cgra0: 2,
          cgra1: 2,
        },
        stages: [
          { name: 'gemmini0', endpoint: 'gemmini0' },
          { name: 'cgra0', endpoint: 'cgra0' },
          { name: 'gemmini1', endpoint: 'gemmini1' },
          { name: 'cgra1', endpoint: 'cgra1' },
          { name: 'pool', endpoint: 'pool' },
        ],
        dependencies: [
          { source: 'input_ready', destination: 'gemmini0' },
          { source: 'gemmini0', destination: 'cgra0', size_bytes: 128 },
          { source: 'cgra0', destination: 'gemmini1', size_bytes: 32, format: 'int8' },
          { source: 'gemmini1', destination: 'cgra1', size_bytes: 128 },
          { source: 'cgra1', destination: 'pool', size_bytes: 128 },
        ],
      },
    },
  },
  {
    id: 'graph',
    name: 'Runtime Graph Switching',
    file: 'configs/soc/autolink/graph.yaml',
    chipyardConfig: 'MultiAccelRocketConfig',
    testSrc: 'tests/cgra-gemmini/integration/graph.c',
    archYaml: 'configs/arch/arch.yaml',
    tag: 'Reconfigurable DAG',
    summary:
      'Fixed 5-IP hardware reserving capacity for 5 stages & 6 dependencies so software can hot-swap DAGs (local / dram / block_load) without rebuilding RTL.',
    benchmarks: [
      { mode: 'No-Rebuild Swap', totalCycles: 84500, overlapCycles: 12400, note: 'Switch between local & DRAM graphs at runtime' },
    ],
    spec: {
      interface: {
        num_tile_inports: 4,
        num_tile_outports: 4,
        num_fu_inports: 4,
        num_fu_outports: 2,
        data_nbits: 32,
        predicate_nbits: 1,
      },
      memory: {
        data_mem_size_global: 128,
        data_mem_size_per_bank: 16,
        num_banks_per_cgra: 8,
        num_registers_per_reg_bank: 8,
        mem_access_is_combinational: true,
        gemmini_external_spm: {
          base_address: '0x60000000',
          size_bytes: 65536,
        },
        cgra_spm_window: {
          base_address: '0x60020000',
          size_bytes: 512,
        },
      },
      execution: {
        ctrl_count_bits: 11,
      },
      communication: {
        instances: {
          gemmini0: { type: 'gemmini' },
          gemmini1: { type: 'gemmini' },
          cgra0: { type: 'cgra', output_format: 'int8', packed_words: 128 },
          cgra1: { type: 'cgra', output_format: 'int8', packed_words: 128 },
          pool: { type: 'pool', element_bits: 8 },
        },
        capacity: {
          stages: 5,
          dependencies: 6,
          jobs: {
            gemmini0: 1,
            gemmini1: 1,
            cgra0: 1,
            cgra1: 1,
            pool: 1,
          },
        },
        buffer_slots: {
          gemmini0: 2,
          gemmini1: 2,
          cgra0: 2,
          cgra1: 2,
        },
        buffers: {},
        stages: [
          { name: 'matmul', endpoint: 'gemmini0' },
          { name: 'activation', endpoint: 'cgra0' },
        ],
        dependencies: [
          { source: 'input_ready', destination: 'matmul' },
          { source: 'matmul', destination: 'activation', size_bytes: 128 },
        ],
      },
    },
  },
  {
    id: 'gca',
    name: 'Secure Crypto Pipeline (AES)',
    file: 'configs/soc/autolink/gca.yaml',
    chipyardConfig: 'CGRAMinimalGemminiAESAutoLinkRocketConfig',
    testSrc: 'tests/cgra-gemmini/integration/relu_spm_aes_auto.c',
    archYaml: 'configs/arch/arch.yaml',
    tag: 'AES + Gemmini + CGRA',
    summary:
      'Direct-RoCC 3-IP pipeline: AES decrypts 256B into Gemmini external SPM → Gemmini GEMM → VectorCGRA ReLU → AES encrypts 128B to DRAM.',
    benchmarks: [
      { mode: 'Manual', totalCycles: 94200, overlapCycles: 0, note: 'CPU triggers each IP sequentially' },
      { mode: 'Automatic', totalCycles: 81600, overlapCycles: 6200, note: 'AutoLink streams payload directly over TileLink' },
    ],
    spec: {
      interface: {
        num_tile_inports: 4,
        num_tile_outports: 4,
        num_fu_inports: 4,
        num_fu_outports: 2,
        data_nbits: 32,
        predicate_nbits: 1,
      },
      memory: {
        data_mem_size_global: 128,
        data_mem_size_per_bank: 16,
        num_banks_per_cgra: 8,
        num_registers_per_reg_bank: 8,
        mem_access_is_combinational: true,
        gemmini_external_spm: {
          base_address: '0x60000000',
          size_bytes: 65536,
        },
        cgra_spm_window: {
          base_address: '0x60010000',
          size_bytes: 512,
        },
      },
      execution: {
        ctrl_count_bits: 11,
      },
      communication: {
        instances: {
          aes: { type: 'aes' },
          gemmini: { type: 'gemmini' },
          cgra: { type: 'cgra' },
        },
        buffer_slots: {},
        stages: [
          { name: 'decrypt', endpoint: 'aes' },
          { name: 'gemmini', endpoint: 'gemmini' },
          { name: 'cgra', endpoint: 'cgra' },
          { name: 'aes', endpoint: 'aes' },
        ],
        dependencies: [
          { source: 'decrypt', destination: 'gemmini', size_bytes: 256 },
          { source: 'gemmini', destination: 'cgra', size_bytes: 128 },
          { source: 'cgra', destination: 'aes', size_bytes: 128 },
        ],
      },
    },
  },
];
