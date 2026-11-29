---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Feature: Game studio (theme, characters, checkpoints, build)

Design only. Screens are in `designs/game-studio/` (15 artboards, light and dark). Nothing here is built yet.

## Overview

You make a 2D or 3D game by saying what must be in it. You set the theme, create each character on its own, and list the checkpoints: the moments the game must contain, in order. The AI then builds the game and has to prove every checkpoint. It can never edit a checkpoint; when it gets stuck, it asks you.

The studio replaces the current Game Views screen (Preview, Checkpoints, Mechanics) with four tabs: Theme, Characters, Checkpoints, Build. 2D and 3D games use the same four tabs.

## Screens

| Artboard                                | What it shows                                                                                        |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `NewGame`                               | Dialog: name, pitch, 2D or 3D, camera.                                                               |
| `Theme2d`, `Theme3d`                    | World, art style, colours, mood, sound, and a sample scene. 3D swaps the styles and adds lighting.   |
| `Characters`, `CharactersPhone`         | One compact card per character. No forms in the list.                                                |
| `CharacterDetail`                       | Side panel for one character: picture, name, role, look, behaviour, abilities.                       |
| `Checkpoints`, `CheckpointsPhone`       | The path: numbered checkpoints in order, with "In any order" and "One of these endings" groups.      |
| `CheckpointEdit`, `CheckpointEditPhone` | One checkpoint: what happens, who is in it, comes after, met when, then, and how the AI proves it.   |
| `BuildReady`                            | Before a build: what is ready, the time and cost estimate, how the build works.                      |
| `BuildRunning`, `BuildRunningPhone`     | Live build: pass or fail per checkpoint, the bot playing, the rules being checked. Phone shows MOCK. |
| `BuildNeedsYou`                         | The AI could not pass a checkpoint and asks, with options in a grid.                                 |
| `BuildPassed`                           | Every checkpoint passed, each with a saved proof. Play game.                                         |

## Checkpoints

A checkpoint is written in plain words and has five parts.

- **What happens.** One or two sentences. The AI builds from this.
- **Who is in it** and **Comes after.** Characters by name; earlier checkpoints that must be done first.
- **Met when.** Rules built as sentences from three pickers, for example "Mira · is holding · Lighthouse key". All of them must be true.
- **Then.** What changes in the game, for example "Lighthouse door · opens and stays open".
- **How the AI proves it.** One of: bot playthrough (recommended), rule check, picture match, or "I check it myself". "Can't be skipped" adds a second test where the bot tries to get further without this checkpoint and must fail.

The path view is the default. It is one ordered list, so it reads the same on a phone. The existing node graph stays as a second view (Path / Graph) for large games. "Suggest from pitch" drafts checkpoints from the pitch for you to edit.

## Build rules

- Checkpoints are locked while a build runs. The AI cannot edit, weaken or remove one.
- The AI builds each checkpoint in order and proves it before moving on. Each proof saves a clip, the rule results and the number of tries.
- After 3 failed tries on one checkpoint the build pauses and asks. Answers are a grid of options with one recommendation; "Other" opens a dialog; "Open chat" opens the chat overlay.
- The Build tab always shows time so far and model cost so far.

## How it maps to the existing engine

- `game.json` keeps checkpoints as they are: `title`, `description` (What happens), `requires` (Comes after), `conditions` (Met when), `actions` (Then), `image` (Reference picture).
- New on a checkpoint: `characters` and `proof` (kind and whether it can't be skipped). "One of" groups need an any/all flag on `requires`.
- New on the game: `theme` (world, art style, colours, mood, sound, lighting, reference pictures) and `characters` (name, role, look, behaviour, abilities, picture).
- New: a build run record per checkpoint (status, tries, proof files, any question asked).
- Levels and mechanics are written by the AI during a build. The current Mechanics tab and level plan move behind an advanced view.

## Mock mode first

One real end-to-end test is one AI build: about 30 minutes and about $4 to $6 of model use (estimate, not measured), plus one paid picture per "New picture" or "New sample" click. That is too slow and costly for routine tests, so mock mode is the first build task. Use the `mock-mode` skill.

- One switch for local and test runs, refused in production, with a test for that guard.
- Mock adapters behind the existing provider interfaces: the builder (CLI model), the picture provider and the bot playthrough runner.
- Fixtures with no network: a build that passes, a checkpoint that fails then passes, a skip test that fails 3 times and asks, a picture error.
- A visible MOCK badge in the top bar (see `BuildRunningPhone`) and MOCK in logs. Cost reads "no model cost in mock mode".
- A test that fails if a paid provider is constructed in mock mode.
- Unit, browser and screenshot tests use mock mode. One real build stays as a release check behind an explicit flag and a spend cap. Whoever changes a provider adapter refreshes its fixtures.

## Open questions

- Should a checkpoint be allowed more than one proof at once (for example bot playthrough and picture match)?
- Does a 3D character need a model sheet (front, side, back) instead of one picture?
- Which models may build a game, and what is the spend cap per build?
