Edit the existing component GroupHeading ("Group heading") for the changed HubAgentsDialog design.
Edit this file in place: packages/hub/src/components/shared-primitives/GroupHeading.svelte. Keep everything the new design does not change.

What it shows: Uppercase h3 heading that names an agent state group with its count, such as NEEDS YOU 1, WORKING 3, IDLE 1 and OFFLINE 1. Sized 336x32. Add an opt-in Agents appearance, preserving the original default and test. Export an examples entry keyed HubAgentsDialog using name NEEDS YOU and count 1 with the opt-in shape so Harness compares the correct context. Use the existing theme tokens and exact hatched-free crop.

Plan decision: adapt

Design crop: output/build-plans/HubAgentsDialog/run-nydTNu/shared-2.png
This path is relative to your task's working folder, where the file is committed: open it there. Everything this task needs is inside that folder; never search the disk outside it (no find or ls on /, the home folder or other checkouts).

Composes: none

Props: the plan lists page data by element, not by part, so nothing the crop shows is fixed content. Every text, label, count, date, name and on/off state in it is example data: take each as a typed prop through $props(), without a default, so the part that composes this one passes the real value. Take repeated rows as one array prop.

What changes: Reuse the verified Reminders component with an additive presentation for the approved Agents list.

Start from the file as it is: read it first and change only what the new crop and the contract rows ask for. Keep its other props, markup, imports and behaviour. Import the parts it composes by relative path and pass each the props listed for it above.

This is a shared component and other parts use it as it is. Only this compatible change is allowed: Add a single optional appearance prop, with the original appearance as the default. Agents presentation is 34px high, no own fill or border, and renders the label and count as a compact uppercase line. Keep all existing required props and default Reminders styling. Keep every existing prop with its name, type and default; a new prop must be optional and default to today's behaviour. After your turn the build runs the tests of every user; one that fails stops the build, and no user is edited to fit.

Existing tests are read-only. They must pass unchanged after your edit, and the task refuses a change to any of them:
- packages/hub/test/components/shared-primitives/group-heading.test.ts

Put the assertions for what is new in the new file packages/hub/test/components/shared-primitives/group-heading.change.test.ts; never in an existing test.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e202 text "NEEDS YOU 1"

After your turn the build's shared tester renders this part in a real browser and judges every row. A text row must be visible to a person: laid out with a real size, not clipped away (overflow, clip-path, the 1px visually-hidden pattern), not display:none or visibility:hidden, not transparent. A control row must be reachable by its role and accessible name. Your own test must pass too, but only the shared tester lets the part pass; the rows and the tester cannot be changed.

Example props: export the props that reproduce the design crop from packages/hub/src/components/shared-primitives/GroupHeading.svelte itself, as plain data: <script module lang="ts">export const example = { ... };</script>. The tester renders the part with them and looks for every row. Then it replaces every text and number in them with a marker and renders again: every marker must be visible and no row may remain, so nothing a row shows may be fixed content or stop at a part this one composes.

Look, read from the approved design by script and judged by the shared tester:
- 11px text: "NEEDS YOU 1"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e202): text rgb(86,96,106) 11px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)

Write packages/hub/test/components/shared-primitives/group-heading.change.test.ts: render it with svelte/server with two different sets of props and assert the visible text of each.

Use the shared --hx-* tokens; no literal colours.

Write only packages/hub/src/components/shared-primitives/GroupHeading.svelte and packages/hub/test/components/shared-primitives/group-heading.change.test.ts; the task refuses any other file.