Contract rows, fixed by the build before you started (design element, kind, example value):
- e76 text "Delta · started 14:05"
- e77 text "Needs you"
- e78 text "Ship the Delta importer"
- e83 text "Asked by a subsession · Check the importer on staging · waiting 12 min"
- e84 text "14 rows on staging have no customer. Skip them or stop the import?"
- e87 text "Skip the 14 rows"
- e88 text "Recommended"
- e89 text "Import the other 2,386 and list the skipped rows."
- e91 text "Stop the import"
- e92 text "Nothing is imported until the rows are fixed."
- e94 text "Other..."
- e95 text "Write your own answer."
- e96 text "Your answer goes to the subsession that asked. The task keeps its place in Needs you until every question is answered."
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
- e115 text "History"
- e117 text "14:05"
- e118 text "You asked for this task in chat"
- e119 text "14:07"
- e120 text "The session started 4 subsessions"
- e121 text "14:39"
- e122 text "Check the importer on staging asked a question"

Look, read from the approved design by script and judged by the shared tester:
- text "Needs you" (e77): background var(--hx-color-chip-need)
- text "Needs you" (e102): background var(--hx-color-chip-need)
- text "Running" (e106): background var(--hx-color-chip-run)
- one box (e74) around the 33 rows from text "Delta · started 14:05" (e76) to text "Check the importer on staging asked a question" (e122)
- one box (e82) around the 9 rows from text "Asked by a subsession · Check the importer on..." (e83) to text "Write your own answer." (e95)
- one box (e86) around the 3 rows from text "Skip the 14 rows" (e87) to text "Import the other 2,386 and list the skipped r..." (e89)
- one box (e90) around the 2 rows from text "Stop the import" (e91) to text "Nothing is imported until the rows are fixed." (e92)
- one box (e93) around the 2 rows from text "Other..." (e94) to text "Write your own answer." (e95)
- one box (e98) around the 12 rows from text "Check the importer on staging" (e100) to text "Done" (e114)
- icon beside "Delta · started 14:05 Delta · started 14:05 N..." (e79): <svg width="14" height="14" stroke="currentColor" stroke-width="1.8" fill="none"><path d="M3 3l8 8M11 3l-8 8"/></svg>; 14x14px; colour var(--hx-color-text-dialog) = #1a2330
- 18px text: "Ship the Delta importer"
- 14px text: "14 rows on staging have no cu..."
- 13px text: "Skip the 14 rows", "Stop the import", "Other...", "Check the importer on staging", "Map the old customer fields", "Review the importer code" and 1 more
- 12px text: "Delta · started 14:05", "Import the other 2,386 and li...", "Nothing is imported until the...", "Write your own answer.", "Your answer goes to the subse...", "Subsessions · 4 · 1 needs you..." and 1 more
- 11px text: "Needs you", "Asked by a subsession · Check...", "Asked 12 min ago · Studio Mac", "Started 14:31 · Studio Mac", "Running", "Starts after the mapping" and 10 more
- 10px text: "Recommended"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Done" (e114): 50x19px, background rgb(227,230,235), radius pill, padding 2px 9px 2px 9px, text rgb(68,77,88) 11px bold
- text "Queued" (e110): 66x19px, background rgb(227,230,235), radius pill, padding 2px 9px 2px 9px, text rgb(68,77,88) 11px bold
- text "Running" (e106): 69x19px, background rgb(212,238,226), radius pill, padding 2px 9px 2px 9px, text rgb(12,102,69) 11px bold
- text "Recommended" (e88): 95x16px, background rgb(236,223,180), radius 3px, padding 1px 6px 1px 6px, text rgb(107,74,0) 10px bold
- text "Needs you" (e77): 83x19px, background rgb(243,221,225), radius pill, padding 2px 9px 2px 9px, text rgb(161,24,31) 11px bold
- text "Needs you" (e102): 83x19px, background rgb(243,221,225), radius pill, padding 2px 9px 2px 9px, text rgb(161,24,31) 11px bold
- text "Your answer goes to the subsession that asked..." (e96): 487x34px, border-left 2px solid rgb(207,214,224), square corners, padding 0px 0px 0px 8px, text rgb(86,96,106) 12px regular
- text "14:05" (e117): text rgb(26,35,48) 11px regular
- text "14:07" (e119): text rgb(26,35,48) 11px regular
- text "14:39" (e121): text rgb(26,35,48) 11px regular
- and 23 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-chip-need) = #f3dde1 (board #f6d9dc)
- text: var(--hx-color-error-ink) = #a1181f (board #a3222e)
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)
- background: var(--hx-color-chip-rec) = #ecdfb4 (board #f0e2b4)
- text: var(--hx-color-primary-ink) = #6b4a00 (board #7a5a08)
- border: var(--hx-color-surface-card-line) = #cfd6e0
- background: var(--hx-color-chip-run) = #d4eee2 (board #cdeee0)
- text: var(--hx-color-success-ink) = #0c6645
- background: var(--hx-color-chip-grey) = #e3e6eb (board #e3e6ea)
- text: var(--hx-color-text-paused) = #444d58
- icon: var(--hx-color-text-dialog) = #1a2330

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Needs you" (p1) at 60,11, 65x13px
- text "Delta · started 14:05" (p2) at 141,11, 125x14px
- text "Ship the Delta importer" (p3) at 52,32, 213x19px
- text "Asked by a subsession · Check the importer on..." (p4) at 29,93, 317x33px
- text "14 rows on staging have no customer. Skip the..." (p5) at 29,140, 311x37px
- text "Skip the 14 rows" (p6) at 42,201, 132x16px
- text "Recommended" (p7) at 189,202, 92x13px
- text "Import the other 2,386 and list the skipped r..." (p8) at 42,222, 294x28px
- text "Stop the import" (p9) at 42,278, 125x16px
- text "Nothing is imported until the rows are fixed." (p10) at 42,298, 302x14px
- text "Other…" (p11) at 42,340, 59x16px
- text "Write your own answer." (p12) at 42,360, 160x14px
- text "Your answer goes to the subsession that asked..." (p13) at 27,419, 340x50px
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
- text "History" (p27) at 16,770, 49x14px
- text "14:05" (p28) at 16,794, 35x14px
- text "You asked for this task in chat" (p29) at 68,794, 180x14px
- text "14:07" (p30) at 16,814, 35x14px
- text "The session started 4 subsessions" (p31) at 68,814, 205x14px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Other..." (e94)
- text "14:39" (e121)
- text "Check the importer on staging asked a question" (e122)
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Task header: p2, p3
- Open ask card: p4, p5, p6, p7, p8, p11, p12, p13
- Subsessions list: p14, p15, p16, p18, p19, p20, p21, p22, p23, p24, p25, p26
- History list: p27, p28, p29, p30, p31
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
