Contract rows, fixed by the build before you started (design element, kind, example value):
- e11 text "Import"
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
- 12px text: "Import"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "1" (e21): text rgb(26,35,48) 14px bold
- text "42s" (e24): text rgb(26,35,48) 14px bold
- text "Broker" (e14): text rgb(86,96,106) 14px regular
- text "Source" (e17): text rgb(86,96,106) 14px regular
- text "Entries" (e20): text rgb(86,96,106) 14px regular
- text "Time left" (e23): text rgb(86,96,106) 14px regular
- text "Grok Bot" (e18): text rgb(26,35,48) 14px bold
- text "Studio Mac" (e15): text rgb(26,35,48) 14px bold
- text "Import" (e11): text rgb(86,96,106) 12px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- text: var(--hx-color-text-dialog) = #1a2330

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x720: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Import" (p2) at 21,128, 55x18px
- text "Broker" (p3) at 32,170, 44x19px
- text "Studio Mac" (p4) at 281,170, 77x19px
- text "Source" (p5) at 32,218, 45x19px
- text "Entries" (p7) at 32,266, 46x19px
- text "1" (p8) at 350,266, 8x19px
- text "Time left" (p9) at 32,314, 57x19px
- text "42s" (p10) at 335,314, 23x19px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
