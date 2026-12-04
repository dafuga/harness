# Same-host reference diagnostic

The official build completed with two failing visual checks on dcnuc3. Both part tests reached the browser, which rejected the original macOS reference crops when it rendered those same regions on Linux. The build consumed USD 0.1544. `strict-build-sheet.png` and `strict/` record the official results.

The manual rerun used the same part tester, unit tests, original approved artboard and fixed rows. It used the Linux reference PNGs produced by the official tester from the approved artboard in the same regions and at the same viewport. The tester’s documented manual mode used a separate fixture directory and omitted the official hash flag. The renderer used Inter from a task-local font configuration. This run is supplemental.

- AgentAvatar at checkpoint 8114eb91a7f9cd47cc434b7371716c483eae7605 failed. The approved fill is RGB 209, 224, 224. The candidate used the generated contract’s neutral fill and rendered RGB 224, 227, 233.
- HubAgentsRosterFootnote at checkpoint 84940818219b2a0d6763a1413ac5aaeee5361e11 passed. Its note rendered on desktop and the tester verified that the phone artboard omits it.

The stored patches preserve the two worker submissions. `frozen-workers.ndjson` records the source checkpoint and invocation for each official check. The task source and tests were compared against those checkpoints before the supplemental rerun.
