Contract rows, fixed by the build before you started (design element, kind, example value):
- e44 text "of 7 checkpoints complete"
- e45 text "0"
- e46 text "Select a checkpoint to edit it"

Look, read from the approved design by script and judged by the shared tester:
- 15px text: "0"
- 14px text: "of 7 checkpoints complete"
- 13px text: "Select a checkpoint to edit it"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "0" (e45): text rgb(13,26,38) 15px bold
- text "Select a checkpoint to edit it" (e46): text rgb(90,102,116) 13px regular
- text "of 7 checkpoints complete" (e44): text rgb(51,65,79) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1100: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "0" (p4) at 31,136, 9x17px
- text "of 7 checkpoints complete" (p5) at 40,136, 175x17px
- text "Select a checkpoint to edit it" (p6) at 31,160, 173x16px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
