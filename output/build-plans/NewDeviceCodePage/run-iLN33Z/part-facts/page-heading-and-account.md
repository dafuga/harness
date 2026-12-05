Contract rows, fixed by the build before you started (design element, kind, example value):
- e4 text "Enter this code on your iPhone or Mac"
- e5 text "Personal account"

Look, read from the approved design by script and judged by the shared tester:
- 26px text: "Enter this code on your iPhon..."
- 14px text: "Personal account"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Personal account" (e5): text rgb(86,96,106) 14px regular
- text "Enter this code on your iPhone or Mac" (e4): text rgb(13,26,38) 26px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x760: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Enter this code on your iPhone or Mac" (p1) at 20,72, 292x67px
- text "Personal account" (p2) at 20,148, 118x18px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
