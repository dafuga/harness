# Timeline player

Plays a made-up conversation, call or video session over time, with branches, and tells your prototype which screen to show at each moment. Two files, no framework, no network, mock data only.

| File | What it is |
|---|---|
| `timeline-player.js`, `timeline-player.css` | The player. Inline both into a prototype. Do not fork them: fix them here and rebuild. |
| `FORMAT.md` | How to write a conversation |
| `SPEC.md` | Proposal for Harness: the "temporal design" artifact type |

## Harness integration

`harness design prototype --new "Agent chat about a blocked build" --out sample` creates a self-contained review. Use `--from sample/prototype.json "Add a reminder call"` to extend it. The page plan includes `Timeline`. To plan again use `harness plan prototype sample/prototype.json <page-id>`.

The generated subset supports up to four scenarios per page. Each has an opening, one decision with two to four branches and one outcome per branch. The player format supports deeper graphs. The host converts the reviewed steps into the embedded JSON described in FORMAT.md. Video uses a simulated clock. No real media or messages are needed.

The CLI loads the player from this version directory when rendering. Keep released player files intact. Add a new version directory and update the host and plan together when upgrading.

Run `bun x vitest run test/prototype-temporal.test.ts test/commands/planning-collaboration/prototype-temporal.e2e.test.ts` for factory and browser coverage.

## Use it

```html
<style>/* timeline-player.css */</style>
<div id="player"></div>
<script type="application/json" data-temporal-design="my-app">[ ...conversations... ]</script>
<script>/* timeline-player.js */</script>
<script>
const stage = document.createElement('div');
const player = TimelinePlayer.mount(document.getElementById('player'), TimelinePlayer.read('my-app'), {
  stage,                                              // your screen; the player places it and sizes it
  keys: 'page',                                       // shortcuts work anywhere on the page
  onState(stateId, step, ctx) { stage.innerHTML = draw(stateId, ctx); },
  onOverlays(list, ctx) { /* cards and popups now visible */ },
  onTime(t, ctx) { /* every frame: timers, mock video, sound waves */ }
});
</script>
```

**The one rule:** draw from `ctx` only. People scrub, step back and switch branches, so never build up your own state as steps go by. Put values that change in a step's `set`, and read them from `ctx.data`.

## Options

| Option | Meaning |
|---|---|
| `stage` | Your element. Left out, you get the transcript, paths and controls only |
| `onState(stateId, step, ctx)` | Each time the step, path or status changes |
| `onOverlays(list, ctx)` | When the step or the visible overlays change |
| `onTime(seconds, ctx)` | Every frame while playing, and after every jump |
| `onChoice(option, choice)`, `onEnd(end, ctx)`, `onLoad(conversation)` | Branch picked, path finished, another conversation opened |
| `video` | A real `<video>`; the player plays, pauses, seeks and sets its speed |
| `start`, `speed`, `autoplay`, `tab`, `labels`, `keys` | Opening conversation id, speed, play at once, `transcript` or `paths`, `{transcript, paths}` names, `'page'` for page-wide shortcuts |

`ctx` holds: `conversation, step, index, state, stateTime, time, total, progress, overlays, data, status, playing, speed, path, choice, end, media`. `status` is `paused`, `playing`, `choosing` or `ended`. `stateTime` is seconds since this state began (a call timer). `media` is `{time, hold, playing, duration}`.

## Methods

`play() pause() toggle() step(1 or -1) seek(seconds) pick(optionId) reopen(decisionNumber) goto([optionIds]) speed(n) load(id) tab(name) context() getState() setState(s) destroy()`

If your app redraws its page with `innerHTML`, call `getState()` then `destroy()`, and after the redraw mount again and `setState()`. Nudge's `stage.js` does this.

## Look

Set these on the player element: `--tlp-accent --tlp-on-accent --tlp-soft --tlp-bg --tlp-ink --tlp-mute --tlp-line --tlp-radius --tlp-height`. Dark follows CSS `color-scheme`. Wide shows stage, transcript and paths; medium puts the last two in tabs; phone stacks everything. Widths are the player's own, so it works inside a framed phone.

Keys: Space or K play, Left and Right step, Home start, 1 to 9 pick an answer, `<` and `>` speed.
