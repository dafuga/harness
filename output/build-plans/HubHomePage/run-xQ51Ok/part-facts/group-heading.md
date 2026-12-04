Contract rows, fixed by the build before you started (design element, kind, example value):
- e112 text "Needs you"
- e113 text "3"
- e114 text "Open Tasks"

Look, read from the approved design by script and judged by the shared tester:
- 13px text: "Needs you", "3"
- 11px text: "Open Tasks"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e111): 569x41px, background rgb(242,245,250), border-bottom 1px solid rgb(210,214,220), square corners, padding 0px 16px 0px 16px
- text "3" (e113): text rgb(86,96,106) 13px regular
- text "Open Tasks" (e114): text rgb(86,96,106) 11px regular
- text "Needs you" (e112): text rgb(13,26,38) 13px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
