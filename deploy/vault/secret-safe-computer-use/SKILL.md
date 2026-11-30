---
name: secret-safe-computer-use
description: Use before any browser, desktop, CLI, or API action that could create, reveal, copy, download, or otherwise expose a credential.
---

## Secret-safe computer use

STOP before clicking or running anything that creates or reveals a secret (API keys, OAuth secrets, tokens, recovery codes, passwords, Show/Reveal/Copy/Download JSON). Confirm project, environment, scope, and destination first.
Use a reviewed CLI/API script to pipe credentials directly to the approved secret store, or the Credential Vault's script-only runner in a disposable browser; flag a blocker if neither is ready.
Never screenshot, OCR, log, echo, paste, or return a secret in chat, tool output, clipboard, args, or artifacts. If exposed, stop, close the view, flag the item with only credential type and location, and rotate via the approved path.
