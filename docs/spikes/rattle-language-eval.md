# Spike: Anthropic's Rattle language for Harness · 19 December 2026

**Recommendation: No — do not adopt Rattle in Harness now.** Revisit only if a maintained successor ships prebuilt binaries, supports Apple Silicon (`arm64` macOS), and preserves formal proofs across FFI library boundaries. For measured Harness hot paths (`#2001` PerfFactory), use **TypeScript** by default and **Rust or C SIMD intrinsics** (not handwritten assembly) when a profile proves a real bottleneck.

## 1. Primary-source research (`anthropics/rattle`)

Verified directly against [`github.com/anthropics/rattle`](https://github.com/anthropics/rattle) (initial commit `3237c149`, 2026-12-17T18:59:25Z). No separate announcement post was found on `anthropic.com/research`, `/engineering`, or `/news` as of 2026-12-19; the repository README and docs are the primary source.

| Question                 | Primary-source finding                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exact name & release     | **Rattle** (with **AnTT**, its dependent type theory/proof assistant, and **x86-model**, a Lean/AnTT x86-64 + Linux process model). Released **2026-12-17**.                                                                                                                                                                                                                                               |
| What it is               | A Rust-like, dependently-typed **systems programming language** with `requires`/`ensures` contracts in AnTT, linear-by-default types, Polonius-style borrow checker, verified MIR semantics, and a self-hosted verified `-O3` backend down to x86-64 Linux ELF bytes.                                                                                                                                      |
| Licence & open source    | **Open source, Apache License 2.0** (`LICENSE`, Copyright 2026 Anthropic PBC), with third-party notices in `NOTICE` and subfolder `NOTICE` files.                                                                                                                                                                                                                                                          |
| Maturity & maintenance   | Explicitly **"Research preview. Not maintained and not accepting contributions."** Not security audited; known soundness holes in AnTT and Rattle (`rattle/docs/THREAT_MODEL.md`); frontend is trusted with known silent miscompilations.                                                                                                                                                                  |
| Toolchain & build        | **Zero prebuilt releases** (`releases: 0`). Must bootstrap from source (`./bootstrap.sh`): **4–6 hours on 12 cores + 32 GiB RAM** (~10 GB disk). First Bazel build takes ~5 min on 12 cores; compiler rebuild ~45 min. Bazel monorepo only; no package manager, no proc macros, no `asm!`/`core::arch`, no `mmap`/`io_uring`, no DWARF line/unwind info.                                                   |
| Platforms                | **x86-64 Linux (x86-64-v3 / AVX2) only**, no glibc for pure binaries. **Does not run on macOS or Apple Silicon (`arm64`).**                                                                                                                                                                                                                                                                                |
| FFI (Bun/Node/TS & Rust) | Outbound `extern "C"` and `extern "Rust"` (via `rattle shims`) exist, but treat foreign contracts as unchecked axioms and drop machine-code proofs back to MIR. **Inbound FFI** (building a `.so` shared library via `rattle_exports` + `rattle_join` + `-z nodelete` for Bun/Node/Rust to call) **requires `proved = False`**, where _"Rattle makes no guarantees... even safe code can corrupt memory."_ |

### Verification of viral summary claims (Deedy Das post)

- **~100 ms edit-to-binary / 10× faster builds than Rust**: Stated in `README.md` as a **design goal** (_"aims for"_), not a published benchmark. Proved binaries compile whole-program via verdict (no incremental crate builds); crate-by-crate incremental builds require `proved = False`.
- **Runtime on par with LLVM `-O3`**: Supported by two preliminary demos below, both tuned on specific x86-64 servers with explicit caveats.
- **Verified `zlib` 1.5× faster than `libdeflate`**: Confirmed in `rattle/examples/zlib/benchmark/README.md`. On 42 held-out public files on AMD EPYC 9R45 (Zen 5), warm decompression is **1.51×** (`rattle-faster`) and **1.56×** (`rattle-assembly`, inline AVX-512) vs `libdeflate` (fresh: **1.28×** / **1.31×**; level-6 compression: **1.69×** / **2.10×**). Caveats: shared loaded machines, Zen 5-tuned, no streaming or preset dictionaries, no runtime CPU detection in `rattle-assembly`, and memory was not measured.
- **"All of Mathlib" verified in AnTT**: Nearly all — **230,852 of 230,940** theorems (_"all but 88"_ outside tactics/deprecated names) in `antt/mathlib/README.md`, plus a 1.4 GB AnTT translation of `lsernau/grh-lean` (not peer-reviewed; ~10 min / 26 GiB RAM on 16 cores). Translated Mathlib statements are not formally proven equivalent to Lean's.
- **Verified ray tracer**: Confirmed in `rattle/examples/ray_tracer/README.md` — 0.9×–1.0× Intel Embree 4.4 on large scenes (5.2M–11.4M shapes), 1.2×–1.6× on small scenes, BVH build 4×–5× slower; benchmark harness not included in repo.
- **Verified x86 model running Doom / Python / GCC**: Confirmed in `x86-model/x86-examples/README.md` — runs Linux 7.0 on 4 CPUs (9 min), KVM nested Linux (15 min), Doom 70 frames (15 min), GCC (14 min), CPython (17 min), OpenJDK JIT (11 min), nginx TLS 1.3 (3 min), Lean (50 min). Their README notes the model's match to real hardware is tested, not proven, and these runs are weak tests (e.g. none caught a broken parity flag).

## 2. Benchmark on Harness's `#2001` hot path

Reused the `#2001` (`astra-asm-perf`) workload and harness: adaptive RGBA8 PNG filtering in `factoryPlanPartsSheet.ts` on the same two repo fixtures (`phone`: 438 × 9,872; `web`: 2,052 × 3,043), 36 interleaved rounds (3 warmup + 33 measured) in rotated order with `Bun.gc(true)` before each timer and byte-for-byte output verification.

- **Machine**: Apple M5 Max (`arm64` macOS, 18 cores, 36 GiB RAM), Bun 1.4.5, Apple clang 21.0.0 (`-O3`), rustc 1.72.0 (`-C opt-level=3 -C lto=fat`).
- **Parity**: All 5 native variants (`c-scalar`, `c-intrinsics`, `c-asm`, `rust-scalar`, `rust-neon`) matched `pngjs` 7.0.0 byte-for-byte across **10,000 seeded property cases** (all 5 filter IDs, input immutability) and both complete plan-sheet PNGs.
- **Why Rattle was not benchmarked locally**: Rattle does not support macOS or `arm64`. Remote x86-64 Linux host-work lease on `dcnuc3` returned HTTP 503 (coordination service unavailable on this node). Even on an x86-64 Linux box, Rattle has no prebuilt binaries (4–6 h / 32 GiB source bootstrap) and calling a Rattle `.so` from Bun requires `proved = False`, forfeiting verification.

### Speed, memory, binary size, and build time

| Variant                              | Phone filter (ms) | Phone sheet (ms, p25–p75) | Phone vs TS | Web filter (ms) | Web sheet (ms, p25–p75) | Web vs TS |        Build (ms) |    `.dylib` (stripped) | Isolated peak RSS |
| ------------------------------------ | ----------------: | ------------------------: | ----------: | --------------: | ----------------------: | --------: | ----------------: | ---------------------: | ----------------: |
| TypeScript (`pngjs` 7.0.0)           |            157.46 |      195.39 (194.3–197.6) |       1.00× |          245.30 |    314.94 (312.0–317.5) |     1.00× |                 0 |                    0 B |        1,918.6 MB |
| C Scalar (`-O3 -fno-vectorize`)      |             37.91 |         75.85 (75.1–76.7) |       2.58× |           54.44 |    125.36 (123.3–126.9) |     2.51× |              59.5 |      33.5 KB (33.5 KB) |        1,755.3 MB |
| Rust Safe Scalar (`-O3 lto=fat`)     |             35.31 |         72.94 (72.3–74.1) |       2.68× |           53.66 |    122.27 (121.2–124.4) |     2.58× |           1,400.1 |    338.6 KB (284.9 KB) |        1,929.3 MB |
| C NEON Intrinsics (`-O3`)            |              4.45 |         42.53 (41.8–43.1) |   **4.59×** |            6.54 |       76.15 (75.2–77.2) | **4.14×** |              90.4 |      33.5 KB (33.5 KB) |        1,939.3 MB |
| C NEON Inline Asm (`-O3`)            |              4.64 |         42.75 (42.2–43.2) |   **4.57×** |            6.72 |       76.56 (75.3–77.6) | **4.11×** |              87.1 |      33.5 KB (33.5 KB) |        1,936.3 MB |
| Rust NEON Intrinsics (`-O3 lto=fat`) |              4.99 |         42.93 (42.4–43.4) |   **4.55×** |            7.63 |       77.10 (76.4–78.0) | **4.08×** |           1,423.1 |    338.6 KB (284.9 KB) |        1,949.2 MB |
| **Rattle**                           |             _N/A_ |                     _N/A_ |       _N/A_ |           _N/A_ |                   _N/A_ |     _N/A_ | _4–6 h bootstrap_ | _N/A (`proved=False`)_ |             _N/A_ |

_Memory note:_ Isolated peak RSS is whole-process `maximum resident set size` (`/usr/bin/time -l`) across 36 rounds of both sheets in a dedicated Bun process. All native kernels perform zero internal heap allocations; RSS (~1.76–1.95 GB) is dominated by Bun's JS heap and PNG buffers, showing no memory regression across native variants.

### Safety and Harness factory integration

| Dimension           | TypeScript (`pngjs`)       | Rust (Safe / NEON)                                    | C NEON Intrinsics                    | C Inline Assembly                               | Rattle                                                                                |
| ------------------- | -------------------------- | ----------------------------------------------------- | ------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------- |
| Memory safety       | GC + bounds checks         | Safe inner loop; small `unsafe` FFI/NEON boundary     | Manual; needs ASan/UBSan + fuzzing   | Manual + ISA-locked; needs ASan/UBSan + fuzzing | Formal proof in standalone x86 Linux binaries; **none** in `.so` FFI (`proved=False`) |
| Cross-platform      | All targets                | macOS `arm64` + Linux `x86_64` + WASM                 | Per-ISA intrinsics + scalar fallback | Per-ISA asm + scalar fallback                   | x86-64 Linux (AVX2) only                                                              |
| Factory maintenance | Lowest (native to Harness) | Low–medium (Cargo/rustc, strong types, safe fallback) | Medium (clang fast, C UB risk)       | High (no speed win over intrinsics)             | Prohibitive (unmaintained, Bazel + AnTT proofs, 4–6 h bootstrap)                      |

## 3. Recommendation for Harness

1. **Do not use Rattle in Harness now.** It is an unmaintained, unaudited research preview that cannot target Apple Silicon Macs, has no prebuilt toolchain (4–6 h / 32 GiB bootstrap), and loses its formal proofs when called as a `.so` library from Bun/Node.
2. **Where Rattle could matter _later_ (watch list):** If Anthropic or the community ships a maintained successor with `arm64`/macOS support, prebuilt compilers, and verified FFI or standalone verified binaries, it would be interesting for **high-assurance standalone Linux x86-64 services** (e.g. untrusted media decoders, sandboxes, or cryptographic/protocol parsers) where formal functional correctness justifies writing AnTT specs.
3. **What Harness PerfFactory (`#2001`) should use today:**
   - **TypeScript** by default for all ordinary code.
   - **Rust or C SIMD intrinsics** for measured hot paths. On `#2001`'s plan-sheet workload, **Rust NEON intrinsics (42.93 / 77.10 ms)** matches **C NEON intrinsics (42.53 / 76.15 ms)** and **inline assembly (42.75 / 76.56 ms)** within ~1% on whole sheets (all **4.1×–4.6×** faster than TypeScript), while even **100% safe scalar Rust** delivers **2.6×** with zero `unsafe` in the inner loop. Choose **C intrinsics** when minimal `.dylib` size (33 KB vs 285 KB) and ~90 ms compile times matter most; choose **Rust** when memory safety, complex logic, or shared x86/arm64/WASM targets matter more.

## Reproduce from the worktree root

```sh
d=docs/spikes/rattle-language-eval
bun "$d/parity.mjs"
bun "$d/bench.mjs"
for v in pngjs c-scalar c-intrinsics c-asm rust-scalar rust-neon; do
  /usr/bin/time -l bun "$d/bench.mjs" --single "$v" 2>&1 >/dev/null | grep "maximum resident set size"
done
```
