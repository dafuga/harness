Contract rows, fixed by the build before you started (design element, kind, example value):
- e215 text "The agent's question for the person"
- e216 textbox "Reply to the Chief of Staff"

Look, read from the approved design by script and judged by the shared tester:
- text "The agent's question for the person" (e215): background var(--hx-color-primary-soft)
- one box (e214) around the 2 rows from text "The agent's question for the person" (e215) to textbox "Reply to the Chief of Staff" (e216)
- 15px text: "The agent's question for the ..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e214): 471x165px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 10px, padding 16px 16px 16px 16px
- text "The agent's question for the person" (e215): 471x165px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 10px, padding 16px 16px 16px 16px, text rgb(26,35,48) 15px bold
- textbox "Reply to the Chief of Staff" (e216): 437x96px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 10px 12px 10px 12px
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
