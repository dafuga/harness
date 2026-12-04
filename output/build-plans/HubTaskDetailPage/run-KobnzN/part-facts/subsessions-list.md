Contract rows, fixed by the build before you started (design element, kind, example value):
- e97 text "Subsessions · 4 · 1 needs you, 1 running, 1 queued, 1 done"
- e100 text "Check the importer on staging"
- e101 text "Asked 12 min ago · Studio Mac"
- e102 text "Needs you"
- e104 text "Map the old customer fields"
- e105 text "Started 14:31 · Studio Mac"
- e106 text "Running"
- e108 text "Review the importer code"
- e109 text "Starts after the mapping"
- e110 text "Queued"
- e112 text "Write the importer tests"
- e113 text "Finished 14:20 · Laptop"
- e114 text "Done"

Look, read from the approved design by script and judged by the shared tester:
- text "Needs you" (e102): background var(--hx-color-chip-need)
- text "Running" (e106): background var(--hx-color-chip-run)
- one box (e98) around the 12 rows from text "Check the importer on staging" (e100) to text "Done" (e114)
- 13px text: "Check the importer on staging", "Map the old customer fields", "Review the importer code", "Write the importer tests"
- 12px text: "Subsessions · 4 · 1 needs you..."
- 11px text: "Asked 12 min ago · Studio Mac", "Needs you", "Started 14:31 · Studio Mac", "Running", "Starts after the mapping", "Queued" and 2 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Done" (e114): 50x19px, background rgb(227,230,235), radius pill, padding 2px 9px 2px 9px, text rgb(68,77,88) 11px bold
- text "Queued" (e110): 66x19px, background rgb(227,230,235), radius pill, padding 2px 9px 2px 9px, text rgb(68,77,88) 11px bold
- text "Running" (e106): 69x19px, background rgb(212,238,226), radius pill, padding 2px 9px 2px 9px, text rgb(12,102,69) 11px bold
- text "Needs you" (e102): 83x19px, background rgb(243,221,225), radius pill, padding 2px 9px 2px 9px, text rgb(161,24,31) 11px bold
- text "Asked 12 min ago · Studio Mac" (e101): text rgb(86,96,106) 11px regular
- text "Starts after the mapping" (e109): text rgb(86,96,106) 11px regular
- text "Started 14:31 · Studio Mac" (e105): text rgb(86,96,106) 11px regular
- text "Finished 14:20 · Laptop" (e113): text rgb(86,96,106) 11px regular
- text "Subsessions · 4 · 1 needs you, 1 running, 1 q..." (e97): text rgb(26,35,48) 12px bold
- text "Check the importer on staging" (e100): text rgb(26,35,48) 13px regular
- and 3 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-chip-need) = #f3dde1 (board #f6d9dc)
- text: var(--hx-color-error-ink) = #a1181f (board #a3222e)
- background: var(--hx-color-chip-run) = #d4eee2 (board #cdeee0)
- text: var(--hx-color-success-ink) = #0c6645
- background: var(--hx-color-chip-grey) = #e3e6eb (board #e3e6ea)
- text: var(--hx-color-text-paused) = #444d58

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Subsessions · 4 · 1 needs you, 1 running, 1 q..." (p14) at 16,487, 303x30px
- text "Check the importer on staging" (p15) at 33,536, 214x16px
- text "Asked 12 min ago · Studio Mac" (p16) at 33,558, 185x14px
- text "Map the old customer fields" (p18) at 33,593, 195x16px
- text "Started 14:31 · Studio Mac" (p19) at 33,615, 161x14px
- text "Running" (p20) at 302,604, 51x13px
- text "Review the importer code" (p21) at 33,650, 181x16px
- text "Starts after the mapping" (p22) at 33,672, 148x14px
- text "Queued" (p23) at 305,661, 48x13px
- text "Write the importer tests" (p24) at 33,707, 168x16px
- text "Finished 14:20 · Laptop" (p25) at 33,729, 140x14px
- text "Done" (p26) at 321,718, 32x13px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
