# Private factory exit 101 diagnostic

Capture is off by default. For the single plan diagnostic authorized by Chief of Staff (CoS), prefix the existing command in the same shell invocation with `HARNESS_FACTORY_EXIT101_DIAGNOSTIC=1 RUST_BACKTRACE=1`. Keep both switches out of profiles, environment files, project settings and services. The switches grant no permission to run or retry.

Only the exact value `1` on both parent switches forwards the backtrace request to the factory's `codex exec` child. The login probe receives neither switch. The diagnostic switch alone still enables private capture without requesting a backtrace. Backtrace alone enables neither feature. The shared child environment stays unchanged.

The existing 8 MiB combined output limit still applies. Login probes, successful calls and other exit codes produce no diagnostic file. Exit 101 remains terminal, including when the CLI reports an unavailable model.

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

Keep the private file until CoS confirms diagnosis. Only then delete the matching file and its empty directory. Temporary storage can be cleared by the operating system.
