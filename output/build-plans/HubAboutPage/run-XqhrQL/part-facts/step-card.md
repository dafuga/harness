Contract rows, fixed by the build before you started (design element, kind, example value):
- e93 text "1"
- e94 text "Describe the change"
- e95 text "Write the goal as a short spec. Harness generators lay out the files the way your project expects, so nothing starts from a blank page."

Look, read from the approved design by script and judged by the shared tester:
- text "1" (e93): background var(--hx-color-primary-fill)
- e93, about 28x29px: painted yellow (hue 44)
- one box (e92) around the 3 rows from text "1" (e93) to text "Write the goal as a short spec. Harness gener..." (e95)
- 17px text: "Describe the change"
- 14px text: "Write the goal as a short spe..."
- 13px text: "1"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e92): 369x183px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 10px, padding 20px 20px 20px 20px
- text "1" (e93): 28x28px, background rgb(243,195,59), radius pill, text rgb(13,26,38) 13px bold
- text "Describe the change" (e94): text rgb(13,26,38) 17px bold
- text "Write the goal as a short spec. Harness gener..." (e95): text rgb(51,65,79) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- background: var(--hx-color-primary-fill) = #f3c33b
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-chip-grey-text) = #33414f
