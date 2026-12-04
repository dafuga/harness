Contract rows, fixed by the build before you started (design element, kind, example value):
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

Look, read from the approved design by script and judged by the shared tester:
- one box (e82) around the 9 rows from text "Asked by a subsession · Check the importer on..." (e83) to text "Write your own answer." (e95)
- one box (e86) around the 3 rows from text "Skip the 14 rows" (e87) to text "Import the other 2,386 and list the skipped r..." (e89)
- one box (e90) around the 2 rows from text "Stop the import" (e91) to text "Nothing is imported until the rows are fixed." (e92)
- one box (e93) around the 2 rows from text "Other..." (e94) to text "Write your own answer." (e95)
- 14px text: "14 rows on staging have no cu..."
- 13px text: "Skip the 14 rows", "Stop the import", "Other..."
- 12px text: "Import the other 2,386 and li...", "Nothing is imported until the...", "Write your own answer.", "Your answer goes to the subse..."
- 11px text: "Asked by a subsession · Check..."
- 10px text: "Recommended"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Recommended" (e88): 95x16px, background rgb(236,223,180), radius 3px, padding 1px 6px 1px 6px, text rgb(107,74,0) 10px bold
- text "Your answer goes to the subsession that asked..." (e96): 487x34px, border-left 2px solid rgb(207,214,224), square corners, padding 0px 0px 0px 8px, text rgb(86,96,106) 12px regular
- text "Write your own answer." (e95): text rgb(86,96,106) 12px regular
- text "Skip the 14 rows" (e87): text rgb(26,35,48) 13px bold
- text "Stop the import" (e91): text rgb(26,35,48) 13px bold
- text "Other..." (e94): text rgb(26,35,48) 13px bold
- text "Import the other 2,386 and list the skipped r..." (e89): text rgb(86,96,106) 12px regular
- text "Nothing is imported until the rows are fixed." (e92): text rgb(86,96,106) 12px regular
- text "Asked by a subsession · Check the importer on..." (e83): text rgb(107,74,0) 11px bold
- text "14 rows on staging have no customer. Skip the..." (e84): text rgb(26,35,48) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-chip-rec) = #ecdfb4 (board #f0e2b4)
- text: var(--hx-color-primary-ink) = #6b4a00 (board #7a5a08)
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- border: var(--hx-color-surface-card-line) = #cfd6e0

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Asked by a subsession · Check the importer on..." (p4) at 29,93, 317x33px
- text "14 rows on staging have no customer. Skip the..." (p5) at 29,140, 311x37px
- text "Skip the 14 rows" (p6) at 42,201, 132x16px
- text "Recommended" (p7) at 189,202, 92x13px
- text "Import the other 2,386 and list the skipped r..." (p8) at 42,222, 294x28px
- text "Other…" (p11) at 42,340, 59x16px
- text "Write your own answer." (p12) at 42,360, 160x14px
- text "Your answer goes to the subsession that asked..." (p13) at 27,419, 340x50px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Other..." (e94)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
