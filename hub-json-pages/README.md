# Hub pages from JSON: before pictures (tracker 5cptzp) - WIP, paused

Base commit 858b38e2b09dd2d5cb5c053c4de6a71fc328a544. Mock data only.
Missing: `settings-push` at both sizes (the final run was stopped by the pause).
Pictures come from two runs of that commit; earlier runs matched pixel for pixel outside states whose script changed.

Copy this folder to `~/hub-json-pages` first. Then, from a clean Harness checkout:

1. Finish BEFORE (base commit): `~/hub-json-pages/capture/run-pictures.sh before "settings-push"`
2. AFTER (converted commit): `~/hub-json-pages/capture/run-pictures.sh after`
3. Compare: `bun ~/hub-json-pages/capture/compare.ts ~/hub-json-pages/before ~/hub-json-pages/after`

The runner builds the Hub, takes /tmp/hub-heavy.lock, and removes its temporary spec. `SKIP_BUILD=1` reuses a build of the SAME commit.
Use the built Hub: the dev server failed to load the page module here.
A converted page takes its first data from the server, so its entry in the spec needs `jsonPage(...)`, as quiethours does.
On desktop, Home "Choose" opens its dialog below the page. That is today's behaviour, not a capture fault.
