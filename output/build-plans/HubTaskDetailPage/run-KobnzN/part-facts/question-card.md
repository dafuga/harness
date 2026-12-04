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

Look, read from the approved design by script and judged by the shared tester:
- one box (e82) around the 9 rows from text "Asked by a subsession · Check the importer on..." (e83) to text "Write your own answer." (e95)
- one box (e86) around the 3 rows from text "Skip the 14 rows" (e87) to text "Import the other 2,386 and list the skipped r..." (e89)
- one box (e90) around the 2 rows from text "Stop the import" (e91) to text "Nothing is imported until the rows are fixed." (e92)
- one box (e93) around the 2 rows from text "Other..." (e94) to text "Write your own answer." (e95)
- 14px text: "14 rows on staging have no cu..."
- 13px text: "Skip the 14 rows", "Stop the import", "Other..."
- 12px text: "Import the other 2,386 and li...", "Nothing is imported until the...", "Write your own answer."
- 11px text: "Asked by a subsession · Check..."
- 10px text: "Recommended"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e82): 487x261px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 10px, padding 10px 8px 12px 8px
- text "Recommended" (e88): 95x16px, background rgb(236,223,180), radius 3px, padding 1px 6px 1px 6px, text rgb(107,74,0) 10px bold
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
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- text: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-chip-rec) = #ecdfb4 (board #f0e2b4)
- text: var(--hx-color-primary-ink) = #6b4a00 (board #7a5a08)
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
