# Private factory exit 101 diagnostic

This diagnostic is off by default. For one authorized factory plan invocation, prefix the existing command with `HARNESS_FACTORY_EXIT101_DIAGNOSTIC=1` in the same shell command. Only the exact value `1` enables capture. Keep it out of shell profiles, environment files, project settings and services. The switch does not authorize a run or a retry.

The factory observes the CLI execution's bounded stderr pipe. Login probes, successful calls and other exit codes produce no diagnostic file. The existing 8 MiB combined output limit still applies. An exit of 101 remains terminal, including when the CLI reports an unavailable model.

## Finding and handling the evidence

On success the sanitized error includes `private stderr SHA-256` followed by the digest of the original bytes. On the machine and account that ran the command, match that digest to the file under the physical system temporary directory.

- On macOS use `/private/tmp/harness-factory-exit101-<random>/<digest>.stderr`.
- On other supported POSIX hosts the prefix is `/tmp/`.

Every capture has a fresh owner-only directory (0700) and an exclusively created regular file (0600). The destination ignores the project, working image directory and environment-supplied temp paths. Unsafe destinations and write failures produce `private diagnostic unavailable` without a file reference. Do not retry automatically.

Treat the file as sensitive. The CLI may echo prompt data or credentials. Verify the SHA-256 locally and inspect only with an authorized private, non-logging workflow. Never print the stream, attach it, include it in Git, send it to a model or copy it to receipts, Tracker or shared evidence. Delete the matching file and its empty directory after diagnosis. Temporary storage can be cleared by the operating system.
