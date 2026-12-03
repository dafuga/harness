---
status: planned
shippedIn: null
unitIds: []
owner: 3ftqh5bz1w
reviewedAt: null
---

# Feature: design, plan and build across computers, with the cheapest model wiring modules

Tracker `3ftqh5`. Daniel approved the plan and all phases on 3 December 2026. This work does not
edit the design, plan or build command code: their owning items do (`ex5yh1`, `j8xn9q`,
`bwstjg`, `sbk6ze`). Anything below that needs a change inside a command is a request to them. It extends [`harness build`](harness-build-command.md).

## Overview

Two questions, two answers.

1. **Several computers.** Give each computer whole page steps first, not single parts. Each
   step (design, plan, build) is a tracker task that the most available computer pulls and runs
   with the existing command. A page run keeps its state in Git, so this needs no new queue. Split one page's parts across
   computers only if a single page is still too slow afterwards.
2. **Cheapest model.** Stop asking the model to write every part from nothing. Hand it a short
   catalog of ready modules and let it only wire them; a part with no fitting module is written as
   today. The existing part tester stays the only judge.

The first step is a pilot that changes no code: build the same planned page on three computers
and compare (see [Rollout](#rollout)).

## What exists today

Read on 3 December. `main` holds `harness plan page` and the build inventory. Part waves, the
part tester and the drawing ladder are on unmerged branches (`sbk6ze` PRs #792, #803, #804;
`j8xn9q` designs). This plan assumes they land first.

| Command       | Work it does                                                   | Models                   | Where its state lives                             |
| ------------- | -------------------------------------------------------------- | ------------------------ | ------------------------------------------------- |
| `design page` | Draws artboards per screen in one local Chromium               | Haiku, then Sonnet, Opus | `designs/<canvas>/`, `designs/pages/<Name>.json`  |
| `plan page`   | Screenshots artboards, picks sections, parts and crops         | Haiku, then Sonnet, Opus | Committed run folder, `refs/harness/build-plans`  |
| `build page`  | Fixes the judge once, then builds parts in waves, tests, lands | Haiku medium, two tries  | Branch `build/<item>` with `build.json`, per wave |

Facts that shape the plan:

- **A part is the unit of build work**: a shared component, a page section or the page. Each part
  is a `harness task` with its own target file, test file and tester check.
- **One process runs everything.** The build adds tasks to the local queue and runs them in its own
  process, 12 at a time by default, each with a 17 minute limit. There is no separate worker.
- **The task queue is local.** A claim is atomic only on the clone's own `refs/harness/tasks`.
  `harness task sync` refuses diverged queues, so two computers cannot claim from one queue today.
- **Results already travel as commits.** A worker's result is a checkpoint commit. Landing restores
  the part's two files from it. `harness build continue` resumes from `build.json`.
- **Admission is per computer.** `harness resources run` and every model call share one SQLite
  queue per host. Nothing in Harness knows about other computers.
- **The tracker already places work.** `tracker machines` reports cores, load and free memory.
  `tracker place --kind build` says which computers have room; launch placement packs them under
  80% processor and 75% memory targets.
  `tracker host-work ssh <computer>` runs a command there under a lease.
- **Each computer signs in to the model provider itself.** Model calls leave through a local gate
  on `127.0.0.1`; child commands get an allowlisted environment with no keys.

## Why the NUC stalls

| Symptom (3 Dec)                                    | Cause                                                             |
| -------------------------------------------------- | ----------------------------------------------------------------- |
| Parts stop at the 17 minute limit at load 9 to 13  | Several sessions each run 12 parts on 8 threads; no host-wide cap |
| Design calls hit the 8 minute limit, climb to Opus | Same overload; a slow cheap call is read as a failed one          |
| `database is locked` on the resource database      | Likely: the first statement on open runs before the wait is set   |
| Plans abort at load 11 to 14                       | About 30 build workers shared one model relay                     |

Memory is not the limit: the NUC had 51 GB available at load 8.85. Processor threads are.
With 12 parts in flight each Haiku session took 1 to 5.6 minutes against 1.1 alone (`sbk6ze`).

## Part 1: several computers

### Computers

State from `tracker machines` on 3 December, about 15:40 UTC.

| Computer             | Threads | Memory | Load then | Suggested parts in flight | Notes                                   |
| -------------------- | ------- | ------ | --------- | ------------------------- | --------------------------------------- |
| Primary Mac          | 18      | 36 GB  | 3.7       | 6                         | Daniel works here; cap at a third       |
| MB2 (`harbor-mbp-2`) | 10      | 64 GB  | 8.5       | 4                         | Also runs the shared checks             |
| NUC (`dcnuc3`)       | 8       | 63 GB  | 10        | 6                         | Harness only; Linux                     |
| The box              | unknown | —      | offline   | 0 until it reports        | Never required; used only when it is up |

The caps are estimates of one thread per part (a model session plus a Chromium test). The pilot
measures the real figure. Together they give about 16 honest slots against 12 overbooked ones.

### Unit of work

| Level | Unit per computer      | New code                         | Gain                                   | When                          |
| ----- | ---------------------- | -------------------------------- | -------------------------------------- | ----------------------------- |
| 1     | A whole page command   | Tracker tasks; no command change | Pages in parallel: up to about 3 times | First                         |
| 2     | One part of one page   | A shared part queue              | One page faster: at most about 2 times | Only if level 1 is not enough |
| —     | One screen of a design | None beyond level 1              | Small: a screen costs 5 to 6 minutes   | Folded into level 1           |

Level 2 gains little because a page's waves are a chain. The measured 36 part page ran waves of
18, 8, 4, 4, 1 and 1: six steps that cannot overlap, however many computers help.

### Level 1: each page step is placed by the tracker

Pull, not push. Nothing reaches into another computer over SSH. The tracker already syncs every
computer and starts new work with the cheapest model that can do it on the most available
computer. Each page step rides on that.

1. A page is one build task. Its steps are design, plan and build; a later update to the page
   is a new build task.
2. Each step runs one existing command, unchanged, on the computer placement picks. Design is
   called by the starting session; plan and build are tracker jobs with no session (see
   [typed tasks](#one-pipeline-typed-tasks)).
3. A step starts only when Daniel approved the step before it on its Needs-you card.
4. Each step pushes what the next one needs, because the next one may run elsewhere.
5. A step whose computer dies is started again by the tracker. A build resumes with
   `harness build continue` from its pushed branch.

| Artifact          | How it moves                                                    | Gap found on 3 December                      |
| ----------------- | --------------------------------------------------------------- | -------------------------------------------- |
| Approved designs  | Design branch on GitHub; the page file pins the reviewed commit | None                                         |
| Plan and crops    | A pushed branch with the run folder                             | Plan refs exist only in the NUC's repository |
| Built parts       | Wave commits and `build/<item>`, pushed by the session          | Nothing is pushed today                      |
| Receipts and cost | `build.json` on the branch; the step task's notes               | The computer is not recorded                 |
| Model ladder      | A file in each home folder                                      | Must be the same file on every computer      |

The pushes are plain Git steps in the task, so no command changes.

**Same picture everywhere.** The plan and the tester both measure rendered pages. The NUC has no
Inter font, so its text is wider than on the Macs. Before a computer may plan or test, it renders
one fixed artboard and must match a recorded fingerprint (fonts, text widths, Chromium build).
The judge's existing self-test is the place for it. A computer that differs is refused, with the
reason shown.

### Level 2: parts across computers

Only if a single page is still the bottleneck. The build stays the one owner of the page.

- At each wave the build asks `tracker place` and assigns every part to a computer.
- It writes each computer's tasks to that computer's own queue ref and pushes it. One claimer per
  ref keeps today's local claim rule sound.
- Each computer runs the existing `harness task worker --watch`, which pushes its checkpoint
  commit to a result ref. The build fetches, tests on a fingerprint-matched computer and lands.
- The task bundle carries the crop, the facts and the contract, so a worker needs no plan folder.

The module relay from `j384fz` (PR #644, primary to NUC over SSH) is the fallback for a computer
that cannot reach GitHub, such as the box. `h5j9gs` (PR #577) already holds adaptive processor and
memory admission for many workers; reuse it rather than writing a second one.

### Admission

| Layer           | Decides                    | Mechanism                                                          |
| --------------- | -------------------------- | ------------------------------------------------------------------ |
| Which computer  | Room for a whole page step | Tracker launch placement, 80% processor and 75% memory targets     |
| On the computer | How many parts run at once | The step task passes `--concurrency`: primary 6, MB2 4, NUC 6      |
| Across all      | Model quota                | One shared Claude subscription: quota, not threads, is the ceiling |

Placement gets a footprint per step kind (design, plan, build page) so two builds do not land on
one computer. A build's footprint is its cap in threads. These are tracker settings.

Requests to the command owners, not work for this plan's items:

- Let the host resource queue grant the number of parts in flight, with `--concurrency` as a
  ceiling, so sessions that start builds by hand share a computer too.
- Start a part's or call's time limit at admission. Whether today's limits include the wait is
  to be confirmed.

Outside the commands, and in scope: fix the `database is locked` path in the resource database
(set the wait before the first statement; give analytics a wait too). No tracker item covered it.

### Failure and retry

| Failure                            | Response                                                            |
| ---------------------------------- | ------------------------------------------------------------------- |
| Tester refuses the part            | As today: one more try, then the part blocks and names its contract |
| Time limit, quota, lock, lost link | Infrastructure failure: retry elsewhere, never counted as a try     |
| Computer stops reporting           | Lease expires; its page continues elsewhere from the pushed branch  |
| Three infrastructure failures      | The computer is drained and the tracker item says why               |
| GitHub unreachable                 | The run keeps working locally and pushes when it can                |

Today parts that hit the 17 minute limit end up blocked. Under load that turns a slow computer
into blocked pages, which is most of the 3 December results below.

### Secrets

Nothing secret moves. Every computer keeps its own provider sign-in and its own GitHub access.
Tasks, crops and results are tracker records and Git objects. With pull there is no SSH between
computers at all, so the one-way rule holds by construction. The box joins by reporting to the
tracker when it is online and is never required.

### Cost

Model cost per part does not change: about USD 0.015 to 0.03 a part, USD 0.2 to 1.1 a page.
Spreading removes waste: calls that time out and climb to Sonnet or Opus, and blocked pages that
are run again. A build adds two short sessions, one to start it and one to finish it, each on the cheapest
model that fits; plan and build run as jobs with no session of their own.

## Part 2: the cheapest model wires modules

### Today

- The part brief tells the worker to write one file and not to open any other implementation.
- The planner compares parts with the design library, not with the code registry.
- The build inventory already lists reusable components, but nothing passes it to workers.
- The registry holds 434 component manifests (137 atoms, 53 molecules, 241 organisms) with typed
  inputs. On 30 November 2,440 contracts were written and 230 reviewed; 747 modules had landed.
- Measured (`cej0t1`, 100 components): Haiku builds from a finished contract for USD 0.0045 each.
  Contracts and check data cost the other USD 0.26.

### Design

The catalog script and the wire audit sit outside the commands and are in scope. Matching in the
plan, the wire brief and the escalation steps are inside them: they go to `bwstjg` and `sbk6ze`
as requests with this section as the specification.

**1. A catalog of ready modules (script, no model).** One JSON file per package, built from the
registry. A module is listed only when its contract is reviewed, its checks pass and it has a
preview. Each entry holds the import path, the typed inputs, the states, and look facts measured
by running the part tester's own fact reader on the preview. Version 0 is the shared kit named
in `AGENTS.md` (Card, Pill, Notice, EmptyState, DataTable, DetailList, Select, Modal and the
rest) plus the atoms, so this does not wait for the whole module system.

**2. Matching at plan time.** Three signals, cheapest first:

| Signal                                                      | Cost   | Use                                        |
| ----------------------------------------------------------- | ------ | ------------------------------------------ |
| The design library entry names its code module              | None   | Exact match; add a module id to each entry |
| Look facts of the part against those of the module          | Script | Shortlist of up to five candidates         |
| Name and responsibility search (`harness contracts search`) | Script | Fills the shortlist when facts are thin    |

The plan records the shortlist per part. No model judges a match: the tester does, in step 3.

**3. Three ways to build a part**, tried in order. The target file and the tester stay as today,
so landing and resuming do not change.

| Way         | Who writes the file                                        | Model        | Expected cost a part |
| ----------- | ---------------------------------------------------------- | ------------ | -------------------- |
| Script wire | A script: one module, inputs map by name                   | None         | USD 0                |
| Model wire  | The model composes listed modules; no new markup or styles | Haiku medium | Below today's        |
| Write       | The model writes the part, as today                        | Haiku medium | USD 0.015 to 0.03    |

A wire brief holds the crop, the contract rows and the candidates' input tables inline. The
worker still opens no other file, which keeps the context small enough for the cheapest model.
An audit on the target enforces "wire only": imports from the catalog, no native elements, no
style rules beyond layout with shared tokens. A written part that passes becomes a catalog
candidate.

**4. Escalation.** Only a tester refusal climbs; an infrastructure failure retries the same step.

| Step | Attempt                                     | Then                                    |
| ---- | ------------------------------------------- | --------------------------------------- |
| 1    | Script wire, if one module maps by name     | Tester refuses: step 2                  |
| 2    | Haiku wire, twice (second sees the refusal) | Step 3                                  |
| 3    | Haiku write, twice (today's path)           | Step 4                                  |
| 4    | Sonnet medium write, once                   | Stop: block the part, name its contract |

No part climbs to Opus by itself. The existing per-part budget reserve still applies.

**5. A local model on MB2.** Not supported today: providers are Claude, Codex and Gemini only, and
no viability figure exists. The provider gate is where one would be added. It is not worth doing
for money: wiring on Haiku is a few cents a page at most, and MB2's threads are worth more as
workers. It is worth a trial only if subscription quota becomes the limit. The trial is offline:
replay recorded wire briefs against a local model, judge with the same tester, and accept it only
at a pass rate within 10 points of Haiku and at most twice its time.

### Measurement

Baseline, Haiku medium writing every part, NUC, 3 December:

| Page (item)                    | Result                         | Minutes      | USD            |
| ------------------------------ | ------------------------------ | ------------ | -------------- |
| HubListDetailPage (`sbk6ze`)   | 36 of 36 in 4 of 7 runs        | 20.3 to 28.9 | 0.535 to 1.077 |
| HubRemindersPage (`71xe2n`)    | Built, 16 of 16                | 28.5         | 0.416          |
| HubTasksPage                   | Blocked, 19 of 20              | 66           | 0.490          |
| HubListsPage                   | Blocked, 12 of 18              | 39           | 0.301          |
| HubAgentsPage                  | Blocked, 7 of 14               | 15.7         | 0.219          |
| HubListHistoryPage             | Blocked, 14 of 16              | 24.7         | 0.211          |
| HubTaskDetailPage, HubHomePage | Blocked, 15 of 19 and 10 of 16 | not recorded | 0.483, 0.285   |

Most blocked parts stopped at the time limit under load, so pass rate today mixes model failures
with host failures. Level 1 admission has to land before the comparison means anything.

Each `build.json` row gains the way (script wire, model wire, write), the step reached and the
computer. From those, per page: share of parts by way, first-try pass rate, USD and minutes a
part, climbs, and lines of new code. The test: the same plan commit and judge, built three times
writing and three times wiring, on an idle computer. Wiring is kept if it passes at least as
often and costs less.

## One pipeline: typed tasks

Daniel's final design of 3 December, 16:37 UTC. It replaces the earlier pipeline and coordinate
sections of this plan. Nothing here is built until he approves it.

```mermaid
flowchart TD
    A[Daniel asks in Chief of Staff or Hub chat] --> B[That session classifies the request<br/>and starts ONE task with a type]
    B --> C{Harness: cheapest model for the type,<br/>computer with room.<br/>A model Daniel names wins}
    C -->|reminder| R[No model: notice at its time]
    C -->|research| S[One cheap session] --> SR[Result to Daniel]
    C -->|computer-use| U[One cheap session<br/>on the primary Mac] --> SR
    C -->|build| D[Starting session fills in pages, screenshots,<br/>style and goal, calls harness design page, and ends]
    D --> N1[Needs-you card: Review designs]
    N1 -->|Ask for changes| D2[harness design page --change] --> N1
    N1 -->|Approve| P[Tracker job, no session:<br/>harness plan page]
    P --> N2[Needs-you card: Review plan]
    N2 -->|Ask for changes| N1
    N2 -->|Approve| Q[Tracker job, no session:<br/>harness build page]
    Q --> F[Finish session, cheapest model:<br/>place the code, test, open the PR, report]
    F --> SR
```

| Type         | Session                                   | Model                                                         | Ends with                   |
| ------------ | ----------------------------------------- | ------------------------------------------------------------- | --------------------------- |
| reminder     | None                                      | None                                                          | A notice at its time        |
| research     | One                                       | Cheapest that fits                                            | The answer to Daniel        |
| computer-use | One, on the primary Mac                   | Cheapest that can operate a screen                            | The result to Daniel        |
| build        | A starting session, then a finish session | Cheapest that fits each; the commands choose their own inside | A pull request and a report |

Other types are added the same way when a kind of work needs its own model or computer rule.

**Build, step by step.** No model session waits anywhere in the chain.

| Step   | Started by                 | Runs                                    | Pushes                             | Then                      |
| ------ | -------------------------- | --------------------------------------- | ---------------------------------- | ------------------------- |
| Design | The starting session       | `harness design page` with its inputs   | The design branch                  | Card: Review designs      |
| Plan   | Approve on the design card | A tracker job runs `harness plan page`  | A branch with the plan run folder  | Card: Review plan         |
| Build  | Approve on the plan card   | A tracker job runs `harness build page` | The build branch and built commits | The finish session starts |
| Finish | The build ending           | One cheap session                       | The pull request                   | Report to Daniel          |

"Ask for changes" goes back one step: on the design card it runs `harness design page --change`
with his words; on the plan card it returns to the design. A blocked build goes to the finish
session with its receipt, which reports what is missing instead of opening a pull request.

**Across computers.** Each session and each tracker job is placed by the same launch placement:
the computer with room, by threads and memory. A job needs what a session needs on that
computer: the project folder, a provider sign-in (the pilot's first Mac legs failed without one)
and a matching render fingerprint. Each step pushes its output because the next step may run
elsewhere.

| Piece                                           | State on 3 December                                                |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| Task type and a type-to-model table             | Exists, but the type is guessed from the title                     |
| A model Daniel names overrides                  | Exists                                                             |
| Reminders without a model                       | Exist: the hub sends the notice                                    |
| Approval decisions and Needs-you cards          | Exist; the design review already uses them                         |
| Placement by threads and memory                 | Exists for sessions with a project                                 |
| `--type` set by the session Daniel talks to     | Missing                                                            |
| Build type calls design by itself               | Missing                                                            |
| Approval starts the next command, with no model | Missing; tracker jobs are shell commands on the hub only today     |
| Finish session                                  | Missing                                                            |
| Research without a project                      | Gap: skips placement, runs only in the Mac operations folder       |
| Cheapest model for research                     | Gap: only module jobs start on Haiku; simple work starts on Sonnet |
| Reading a web page                              | Gap: guessed as computer-use, so pinned to the primary Mac         |
| Stages                                          | Gap: labels only; they gate nothing                                |

All of this is tracker work. The design, plan and build command code is not edited.

Proof for phase 2: one reminder, one research task, one computer-use task and one build, each
started once by the chat session with its type. The build passes both cards without any session
open in between, one "Ask for changes" goes back a step, and the model and computer of every
step are recorded on the item.

**No coordinate session.** Daniel asked whether a new coordinating session or command is needed.
It is not: the typed task and the two cards carry the whole chain, and a session that waited for
approvals would hold context and spend money while idle.

## Rule for tasks Harness starts

Wording for `AGENTS.md` and the launch brief, installed in phase 2:

> When a task Harness starts needs code changes, give it the build type. It goes through
> `design`, then `plan`, then `build`. Daniel approves the design before the plan starts, and
> the plan before the build starts. Say so when a change cannot go through them (no screen, or
> a bug loop with its failing test first) and why.

## Mock mode first

One real page costs USD 0.2 to 1.1 and 15 to 30 minutes, so rehearsal comes first.

- The task chain is rehearsed with the commands' existing mock modes (`--mock`,
  `HARNESS_BUILD_MOCK_RUNNER=1`) and a test tracker. Several clones stand in for computers.
- Fixtures cover a finished page, a refused approval, a tester refusal, a dead computer mid-build
  and a fingerprint mismatch. No network.
- `MOCK` appears in task notes and receipts. Mock mode refuses live tracker and provider settings,
  as the build mock does now, and a test proves zero paid calls.
- Chain tests use mock mode by default. One real three-computer run per release sits behind an
  explicit flag and a USD 5 cap. The phase 2 owner refreshes fixtures.

## Rollout

| Phase | Work                                                                                                                                                                                                                        | Proof                                                                                                                                                                                        | Rough cost and time                  |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| 0     | **Pilot, no code.** Build one planned page on all three computers                                                                                                                                                           | Tester verdicts, minutes a part and fingerprints per computer                                                                                                                                | USD 1 to 3; half a day               |
| 1     | Resource database lock fix; requests to the command owners for host slots and limits                                                                                                                                        | Seven Hub pages on the NUC alone: no lock errors; time-limit stops counted                                                                                                                   | 1 to 2 days                          |
| 2     | Typed tasks: `--type` at intake, cheapest model per type, build type calls design, approval cards start plan and build as tracker jobs, finish session, the task rule, placement footprints, fingerprint and sign-in checks | One reminder, one research, one computer-use and one build task end to end; the build passes both cards with no session open; one computer stopped mid-build and the page finishes elsewhere | 2 to 3 days; USD 5 to 10 a proof run |
| 3     | Module catalog version 0 and the wire audit; requests for matching and wire briefs                                                                                                                                          | Two pages, three runs each way: pass rate, USD and minutes a part                                                                                                                            | 3 to 4 days; about USD 10            |
| 4     | Parts across computers (a request to the build's owners)                                                                                                                                                                    | One 36 part page under 15 minutes                                                                                                                                                            | Only if phase 2 data asks for it     |
| 5     | Full catalog from the module system; local model trial                                                                                                                                                                      | Share of parts wired per page; trial thresholds above                                                                                                                                        | After `cej0t1` and #738 land         |

Phases 1 and 3 run side by side. Times are session days and are estimates; the pilot replaces
them with measurements.

### Smallest first step

Phase 0. Take one page that already has a published plan. Fetch the same commit on the primary
Mac, MB2 and the NUC. Run `harness build page` on each, one at a time on an otherwise quiet
computer, with the mock tracker shim so no item is touched. Then test one computer's finished
parts with the other two computers' testers.

It answers the three things everything else rests on: whether the plan and tester agree across
macOS and Linux, how many parts each computer really carries, and whether a build can be set up
on the Macs from Git alone.

## Decisions made

Daniel, 3 December 2026, on `3ftqh5`:

1. The plan and all phases are approved; the pilot runs now.
2. The primary Mac may take build work while in use, at about six parts (MB2 four, NUC six).
3. All computers share one Claude subscription, so quota is the ceiling in phase 2.
4. Pull, not push: steps are tracker tasks on auto-launch. No SSH dispatcher.
5. The design, plan and build command code is not edited by this work.
6. Tasks that need code prefer design, plan, build, with his approval at each step.

7. One pipeline of typed tasks (reminder, research, computer-use, build), as drawn above; no
   code until he approves this section.

Phase items: `eqq0m0` (1), `32ykkk` (2), `2qw7q8` (3), `fh1hpw` (4), `rrvjaz` (5).

## Existing items this builds on

| Item     | What it holds                                       | State on 3 Dec    | Use here                   |
| -------- | --------------------------------------------------- | ----------------- | -------------------------- |
| `sbk6ze` | Part waves, shared tester (#792, #803, #804)        | Not on `main`     | Required first             |
| `bwstjg` | `harness build`                                     | In progress       | The command being extended |
| `h5j9gs` | Many workers; processor and memory admission (#577) | Blocked, unmerged | Phase 1 admission          |
| `j384fz` | Module relay over SSH (#644)                        | Blocked, unmerged | Phase 4 fallback           |
| `0s9dxr` | Module progress command (#639)                      | Blocked, unmerged | Catalog readiness source   |
| `cej0t1` | Haiku step builds; tester (#738)                    | Blocked           | Phase 5 catalog            |
| `fq8hym` | NUC as a module worker                              | Blocked, stale    | Done in practice           |

No item covered host admission, the lock fix, the task chain or the module catalog before these
(`tracker check`, 3 December).

## Not in scope

- New screens. A Hub view of computers and runs would get its own design canvas first.
- Deploys, key handling, or any change to how computers sign in.
- Building the module system itself.
