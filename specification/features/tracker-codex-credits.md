# Codex credits allowance

Past the Codex weekly or session limit the launcher refuses every Codex start and stops running
Codex sessions. An allowance lets one named model keep using prepaid credits for a limited time.

```sh
tracker autolaunch allow-credits codex --model gpt-6.1-terra --until <ISO with offset> --floor <credits>
tracker autolaunch allow-credits codex off
```

## Rules

- Only the named model starts or keeps running past the limit. Every other Codex model stays
  refused.
- The balance must be known (a reading under 15 minutes old) and at or above the floor. Otherwise
  nothing is spent: launches are held and a running session is handed off.
- Chief of Staff is alerted once per allowance when the balance falls under the floor. Expected
  balance drops raise no alert while the allowance covers them.
- The allowance ends at `--until`.
- Run on the hub, it reaches every computer, together with the hub's balance and limit reading, so
  all computers must share one Codex account. Run elsewhere, it applies to that computer only.
- It does not change model choice. A provider preference still replaces a Codex model unless that
  model was named on the item after the preference began.

`tracker autolaunch status` shows `codex_credits`: the allowance, the current balance, when it was
read and whether it covers launches now.

## Proof

`test/services/projects-sessions/tracker-codex-credits.test.ts` runs in mock mode: a synthetic
launcher reads a local rate-limit file under a temporary home. Nothing calls Codex.
