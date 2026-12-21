# Spike: Official x86-64 Rattle compiler build & benchmarks · 20 December 2026

**Verdict: Rattle's real x86-64 compiler delivers genuine C/Rust-class runtime speed, lower RSS, smaller static binaries than Rust, and real formal proof checking (it rejects false `ensures`), but is 3×–9× faster than TypeScript only where Rust/C already are — and its 6h 22m bootstrap, x86-64 Linux-only target, unmaintained preview status, and unverified FFI boundary mean we should _not_ adopt it in Harness today.**

Follows [rattle-language-eval.md](rattle-language-eval.md) (research + macOS `#2001` baseline) and the earlier Solana `rattle-svm` spike (`jhzawq`). This spike actually bootstrapped and ran the **official** compiler from [`github.com/anthropics/rattle`](https://github.com/anthropics/rattle) (commit `3237c1496`, 2026-12-17, Apache-2.0) on x86-64 Linux with AVX2.

## 1. Environment & bootstrap

- **Host**: `dcnuc3` — Intel Core i7-8559U @ 2.70 GHz (4C/8T, AVX2, max 4.5 GHz), 62 GiB RAM, Ubuntu (x86-64 Linux).
- **Compilers & runtimes**:
  - **Rattle**: official `anthropics/rattle` (`3237c1496`), bootstrapped via `./bootstrap.sh` using `nightly-2026-08-15` + `x86_64-unknown-linux-musl` + Bazelisk/Bazel `9.3.1`.
  - **GCC**: `15.2.0-16ubuntu1` (`-O3`, and `-O3 -march=native`).
  - **Rust**: `rustc 1.99.0` (`-C opt-level=3`, and `-C opt-level=3 -C target-cpu=native`).
  - **TypeScript**: Bun `1.2.18` and Node `v24.22.3` (native type stripping).
  - **Profiler**: `hyperfine 2.0.0` pinned to core 3 via `taskset -c 3` (3 warmup + 15 measured runs), `/usr/bin/time -f %M`.
- **Resource discipline**: Built in `/home/harness/rattle-spike` (zero system-wide package changes) under `nice -n 19 ionice -c3`, `JOBS=4`, with a 12 GiB `MemAvailable` abort guard. `MemAvailable` stayed between **49.7 GiB and 58.7 GiB** throughout.
- **Host condition note**: Concurrent Harness queue jobs were active during benchmarking (load average `12.61, 15.99, 14.61` at the start of the `hyperfine` run; `10.03` on the Bun re-check). All native variants had tight variance (`σ` 1.5–21 ms).

### Actual bootstrap timings on `dcnuc3` (`nice -n 19`, `JOBS=4`)

| Stage     | Artifact                   |        Elapsed | Output size | Notes                                                                                            |
| --------- | -------------------------- | -------------: | ----------: | ------------------------------------------------------------------------------------------------ |
| 0         | `build/cargo/release/antt` |        20m 30s |     60.9 MB | Cargo musl release with fat LTO                                                                  |
| 1         | `build/stage1/bootstrap`   |     4h 38m 37s |    110.8 MB | AnTT frontend/backend: 509 syntax batches, 76 crates, 2,679 MIR batches, 418 code pieces         |
| 2         | `build/stage2/rattle`      |        57m 46s |    133.8 MB | Full compiler + prover + linked AnTT image (209 crates)                                          |
| 3         | `build/stage3/rattle`      |        13m 29s |    108.8 MB | Dev build of compiler                                                                            |
| 4         | `build/stage4/rattle`      |         7m 29s |    111.9 MB | Profile-guided `-O3` build                                                                       |
| 5         | `build/stage5/rattle`      |         4m 17s |    111.9 MB | Determinism rebuild — **matched Stage 4 byte-for-byte**                                          |
| **Total** | **`build/rattle`**         | **6h 22m 22s** | **107 MiB** | SHA-256 `f33002fbf311d44a0c1d4df229dbcbed5bdb06e401a992fb12f615fdc35747e0`; peak disk **8.5 GB** |

First Bazel verification of Rattle's logic + standard library (`//library/{core,os,access,heap,global,alloc,std}`) plus compiling and proving all 4 benchmark binaries took **11m 20s** (cold). Building only the unproved stdlib `.rti` code objects (`--output_groups=code`) took **63s** (6.87s critical path).

## 2. Benchmarks & parity

All four workloads use deterministic in-memory inputs, identical 32-bit wrapping arithmetic (`u32` / `Math.imul` + `>>> 0` so TypeScript stays on fast int32 paths instead of `BigInt`), and zero I/O inside timed loops. Sources are checked in under [`docs/spikes/rattle-x86-benchmarks/`](rattle-x86-benchmarks/).

| Benchmark  | Workload                                                            | Verified stdout (100% match across all variants) | Assembly baseline                      |
| ---------- | ------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------- |
| `loop_sum` | 200M-iteration LCG + xor-shift accumulator (`u32`)                  | `227746431`                                      | **Hand-written x86-64 `.S`** + C `-O3` |
| `checksum` | Table-driven IEEE CRC-32 (`0xEDB88320`), 4 passes over 8 MiB buffer | `443542351`                                      | **Hand-written x86-64 `.S`** + C `-O3` |
| `sort`     | Iterative median-of-3 quicksort (insertion cutoff 16) on 500k `u32` | `1017887608`                                     | C `-O3` (hand asm impractical)         |
| `parser`   | Byte-level RPN expression parser & evaluator, 500k lines            | `771421479 500000`                               | C `-O3` (hand asm impractical)         |

Rattle sources use `#![dialect(Rust)]` — the exact same code as `main.rs` — and compile cleanly on the first try with zero edits. Three Rattle optimization/proof modes were tested:

- `rattle_o3`: `rattle build --unproved -O3` (crate-by-crate `-O3`, prebuilt stdlib `.rti`)
- `rattle_o3_wp`: `rattle build --unproved -O3 --whole-program`
- `rattle_proved_o3`: Bazel `rattle_binary(o3 = True)` (full proof + verdict + `-O3` x86-64 ELF)

## 3. Runtime & peak memory (`hyperfine 2.0.0`, core 3, 15 runs)

Ratio column (`vs proved`) compares each variant's **median** wall time to `rattle_proved_o3` (`>1.00×` means slower than proved Rattle; `<1.00×` means faster).

### `loop_sum` (200M LCG iterations)

| Variant                   | Mean (ms) | Median (ms) | σ (ms) |  Min–Max (ms) | Peak RSS (MiB) | vs proved |
| ------------------------- | --------: | ----------: | -----: | ------------: | -------------: | --------: |
| `rs_native`               |     136.8 |   **137.7** |   16.1 |   115.4–169.0 |            2.3 |     0.57× |
| `rs`                      |     156.5 |   **154.4** |   10.6 |   141.6–176.5 |            2.3 |     0.64× |
| `rattle_o3_wp`            |     227.5 |       230.9 |   14.2 |   206.4–245.5 |        **1.6** |     0.96× |
| **`rattle_proved_o3`**    |     236.4 |   **239.7** |   16.0 |   207.2–256.9 |        **1.6** | **1.00×** |
| `c`                       |     239.9 |       243.1 |   15.4 |   213.7–257.1 |            1.7 |     1.01× |
| `c_native`                |     242.1 |       245.9 |   10.3 |   219.7–263.5 |            1.7 |     1.03× |
| `asm` (hand-written `.S`) |     242.0 |       247.0 |   14.5 |   217.1–260.9 |            1.7 |     1.03× |
| `rattle_o3`               |     256.9 |       250.6 |   21.0 |   238.6–319.8 |        **1.6** |     1.05× |
| `node` (v24.22.3)         |    1222.5 |      1221.4 |   39.5 | 1118.0–1275.2 |           68.4 |     5.10× |
| `bun` (1.2.18)            |    2345.9 |      2158.1 | 1057.8 |  601.9–4108.2 |           42.7 |     9.00× |

> **Why Rust beat C, hand-written scalar asm, and Rattle on `loop_sum`:** `objdump` shows GCC `-O3`, our hand-written `.S`, and Rattle `-O3` all compute the LCG serially (`x1 = a·x0+c`, `x2 = a·x1+c`, ...; Rattle unrolls 4× but preserves the serial dependency chain). LLVM algebraically rewrote the recurrence (`a²`, `a³`, `a⁴` constants computed from `x0`) to break the chain into 4 independent ILP lanes — **1.5–1.8× faster**.
>
> **Bun variance note:** A 5-run re-check confirmed Bun 1.2.18 genuinely swings **0.67–3.62 s** (`mean 2.16 s ± 1.42 s`) on this tight `Math.imul`/`>>> 0` loop while Node v24 stayed steady at **1.14–1.26 s**.

### `checksum` (CRC-32, 4 × 8 MiB)

| Variant                   | Mean (ms) | Median (ms) | σ (ms) | Min–Max (ms) | Peak RSS (MiB) | vs proved |
| ------------------------- | --------: | ----------: | -----: | -----------: | -------------: | --------: |
| **`rattle_proved_o3`**    |      94.7 |    **95.3** |    2.1 |    90.5–97.1 |        **8.0** | **1.00×** |
| `rattle_o3_wp`            |      95.6 |    **95.3** |    2.2 |   92.7–101.3 |        **8.0** |     1.00× |
| `rattle_o3`               |      98.5 |        98.8 |    2.7 |   93.2–103.8 |        **8.0** |     1.04× |
| `asm` (hand-written `.S`) |      99.7 |        98.9 |    3.7 |   95.3–106.9 |            9.4 |     1.04× |
| `rs`                      |     101.7 |       100.9 |    4.1 |   95.4–108.8 |           10.2 |     1.06× |
| `rs_native`               |     102.5 |       101.4 |    1.7 |  100.9–106.2 |           10.2 |     1.06× |
| `c`                       |     104.9 |       105.8 |    3.9 |   99.7–110.7 |            9.4 |     1.11× |
| `c_native`                |     107.4 |       106.5 |    6.5 |   98.8–123.0 |            9.4 |     1.12× |
| `node` (v24.22.3)         |     332.1 |       306.7 |   72.0 |  246.8–460.7 |           77.0 |     3.22× |
| `bun` (1.2.18)            |     456.1 |       454.4 |   96.9 |  323.4–612.6 |           52.8 |     4.77× |

### `sort` (iterative median-of-3 quicksort, 500k `u32`)

| Variant                | Mean (ms) | Median (ms) | σ (ms) | Min–Max (ms) | Peak RSS (MiB) | vs proved |
| ---------------------- | --------: | ----------: | -----: | -----------: | -------------: | --------: |
| `rs_native`            |      50.4 |    **50.6** |    3.4 |    42.4–57.8 |            4.1 |     0.97× |
| **`rattle_proved_o3`** |      52.5 |    **52.0** |    4.8 |    46.8–61.9 |        **1.9** | **1.00×** |
| `c`                    |      55.2 |        55.7 |    2.0 |    51.2–58.0 |            3.4 |     1.07× |
| `rs`                   |      59.7 |        59.3 |    3.0 |    56.2–67.2 |            4.1 |     1.14× |
| `c_native`             |      60.0 |        60.5 |    4.0 |    51.0–67.3 |            3.4 |     1.16× |
| `rattle_o3`            |      62.3 |        61.1 |    2.5 |    60.2–69.2 |        **1.9** |     1.18× |
| `rattle_o3_wp`         |      63.2 |        62.7 |    1.8 |    61.7–67.6 |        **1.9** |     1.21× |
| `bun` (1.2.18)         |     201.8 |       201.9 |    8.9 |  181.3–215.6 |           51.9 |     3.88× |
| `node` (v24.22.3)      |     231.3 |       225.7 |   25.9 |  202.1–306.3 |           71.7 |     4.34× |

### `parser` (byte-level RPN parser/evaluator, 500k expressions)

| Variant                | Mean (ms) | Median (ms) | σ (ms) | Min–Max (ms) | Peak RSS (MiB) | vs proved |
| ---------------------- | --------: | ----------: | -----: | -----------: | -------------: | --------: |
| `rs`                   |      56.7 |    **55.1** |    7.1 |    50.4–76.9 |           11.3 |     0.57× |
| `c_native`             |      63.9 |        62.6 |    4.2 |    57.2–72.0 |           10.6 |     0.65× |
| `rattle_o3`            |      67.7 |        68.0 |    3.6 |    61.1–72.6 |        **9.2** |     0.70× |
| `rs_native`            |      69.4 |        69.5 |    5.7 |    59.2–81.0 |           11.3 |     0.72× |
| `c`                    |      74.9 |        73.9 |    2.8 |    71.2–79.8 |           10.6 |     0.76× |
| `rattle_o3_wp`         |      94.1 |        94.2 |    1.8 |    91.7–98.0 |        **9.2** |     0.97× |
| **`rattle_proved_o3`** |      97.1 |    **97.0** |    1.5 |    93.3–99.9 |        **9.2** | **1.00×** |
| `node` (v24.22.3)      |     503.0 |       509.9 |   30.9 |  423.6–538.4 |           82.3 |     5.26× |
| `bun` (1.2.18)         |     645.8 |       634.5 |   84.6 |  548.6–835.9 |           89.7 |     6.54× |

> **Note on `rattle_o3` vs `rattle_proved_o3`:** A 10-run re-check confirmed the split is real (`parser`: `74.7 ms` vs `89.6 ms`; `sort`: `58.1 ms` vs `50.8 ms`) even though both produce the exact same `.text` byte count (`108,945` B on `parser`, `107,633` B on `sort`), differing only in section/`.bss` layout and alignment.

## 4. Binary size & compile time

### Binary sizes (bytes) and linkage

| Benchmark  | C `-O3` (raw / stripped) | Rust `-O3` (raw / stripped) | Rattle proved `-O3` (raw / stripped) | Rattle linkage         |
| ---------- | -----------------------: | --------------------------: | -----------------------------------: | ---------------------- |
| `loop_sum` |          15,960 / 14,464 |         4,536,528 / 336,904 |                  **86,872 / 76,040** | static-PIE (zero libc) |
| `checksum` |          16,096 / 14,464 |         4,538,256 / 338,584 |                **136,272 / 121,256** | static-PIE (zero libc) |
| `sort`     |          16,232 / 14,464 |         4,541,544 / 340,784 |                **136,624 / 122,360** | static-PIE (zero libc) |
| `parser`   |          16,096 / 14,464 |         4,539,384 / 339,712 |                **136,272 / 121,256** | static-PIE (zero libc) |

- Stripped Rattle binaries are **2.8×–4.4× smaller than dynamically linked Rust** (**33×–52× smaller unstripped**) and carry **no libc dependency**.
- Virtual `.bss` note: `size` reports a **256 MiB** virtual `.bss` reservation (`--table-space` default for generic runtime tables), though untouched pages cost zero physical RAM — actual peak RSS was consistently **lower than both C and Rust** (`1.6–9.2 MiB` vs C `1.7–10.6 MiB` and Rust `2.3–11.3 MiB`).

### Compile times (seconds, cold single-file except Bazel proved)

| Benchmark  | `gcc -O3` | `rustc -O3` | `rattle --unproved -O3` | `rattle --unproved -O3 --whole-program` | Bazel `rattle` proved `-O3` (warm) |
| ---------- | --------: | ----------: | ----------------------: | --------------------------------------: | ---------------------------------: |
| `loop_sum` | 0.06–0.07 |   0.11–0.12 |               0.12–0.16 |                               0.18–0.19 |                          3.89–4.78 |
| `checksum` | 0.08–0.10 |   0.16–0.19 |               0.20–0.24 |                               0.19–0.23 |                          3.89–5.08 |
| `sort`     | 0.11–0.13 |   0.21–0.25 |               0.24–0.26 |                               0.23–0.24 |                          3.17–4.22 |
| `parser`   | 0.13–0.15 |   0.24–0.27 |               0.18–0.22 |                               0.17–0.21 |                          3.51–3.65 |

- Compiler RSS: C `26–34 MB`, Rattle `--unproved -O3` `78–102 MB`, Rust `95–112 MB`.
- On small programs, `rattle --unproved -O3` matches `rustc -O3` (it is **not** 10× faster than Rust here, and required the 63s stdlib `.rti` prebuild). Warm proved builds via Bazel take **3.2–5.1 s** after the **11m 20s** cold logic+stdlib verification.

## 5. What Rattle proves that Rust, C, assembly & TS do not

- **Memory safety / UB freedom without runtime checks (in pure Rattle)**, or with Rust-like panic semantics in `#![dialect(Rust)]`, verified at the MIR level and carried by the backend's refinement theorem down to the **x86-64 ELF bytes** against `x86-model`.
- **Functional correctness contracts** (`requires` / `ensures` written in AnTT), **panic-freedom** (`#[never_panics]`), **termination** (`#[total]`), and **syscall/IO specifications** (`always io`), checked statically before emitting a binary.
- **Verified `unsafe` and inline assembly** (`asm fn` is proved against its contract; Rust/C trust `unsafe` and inline asm).
- **Important caveats** (per `rattle/docs/THREAT_MODEL.md`):
  - The surface-language **frontend** (source → MIR) is trusted, and the `rattle` executable itself is unverified (links AnTT + musl).
  - Stack/heap overflows can still abort verified programs; timing/memory/side-channel properties are not proved.
  - Known soundness holes exist in AnTT and Rattle (e.g. stale caches, custom axioms); **no security audit**; explicitly **"Research preview. Not maintained."**
  - Calling a Rattle `.so` from Bun/Node/Rust requires `proved = False`, which **forfeits all guarantees**.

### False `ensures` verification test (vs Solana `rattle-svm` in `jhzawq`)

The earlier Solana spike (`jhzawq`) showed third-party `rattle-svm v0.3.0` silently accepted `ensures { 1 == 2 }` with exit 0. On the **official** x86-64 compiler (with `pub from Rattle.core.specs.Lemmas.Auto use auto as default_tactic` in [`false_ensures/proofs/Lib.antt`](rattle-x86-benchmarks/false_ensures/proofs/Lib.antt)):

- **True control** (`#[total] pub fn always_zero() -> u8 ensures { result ≡ 0 } { 0 }`): **exit `0`**, theorem + verdict passed in `7.39s`.
- **False postcondition** (`#[total] pub fn always_zero() -> u8 ensures { result ≡ 42 } { 0 }`): **exit `1`**, rejected in `2.93s` with:
  ```text
  error: `always_zero` has goals that its tactic doesn't prove
   --> false_ensures/src/main.rt:2:1
    |
  2 | pub fn always_zero() -> u8
    | ^
        this-call : ThisCall
      goal returns, line 5 : ⟦result ≡ 42⟧ where result = 0
        -- change the statement, or bring in a hypothesis that makes it hold — `grind_qf`: the goal does not follow.
  ```
- Without `proofs/Lib.antt`, the compiler also **fails closed** (exit `1`: `has goals that proofs/ doesn't answer`) even on the true contract.

## 6. Bottom line for Harness

1. **Speed:** Rattle's verified `-O3` backend is **genuinely competitive with GCC `-O3`, hand-written scalar x86-64 assembly, and Rust `-O3`** — fastest on `checksum` (`95.3 ms`), tied for fastest on `sort` (`52.0 ms`), matching C/asm on `loop_sum` (`239.7 ms`, though Rust/LLVM's algebraic LCG rewrite hit `137.7–154.4 ms`), and ~1.3×–1.8× slower than C/Rust on `parser` (`97.0 ms`, `68.0 ms` unproved). It is **3.2×–9.0× faster** than Node/Bun, with **1.6–9.2 MiB RSS** (lower than C, Rust, Bun, and Node on every benchmark).
2. **Real verification:** Unlike `rattle-svm`, the official compiler genuinely checks and rejects false `ensures` contracts and ships static-PIE zero-libc binaries 3×–4× smaller (stripped) than Rust.
3. **Should Harness use it?** **No.** It took **6h 22m** to bootstrap on `dcnuc3`, only targets x86-64 Linux (no macOS / Apple Silicon), is explicitly unmaintained/unaudited, compiles no faster than `rustc -O3`, and drops all proofs across the FFI boundary (`proved = False`) where Bun/Node would call it. Use **TypeScript** by default and **Rust (or C intrinsics)** for measured hot paths.

## Reproducing

Source files live in [`docs/spikes/rattle-x86-benchmarks/`](rattle-x86-benchmarks/). On `dcnuc3`, the bootstrapped compiler is in `/home/harness/rattle-spike/rattle/rattle/build/rattle`, and benchmark scripts/JSON outputs are in `/home/harness/rattle-spike/bench/`.

```sh
# Baselines
gcc -O3 docs/spikes/rattle-x86-benchmarks/loop_sum/main.c -o loop_sum_c
gcc -O3 docs/spikes/rattle-x86-benchmarks/loop_sum/main_asm.c docs/spikes/rattle-x86-benchmarks/loop_sum/loop_asm.S -o loop_sum_asm
rustc -C opt-level=3 docs/spikes/rattle-x86-benchmarks/loop_sum/main.rs -o loop_sum_rs
bun run docs/spikes/rattle-x86-benchmarks/loop_sum/main.ts
node docs/spikes/rattle-x86-benchmarks/loop_sum/main.ts

# Rattle (requires bootstrapped build/rattle and bazel-built stdlib .rti files)
build/rattle build --unproved -O3 --crate-name loop_sum --output loop_sum_rattle_o3 \
  --library-crates core,os,access,heap,global,alloc,std \
  $(for c in core os access heap global alloc std; do echo "$c=bazel-bin/library/$c/$c.rti"; done) \
  loop_sum=docs/spikes/rattle-x86-benchmarks/loop_sum/main.rt,core,std
```
