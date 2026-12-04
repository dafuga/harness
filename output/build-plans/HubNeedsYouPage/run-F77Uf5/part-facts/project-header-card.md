Contract rows, fixed by the build before you started (design element, kind, example value):
- e88 text "Harness"
- e89 text "8 open"
- e90 text "1 needs you"

Look, read from the approved design by script and judged by the shared tester:
- text "1 needs you" (e90): background var(--hx-color-primary-soft)
- 15px text: "Harness"
- 13px text: "8 open"
- 12px text: "1 needs you"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "1 needs you" (e90): 114x22px, background rgb(252,242,212), border 1px solid rgb(110,97,47), radius pill, padding 0px 8px 0px 8px, text rgb(110,97,47) 12px bold
- text "8 open" (e89): text rgb(86,96,106) 13px regular
- text "Harness" (e88): text rgb(13,26,38) 15px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-primary-soft) = #fcf2d4
- border: var(--hx-color-accent) = #6e612f
- text: var(--hx-color-accent) = #6e612f
