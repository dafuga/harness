# Feature: Tracker Gemini Launch

## Overview

Tracker can run Gemini models through Google's Antigravity CLI in a native managed session. This uses the local account's Google AI subscription, with credit overages disabled.

## Acceptance Criteria

- `tracker launch <item> --model gemini-4-neon-xhigh` starts one headless `agy` tmux session on a configured host, with the named effort and the normal attempt worktree, brief and run receipt. The equivalent `gemini-4-neon:xhigh` form also works.
- A host with Antigravity configured starts eligible simple work on Gemini. When Claude and Codex are both low, other eligible work can also use Gemini. The route starts with Hydrogen Low, climbs effort after real failures, then moves to Neon Low. Carbon belongs to hard-task escalation. Explicit pins remain pinned. A BuildFlexity preproduction or production deployment cannot enter the Gemini lane, including when Gemini is explicitly named.
- An exhausted Antigravity quota holds new Gemini launches. The quota cards shared by Hub web, Mac, and iPhone render the five-hour and weekly remaining usage and reset times for Gemini and for the Claude/GPT group. Google One shares the plan's usage limits across the family group.
- The native launcher fixture injects a local fake `agy`, has no provider account or network route, and exercises the same command and receipt path at zero model cost. Update the fixture when supported `agy` arguments or quota messages change.
- The live comparison runs one small Harness task per provider under existing subscriptions with overages disabled, a maximum of $0 in additional charges, and an estimated two to five minutes per run. Compare the same acceptance checks, elapsed time and available usage observations. Verify installation and account access per host.

## Sources

- [Antigravity CLI flags and settings](https://antigravity.google/docs/cli/reference)
- [Subscription quota and overages](https://antigravity.google/docs/plans)
- [Google One family sharing](https://support.google.com/googleone/answer/9004015?hl=en)
