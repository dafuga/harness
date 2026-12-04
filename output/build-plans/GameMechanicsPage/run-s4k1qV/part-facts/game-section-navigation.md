Contract rows, fixed by the build before you started (design element, kind, example value):
- e71 text "Preview"
- e71 button "Preview"
- e72 text "Checkpoints"
- e72 button "Checkpoints"
- e73 text "Mechanics"
- e73 button "Mechanics"

Look, read from the approved design by script and judged by the shared tester:
- one box (e70) around the 3 rows from text "Preview" (e71) to button "Mechanics" (e73)
- 13px text: "Preview", "Checkpoints", "Mechanics"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e70): 299x40px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 10px, padding 4px 4px 4px 4px
- text "Mechanics" (e73): 96x30px, background rgb(228,232,237), radius 7px, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px bold
- text "Preview" (e71): text rgb(51,65,79) 13px bold
- text "Checkpoints" (e72): text rgb(51,65,79) 13px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)
- text: var(--hx-color-text) = #0d1a26

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1120: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Preview" (p5) at 63,227, 52x17px
- text "Checkpoints" (p6) at 154,227, 82x17px
- button "Preview" (p5) at 38,214, 102x44px
- button "Checkpoints" (p6) at 144,214, 102x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
