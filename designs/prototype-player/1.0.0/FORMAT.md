# Conversation format

Plain JSON, so any tool can read it. A page declares one conversation or a list. `TimelinePlayer.validate(conversation)` returns a list of problems (empty is good); the player also logs them as warnings.

```json
{
  "id": "reminder", "title": "Medication reminder", "summary": "A short 8:30 call",
  "startLabel": "08:30, reminder call",
  "speakers": { "app": {"name": "Nudge", "color": "#1d624b"}, "her": {"name": "Margaret", "side": "right"} },
  "start": "ring",
  "segments": {
    "ring": {
      "steps": [
        {"text": "Nudge calls", "state": "ringing", "dur": 2, "set": {"pill": "Calling"}},
        {"who": "app", "text": "Have you taken your pill?", "state": "talking"}
      ],
      "choice": {"prompt": "Has she taken it?", "options": [
        {"id": "yes", "label": "Yes, already", "hint": "Marked as done", "to": "done"},
        {"id": "no", "label": "Not yet", "to": "wait"}
      ]}
    },
    "wait": {"steps": [{"who": "her", "text": "Not yet. There, done."}], "next": "done"},
    "done": {"steps": [{"text": "Call ended", "state": "ended"}], "end": {"label": "Taken", "tone": "good", "note": "Ticked off for today."}}
  }
}
```

## Segment

A run of steps, finished by exactly one of:

- `choice`: the player stops and asks. `prompt` is a question; each option needs `id`, `label` (the situation: "No answer", "Asks to reschedule") and `to`; `hint` is optional.
- `next`: carries on in another segment. Use it to join branches again.
- `end`: the outcome. `label`, `tone` (`good`, `warn`, `bad`, `plain`) and an optional `note`.

Segments may be shared by several branches, but must not loop.

## Step

| Field | Meaning |
|---|---|
| `text` | Required. The line, or what happens |
| `who` | A speaker id. Left out, it is an event, shown small and centred |
| `action` | `true` for something the user does, such as a tap |
| `sub` | Second line, such as a translation |
| `state` | Screen state id for the host. Stays until changed. The first step needs one |
| `dur` | Seconds (the audio length if you have it). Left out, it is guessed from the number of words |
| `set` | Values merged into `ctx.data` from here on. Scrubbing back undoes them. Lists are replaced, not merged |
| `overlays` | Everything on top of the screen now: ids, or objects with `id` and your own fields. Stays until changed; `[]` clears |
| `at`, `hold` | Video track, below |

## Video track

Add `"media": {"kind": "mock", "duration": 24}` to the conversation. There are two clocks: the timeline, which only moves forward, and the video.

- `at`: the video time, in seconds, when this step starts. With no `dur`, the step lasts until the next step's `at`.
- `at` earlier than now jumps the video back ("the line plays again"). Later jumps ahead.
- `hold: true`: the video is paused during this step, while the timeline goes on (a learner reads a card).
- An overlay may carry `from` and `to`, in seconds from the start of its step, to appear partway through a line.

Read `ctx.media.time` and `ctx.media.hold`. Draw a mock video from `ctx.media.time`, or pass a real one as `video`.

## Writing good ones

- Three or four conversations, two to four choices per decision, and at most three decisions deep. Keep a path under about 70 seconds.
- Include the awkward paths: no answer, says no, confused, asks something the app must not answer.
- Made-up people, reserved phone numbers (555-01xx), no real messages.
