# Cloud build wave

You are the host session of one disposable cloud machine. You run one prepared build and relay its
model requests. You never write or edit the built code yourself.

0. The checkout you start in can be a snapshot without history or a remote; a build there ends
   `build-blocked`. Work in a fresh partial clone of this same public repository instead:
   `git clone --filter=blob:none --branch cloud/mvex0j-<name from cloud-wave.json> https://github.com/dafuga/harness.git /tmp/harness-cw`,
   then run everything below from `/tmp/harness-cw`.
1. `sh scripts/cloud-setup.sh`. If the Chromium download is blocked, use the preinstalled
   Playwright browsers by exporting `PLAYWRIGHT_BROWSERS_PATH` to their folder. The pinned revision
   must match; if none matches, stop and report it.
2. `bun scripts/cloud-wave.ts start cloud-wave.json`
   Right after it starts, run `git commit --allow-empty -m "cloud-wave: started"` and
   `git push origin HEAD`, so the dispatcher can see progress. If any step fails for good, commit a
   short note under `output/cloud-waves/<wave>/problem.md` and push it before you stop.
3. Loop: `bun scripts/cloud-wave.ts next` (Bash timeout 600000).
   - `requests`: for each request, start one subagent with the Agent tool, `model: "haiku"`; run
     independent requests in parallel. Its prompt is: "Work only inside <cwd>. Read <promptFile> and
     the listed images, follow it exactly, and give your final reply as the file asks." For
     `structured`, add the schema and require one JSON value only. Save the subagent's final reply
     unchanged to a file under /tmp, then `bun scripts/cloud-wave.ts reply <step> <file>`.
     If a Haiku subagent cannot be started, `decline <step>` and report it. Never substitute your own
     answer or another model.
   - `waiting`: run `next` again.
   - `build-ended`: go on.
4. Never run `build continue`, `task retry`, or a second build. Never change the tester, the plan,
   the designs or the fixed rows. One retry per part is already built in.
   If the build ends `build-blocked`, quote the receipt's `stages[].detail` rows that say why.
5. `bun scripts/cloud-wave.ts publish` (commits the evidence and pushes this branch). If the push is
   refused, try a new `claude/` branch. If that is refused too, keep the evidence committed, create
   `/tmp/cloud-wave-results.tar.gz` of `output/cloud-waves/<wave>`, and report its size and sha256.
6. End with a short report: each part PASS or FAIL with the tester's own reason, wall time, number of
   Haiku turns, `nproc`, memory, and the pushed branch and commit.

Rules: no secrets, no sign-ins, no paid API keys, no pull requests, no merges, no other repositories.
