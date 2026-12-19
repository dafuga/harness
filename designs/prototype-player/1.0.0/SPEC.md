# Temporal design: an artifact type for Harness

Status: proposal, 20 Dec 2026. Working reference: this folder, version 1.0.0. First use: the Nudge prototype's Sample calls page.

## What it is

A page design shows what a screen looks like. A temporal design shows how it changes: a conversation, call or video session that plays over time, with the branches a user can take. People review it by playing it, not by reading a flow chart.

## The artifact

A temporal design has three parts:

1. **Timelines**: JSON in the format in `FORMAT.md`. This is the source of truth.
2. **Screens**: one drawing per state id and per overlay id, as a pure function of the player's context.
3. **Player**: the shared module, pinned by version. Never copied and changed per app.

## How a prototype declares timelines

```html
<script type="application/json" data-temporal-design="nudge-calls">[ {conversation}, ... ]</script>
```

One tag per set, with a name unique on the page. The content is pure JSON with `<` written as `\u003c`. Harness can therefore extract, check and compare timelines without running the page.

## Host API

`TimelinePlayer.mount(element, conversations, {stage, onState(stateId, step, ctx), onOverlays, onTime, video})` returns the controls. Full list in `README.md`. The host draws from `ctx` alone; that is what makes scrubbing and branch changes safe.

## What Harness would add

| Step | Behaviour |
|---|---|
| Check | Run `validate` on every declared timeline. Fail on loops, missing segments or speakers, unreachable segments, and a missing first state |
| Coverage | List every state and overlay id used. Fail if a screen has no drawing for one |
| Preview | Play any path by link: design name, conversation id, option ids, time |
| Pictures | Walk every path and take one screenshot per state for review and for later comparison |
| Compare | Between two versions, show added, removed and reworded steps per path, not a text diff |
| Parts | Each state and overlay id maps to a component in the build; each choice maps to a case the app must handle |
| Tests | Each path becomes a test: replay the user's side, and check that the states come in the declared order. Match spoken wording by meaning, not letter by letter |

## Suggested contract

`kind: temporal-design`, `name`, `playerVersion`, `conversations[]`, and the derived `states[]`, `overlays[]`, `paths[]`. A change to the format that breaks old files raises the major version, and Harness keeps the older player for approved designs.

## Open questions

- Should approved paths be required tests, or only suggestions to the build session?
- Where is real audio kept, if a design ever uses it? Version 1 has lengths only.
- Should viewers be able to comment on a step (path plus time), not only on a place on the page?

## Not in version 1

Loops, free-text user input, real audio, and two things happening at once on separate tracks (overlays cover most of that need).
