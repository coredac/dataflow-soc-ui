# Dataflow SoC UI

Visual Dataflow SoC Designer, AutoLink Graph Explorer, and Hardware Contract Validator for [coredac/CGRA-SoC](https://github.com/coredac/CGRA-SoC) and [coredac/amoeba](https://github.com/coredac/amoeba).

**Live Online Demo:** https://coredac.github.io/dataflow-soc-ui/

## Features (v1)

- **SoC Hardware Architecture Canvas**: Inspect and edit Rocket RISC-V host interconnect (`RoCCGroup` / Direct RoCC), TileLink payload bus, AutoLink control fabric, heterogeneous accelerator instances (`Gemmini`, `VectorCGRA`, `Pool`, `AES`, `OpenFPGA`), buffer slots, and physical SPM address map with overlap detection.
- **AutoLink Dataflow Graph (DAG)**: Interactive layered visualization of `input_ready → stages → dependencies`, payload sizes, INT8/INT32 formats, destination offsets, and named DRAM/SPM buffers. Selecting a stage highlights its target physical IP; supports hot-swapping runtime graphs (`local`, `dram`, `block_load`) without altering hardware RTL.
- **Built-in CGRA-SoC Presets**:
  - `ResNet-8 Projected Residual` (`configs/soc/autolink/resnet.yaml`)
  - `GPT-2 Block / Attention` (`configs/soc/autolink/gpt2.yaml`)
  - `Tiled Conv → ReLU → Pool` (`configs/soc/autolink/tiles.yaml`)
  - `5-IP Chain (Multi-Instance)` (`configs/soc/autolink/multi.yaml`)
  - `Runtime Graph Switching` (`configs/soc/autolink/graph.yaml`)
  - `Secure Crypto Pipeline (AES)` (`configs/soc/autolink/gca.yaml`)
- **Static Hardware Contract Validator**: Encodes rules from `CGRA-SoC/docs/contracts.md` (DAG acyclicity, `input_ready` root check, endpoint/buffer references, SPM address overlap, stage/dependency/job capacities, and CGRA + OpenFPGA coexistence boundary).
- **Bidirectional YAML & CLI Generator**: Live `soc.yaml` / `graph.yaml` editor with import/export, plus ready-to-run `generate_auto_links.py` and `run-chipyard-cgra-gemmini-demo.sh` commands.
- **Agent / MCP-Ready Core**: All SoC mutations live in pure, serializable functions (`src/core/socModel.js` + `src/core/validator.js`) decoupled from React components, ready to be wrapped by a local `CGRA-SoC` runner and MCP server.

## Quick Start

```bash
npm install
npm run dev
```

Open http://127.0.0.1:5175 in your browser.

## Production Build

```bash
npm run build
```

## Roadmap

1. **v1 (Current)**: Pure-frontend visual SoC & AutoLink DAG designer, static contract validator, YAML bidirectional sync, CLI command generator.
2. **v2**: Local/remote `CGRA-SoC` runner backend with Verilator binary caching (fast no-rebuild exploration for runtime graphs & workloads).
3. **v3**: MCP Server exposing the shared `socModel` actions and runner jobs so AI agents and humans can co-design the same live SoC canvas.
