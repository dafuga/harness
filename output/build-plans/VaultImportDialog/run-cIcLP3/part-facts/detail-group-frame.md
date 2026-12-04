Contract rows, fixed by the build before you started (design element, kind, example value):
- e14 text "Broker"
- e15 text "Studio Mac"
- e17 text "Source"
- e18 text "Grok Bot"
- e20 text "Entries"
- e21 text "1"
- e23 text "Time left"
- e24 text "42s"

Look, read from the approved design by script and judged by the shared tester:
- one box (e12) around the 8 rows from text "Broker" (e14) to text "42s" (e24)
- 14px text: "Broker", "Studio Mac", "Source", "Grok Bot", "Entries", "1" and 2 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e12): 471x177px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px
- text "1" (e21): text rgb(26,35,48) 14px bold
- text "42s" (e24): text rgb(26,35,48) 14px bold
- text "Broker" (e14): text rgb(86,96,106) 14px regular
- text "Source" (e17): text rgb(86,96,106) 14px regular
- text "Entries" (e20): text rgb(86,96,106) 14px regular
- text "Time left" (e23): text rgb(86,96,106) 14px regular
- text "Grok Bot" (e18): text rgb(26,35,48) 14px bold
- text "Studio Mac" (e15): text rgb(26,35,48) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- text: var(--hx-color-text-dialog) = #1a2330
