# Factory subscription transport and private exit 101 diagnostics

Every factory subscription request uses `codex exec --json --output-last-message` after the existing ChatGPT login check. The factory makes a single exec attempt using the selected model, prompt, images and output schema. An unavailable Luna request fails without a Terra retry. Explicit Terra requests still use Terra.

Ordinary runs keep both bounded streams in memory and use a fresh 0600 final-message file in a 0700 directory outside the project. Acceptance requires a direct zero exit, EOF on both streams, agreement with the bounded adapter, the original private inode and successful output validation. The combined pipe limit and the separate final-message read limit are each 8 MiB. JSONL events never supply the answer.

Success and failure both trigger cleanup of the original file and directory. If unlink fails, the factory attempts to clear the original file through its verified descriptor. It refuses to follow or delete replacements. An otherwise successful call fails if cleanup cannot be verified. Ordinary errors include only bounded classifications, exit or signal information and counts.

## Optional stderr capture

Persistent diagnostics are off by default. For the single plan diagnostic authorized by Chief of Staff (CoS), prefix the existing command in the same shell invocation with `HARNESS_FACTORY_EXIT101_DIAGNOSTIC=1 RUST_BACKTRACE=1`. Keep both switches out of profiles, environment files, project settings and services. The switches grant no permission to run or retry.

Only the exact value `1` on both parent switches forwards the backtrace request to the factory's `codex exec` child. The login probe receives neither switch. The diagnostic switch alone still enables private capture without requesting a backtrace. Backtrace alone enables neither feature. The shared child environment stays unchanged.

The existing 8 MiB combined output limit still applies. In this two-switch mode, login probes, successful calls and other exit codes produce no diagnostic file. Exit 101 remains terminal, including when the CLI reports an unavailable model.

## Structured diagnostics for a separately authorized run

Set all three switches together for that invocation only, using `HARNESS_FACTORY_EXIT101_DIAGNOSTIC=1 RUST_BACKTRACE=1 HARNESS_FACTORY_EXIT101_JSON=1`. Every value must be exactly `1`. Only this combination retains both streams and the nonempty original final message. The JSON switch controls retention. It does not change the command or authorize another attempt.

On success and failure, this mode retains the raw stdout JSONL and stderr in a fresh private directory as `<digest>.stdout.jsonl` and `<digest>.stderr`. The two streams share the existing 8 MiB limit. `stdoutBytes` counts captured stdout bytes. Exact capture requires both pipe EOFs, agreement with the adapter and verified readback of both files. A forced cutoff can leave partial streams. Other processes can inherit the pipes, so the direct exit status alone cannot identify who wrote the bytes.

The CLI writes the final message to a separate, exclusively created `harness-factory-answer-<random>/last-message` under the same physical system temporary root. The directory is 0700 and the original file is 0600. The factory keeps nonempty messages there even on failure or invalid output. It removes only verified empty placeholders and leaves changed paths untouched. It reads the original descriptor only after direct exit zero and exact capture. A missing, replaced, linked, non-private, empty, oversized (over 8 MiB) or invalid UTF-8 message fails closed. Only the final message goes through the usual output validation. The JSONL stream is never an answer.

Keep all three private outputs locally after diagnosis until CoS explicitly authorizes disposal. No private paths or raw streams belong in shared evidence. Successful calls return the usual validated result without diagnostic metadata.

## Interpreting the sanitized error

- `child=codex-exec` and `pid` identify the direct CLI child. Its exit event supplies `exit` and `signal`. A signal termination has no numeric exit code. This evidence does not identify a descendant of a launcher or establish a panic.
- `backtrace=enabled` means the factory passed the request to that child. It does not establish that a backtrace was emitted.
- `pipeBytes` counts raw stderr bytes observed. `capture=exact` requires end-of-stream, agreement with the bounded adapter and a byte-for-byte match when reading back the private file through the same descriptor. `capture=possibly-truncated` indicates incomplete pipe evidence. Treat that file as potentially partial.
- `capture=unavailable` means there is no verified file reference. Do not retry automatically.

## Finding and handling the evidence

On successful storage the sanitized error includes `private stderr SHA-256` followed by the digest of the saved bytes. On the machine and account that ran the command, match that digest to the file under the physical system temporary directory.

- On macOS use `/private/tmp/harness-factory-exit101-<random>/<digest>.stderr`.
- On other supported POSIX hosts the prefix is `/tmp/`.

Every capture has a fresh owner-only directory (0700) and an exclusively created regular file (0600). The destination ignores the project, working image directory and environment-supplied temp paths.

Treat the file as sensitive. The CLI may echo prompt data or credentials. Verify the SHA-256 locally and inspect only with an authorized private, non-logging workflow. Never print the stream, attach it, include it in Git, send it to a model or copy it to receipts, Tracker or shared evidence.

For stderr-only capture, keep the private file until CoS confirms diagnosis. Only then delete the matching file and its empty directory. Temporary storage can be cleared by the operating system.
