---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Feature: Game studio (theme, characters, checkpoints, build)

Design and build plan. Screens are in `designs/game-studio/` (23 artboards, light and dark). Nothing here is built yet.

## Overview

You make a 2D or 3D game by saying what must be in it. You set the theme, create each character on its own, and list the checkpoints: the moments the game must contain, in order. The AI then builds the game and has to prove every checkpoint. It can never edit a checkpoint; when it gets stuck, it asks you.

The studio replaces the current Game Views screen (Preview, Checkpoints, Mechanics) with four tabs: Theme, Characters, Checkpoints, Build. 2D and 3D games use the same four tabs.

## Screens

| Artboard                                                                       | What it shows                                                                                        |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `NewGame`                                                                      | Dialog: name, pitch, 2D or 3D, camera.                                                               |
| `Theme2d`, `Theme3d`                                                           | World, art style, colours, mood, sound, and a sample scene. 3D swaps the styles and adds lighting.   |
| `Characters`, `CharactersPhone`                                                | One compact card per character. No forms in the list.                                                |
| `CharacterDetail`                                                              | Side panel for one character: picture, name, role, look, behaviour, abilities.                       |
| `Checkpoints`, `CheckpointsPhone`                                              | The path: numbered checkpoints in order, with "In any order" and "One of these endings" groups.      |
| `CheckpointEdit`, `CheckpointEditPhone`                                        | One checkpoint: what happens, who is in it, comes after, met when, then, and how the AI proves it.   |
| `PictureDirectEmpty`, `Typing`, `Generating`, `Result` (each also as `…Phone`) | The box for directing a checkpoint's reference picture. A dialog on desktop, a full sheet on phone.  |
| `BuildReady`                                                                   | Before a build: what is ready, the time and cost estimate, how the build works.                      |
| `BuildRunning`, `BuildRunningPhone`                                            | Live build: pass or fail per checkpoint, the bot playing, the rules being checked. Phone shows MOCK. |
| `BuildNeedsYou`                                                                | The AI could not pass a checkpoint and asks, with options in a grid.                                 |
| `BuildPassed`                                                                  | Every checkpoint passed, each with a saved proof. Play game.                                         |

## Checkpoints

A checkpoint is written in plain words and has five parts.

- **What happens.** One or two sentences. The AI builds from this.
- **Who is in it** and **Comes after.** Characters by name; earlier checkpoints that must be done first.
- **Met when.** Rules built as sentences from three pickers, for example "Mira · is holding · Lighthouse key". All of them must be true.
- **Then.** What changes in the game, for example "Lighthouse door · opens and stays open".
- **How the AI proves it.** One of: bot playthrough (recommended), rule check, picture match, or "I check it myself". "Can't be skipped" adds a second test where the bot tries to get further without this checkpoint and must fail.

The path view is the default. It is one ordered list, so it reads the same on a phone. The existing node graph stays as a second view (Path / Graph) for large games. "Suggest from pitch" drafts checkpoints from the pitch for you to edit.

## Reference picture

"New picture" on a checkpoint never makes a picture by itself. It opens a box (a dialog on desktop, a full sheet on phone) where you direct the picture first.

- **Direct the picture.** Plain words: what to show, or what to change in the picture shown.
- **The AI also uses.** The theme, the characters in the checkpoint, "What happens" and the picture shown. All are on at the start; tap one to leave it out. With the picture left out, the AI starts a new one.
- **Generate** makes one paid picture and is off until you have typed something. The foot of the box always says how many paid pictures this visit has made.
- **While it is made** the words are locked and Stop is offered.
- **Result.** The new picture sits beside the current one as "Try 1", "Try 2" and so on. "Use this picture" saves the selected try as the checkpoint's reference picture and closes the box. "Try again" makes one more paid picture from the words as they are now. Closing the box keeps the current picture.
- **If the picture fails** the box says so in place of the picture, keeps your words and offers "Try again".
- In mock mode the box shows the MOCK badge beside its title and the foot reads "no picture cost in mock mode".

## Build rules

- Checkpoints are locked while a build runs. The AI cannot edit, weaken or remove one.
- The AI builds each checkpoint in order and proves it before moving on. Each proof saves a clip, the rule results and the number of tries.
- After 3 failed tries on one checkpoint the build pauses and asks. Answers are a grid of options with one recommendation; "Other" opens a dialog; "Open chat" opens the chat overlay.
- The Build tab always shows time so far and model cost so far.

## How it maps to the existing engine

- `game.json` keeps checkpoints as they are: `title`, `description` (What happens), `requires` (Comes after), `conditions` (Met when), `actions` (Then), `image` (Reference picture), `imagePrompt` (the words in "Direct the picture").
- Checkpoints belong to a view today (`GameView.checkpoints`), and a game can hold several views. The studio shows one view's path. Theme and characters are new and belong to the whole game.
- New on a checkpoint: `characters` and `proof` (kind and whether it can't be skipped). "One of" groups need an any/all flag on `requires`.
- New on the game: `theme` (world, art style, colours, mood, sound, lighting, reference pictures) and `characters` (name, role, look, behaviour, abilities, picture).
- New: a build run record per checkpoint (status, tries, proof files, any question asked).
- Levels and mechanics are written by the AI during a build. The current Mechanics tab and level plan move behind an advanced view.

## Mock mode first

One real end-to-end test is one AI build: about 30 minutes and about $4 to $6 of model use (estimate, not measured), plus one paid picture per Generate in the reference picture box or "New sample" click. That is too slow and costly for routine tests, so mock mode is the first build task. Use the `mock-mode` skill.

- One switch for local and test runs, refused in production, with a test for that guard.
- Mock adapters behind the existing provider interfaces: the builder (CLI model), the picture provider and the bot playthrough runner.
- Fixtures with no network: a build that passes, a checkpoint that fails then passes, a skip test that fails 3 times and asks, a picture error.
- A visible MOCK badge in the top bar (see `BuildRunningPhone`) and MOCK in logs. Cost reads "no model cost in mock mode".
- A test that fails if a paid provider is constructed in mock mode.
- Unit, browser and screenshot tests use mock mode. One real build stays as a release check behind an explicit flag and a spend cap. Whoever changes a provider adapter refreshes its fixtures.

## Build plan

Nothing starts until Daniel says so. Tracker items are created then, one per child, and each child owns only the paths listed.

What exists today: the engine and `game.json` types in `packages/game`, the Game Views screen in `packages/desktop/src/components/game-authoring/`, and one paid step, the checkpoint picture (`GameImageService` calling `GptImageAdapter`). There is no AI builder, no bot playthrough, no build record and no mock switch yet.

Wave 1 has no paid calls and no visible change.

| Child                  | Owns                                                                                                                                                                                                                                                                              | Needs |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 1. Mock mode for games | The mock switch and its production guard; mock picture adapter and mock AI runner in `packages/game/src/adapters/agents-providers/`; their wiring in `packages/desktop/src/lib/development-tooling/desktop-bridge/desktopBridge.ts`; fixtures; the MOCK badge                     | none  |
| 2. Game file fields    | `packages/game/src/models/game-authoring/Game.types.ts`, `packages/game/src/validators/game-authoring/gameDocument.ts`, `src/templates/game-authoring/`: theme, characters, a checkpoint's characters and proof, any/all on `requires`. All optional, so today's games still open | none  |

Wave 2, after 1 and 2 merge. Every screen child ships its iPhone layout and its screenshots in mock mode.

| Child                           | Owns                                                                                                                                                                 | Needs |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 3. Four tabs, Theme, Characters | `GameWorkspace.svelte`, `game-workspace/gameWorkspaceSection.ts`, `GameCreate.svelte`, new theme and character components                                            | 2     |
| 4. Checkpoint path and editor   | `GameCheckpointPane.svelte`, `GameCheckpointEditor.svelte`, `game-workspace/checkpointEdits.ts`, a new path list. `GameGraph.svelte` stays as the second view        | 2     |
| 5. Reference picture box        | `GameCheckpointImage.svelte`, `GameImageService.ts`, `CheckpointImageRepository.ts`, the `gameImageGenerate` bridge call. Pictures no longer wait for a built level  | 1, 2  |
| 6. Proofs in the engine         | New in `packages/game/src/utils/game-authoring/`: bot playthrough on top of `stepGame`, rule check, the "can't be skipped" test, and the build record per checkpoint | 2     |

Wave 3, after wave 2 merges.

| Child           | Owns                                                                                                                                                            | Needs   |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| 7. AI build run | A new build service beside `GameLevelService.ts`: builds one checkpoint at a time, locks checkpoints, pauses and asks after 3 failed tries, keeps time and cost | 1, 2, 6 |
| 8. Build tab    | New build components for ready, running, paused and finished                                                                                                    | 3, 7    |
| 9. Other proofs | Picture match and "I check it myself" in the build service and the engine                                                                                       | 5, 7    |

Last: one real build of a small game as the release check, behind an explicit flag and a spend cap Daniel sets. Until then every test, screenshot and walkthrough runs in mock mode and says so.

## Open questions

- A game can hold several views today, each with its own checkpoints. The designs show one path. One path per view, or one path for the whole game?

- Should a checkpoint be allowed more than one proof at once (for example bot playthrough and picture match)?
- Should character pictures and the theme's sample scene be directed in the same box as a checkpoint's reference picture?
- Does a 3D character need a model sheet (front, side, back) instead of one picture?
- Which models may build a game, and what is the spend cap per build?
