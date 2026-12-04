Contract rows, fixed by the build before you started (design element, kind, example value):
- e78 text "11 tasks open · 11 subtasks hidden"
- e79 text "Show subtasks"

Look, read from the approved design by script and judged by the shared tester:
- 13px text: "11 tasks open · 11 subtasks h...", "Show subtasks"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Show subtasks" (e79): text rgb(59,70,80) 13px regular
- text "11 tasks open · 11 subtasks hidden" (e78): text rgb(86,96,106) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a
- text: var(--hx-color-text-supporting) = #3b4650

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Show subtasks" (p14) at 213,214, 109x15px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "11 tasks open · 11 subtasks hidden" (e78)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
