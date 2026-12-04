Contract rows, fixed by the build before you started (design element, kind, example value):
- e90 text "Plan list with status filters"
- e93 text "Plan detail side panel"
- e96 text "Approve and start buttons"

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Plan list with status filters Plan list with ..." (e91) and 2 more like it: <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5"/></svg>
- 13px text: "Plan list with status filters", "Plan detail side panel", "Approve and start buttons"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e89): 509x84px, background rgb(242,239,227), border-top 1px solid rgb(210,214,220), square corners, padding 12px 0px 0px 0px
- text "Plan detail side panel" (e93): text rgb(59,70,80) 13px regular
- text "Approve and start buttons" (e96): text rgb(59,70,80) 13px regular
- text "Plan list with status filters" (e90): text rgb(59,70,80) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text-supporting) = #3b4650
