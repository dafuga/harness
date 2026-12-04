Contract rows, fixed by the build before you started (design element, kind, example value):
- e65 text "Time left"
- e66 text "42s"

Look, read from the approved design by script and judged by the shared tester:
- text "42s" (e66): background var(--hx-color-chip-rec)
- 14px text: "42s"
- 12px text: "Time left"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e64): 630x34px, background rgb(242,245,250), border-top 1px solid rgb(207,214,224), square corners, padding 12px 0px 0px 0px
- text "42s" (e66): 46x21px, background rgb(236,223,180), radius pill, padding 2px 10px 2px 10px, text rgb(110,76,18) 14px bold
- text "Time left" (e65): text rgb(86,96,106) 12px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- background: var(--hx-color-chip-rec) = #ecdfb4 (board #f3e4c0)
- text: var(--hx-color-warning-ink) = #6e4c12

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1200: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Time left" (p18) at 33,458, 57x17px
- text "42s" (p19) at 331,458, 26x17px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
