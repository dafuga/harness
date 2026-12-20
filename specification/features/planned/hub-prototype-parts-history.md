---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Hub prototype: commit and branch per part, history with diffs, preview labels and inspect

Tracker item `37y2n2` · Daniel, 21 Dec: three prototype changes in the Hub Projects
parts experience (packages/reports hub-home).

## Commit and branch per part

`ProjectPart` carries optional `branch` and `commit` beside the existing
`version`. Catalog parts take both from the project snapshot revision they were
catalogued at (`snapshot.revision`). Prototype selections already carry
branch, commit and version; imports carry their revision as the commit.
Explorer (live catalog) parts have no revision source today, so the fields
stay undefined there rather than guessing; a server revision can fill them
later without a client change.

One quiet mono line joins the known pieces (`branch · short commit · version`)
on PartCard under the id, in PartDetailSheet under the status pills, and in
PrototypePage's subtitle after the version. Unknown pieces are omitted, never
placeholder text: absence is not failure.

## Module history with diffs

PartDetailSheet gains a History section. For catalog and explorer parts it
shows the part's current revision entry, or the muted "No recorded change"
line when no revision is known; no change is invented client-side.
In PrototypePage, import-backed prototypes load the existing verified import
history (`PrototypesFactory.listImportRevisions`) and list revisions newest
first. Each older entry shows a diff summary against the previous revision
(size delta, comment delta, rename) and expands to a bounded line diff of the
two revisions' HTML when both are readable; when text is unavailable the
summary chips still show with a muted "Text diff unavailable" line. A failed
history read mutes only the History section, never the whole sheet or preview.

Pure helpers live in `partHistory.ts`: `formatPartRevision`,
`buildPartHistory`, `diffChips`, `textDiff` (bounded LCS line diff with caps)
and `currentPartEntry`. Presentational rendering is `PartHistory.svelte`;
import fetching lives in `PrototypeHistory.svelte`.

## Labels toggle and tap-to-inspect in previews

`ImageCard` gains `showLabels` (default shown, as today) and
`onInspect(image, trigger)`: returning true suppresses the zoom lightbox so
the caller can inspect instead. ScreenGallery owns a Labels toggle button
(`aria-pressed`, default on) that hides only the visual label lines;
accessible names are unchanged. PartCard wires its preview image to inspect:
tapping it opens the same detail sheet as the card face (returning focus to
the tapped image), and falls back to zoom when the card has no open action.
PrototypeCanvas spot-picking for comments is unchanged.

## Verification

Focused unit tests next to the existing hub-home component tests cover the
pure helpers (join/omit cases, ordering, deltas, rename, diff caps) and SSR
markup for revision lines, history states, the labels toggle and inspect
wiring presence. No new server endpoints or dependencies. Live-catalog server
revision and per-part catalog history (EntityDetail) are follow-ups, not this
prototype change.
