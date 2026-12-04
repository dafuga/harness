Contract rows, fixed by the build before you started (design element, kind, example value):
- e7 text "Blockers"
- e8 text "8 blockers"
- e9 text "3 need you · 2 wait on another item · duplicates merged"

Look, read from the approved design by script and judged by the shared tester:
- 28px text: "8 blockers"
- 14px text: "3 need you · 2 wait on anothe..."
- 12px text: "Blockers"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Blockers" (e7): text rgb(86,96,106) 12px bold
- text "3 need you · 2 wait on another item · duplica..." (e9): text rgb(51,65,79) 14px regular
- text "8 blockers" (e8): text rgb(13,26,38) 28px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1500: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Blockers" (p1) at 16,17, 57x14px
- text "8 blockers" (p2) at 16,36, 162x33px
- text "3 need you · 2 wait on another item · duplica..." (p3) at 16,75, 313x33px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
