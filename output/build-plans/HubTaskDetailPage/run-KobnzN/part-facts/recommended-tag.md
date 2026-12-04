Contract rows, fixed by the build before you started (design element, kind, example value):
- e88 text "Recommended"

Look, read from the approved design by script and judged by the shared tester:
- 10px text: "Recommended"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e88): 95x16px, background rgb(236,223,180), radius 3px, padding 1px 6px 1px 6px, text rgb(107,74,0) 10px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-chip-rec) = #ecdfb4 (board #f0e2b4)
- text: var(--hx-color-primary-ink) = #6b4a00 (board #7a5a08)
