Contract rows, fixed by the build before you started (design element, kind, example value):
- e22 text "Your decision · 2"
- e25 text "Approve the notification service spec"
- e26 text "Notes Coder · Needs you · 46m"
- e29 text "Choose the canvas opening layout"
- e30 text "Harness Coder · Needs you · 2h"

Look, read from the approved design by script and judged by the shared tester:
- one box (e21) around the 5 rows from text "Your decision · 2" (e22) to text "Harness Coder · Needs you · 2h" (e30)
- 14px text: "Your decision · 2", "Approve the notification serv...", "Choose the canvas opening layout"
- 12px text: "Notes Coder · Needs you · 46m", "Harness Coder · Needs you · 2h"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e21): 636x176px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 10px
- text "Your decision · 2" (e22): 634x45px, border-bottom 1px solid rgb(207,214,224), square corners, padding 12px 16px 12px 16px, text rgb(13,26,38) 14px bold
- text "Choose the canvas opening layout" (e29): text rgb(13,26,38) 14px bold
- text "Approve the notification service spec" (e25): text rgb(13,26,38) 14px bold
- text "Notes Coder · Needs you · 46m" (e26): text rgb(86,96,106) 12px regular
- text "Harness Coder · Needs you · 2h" (e30): text rgb(86,96,106) 12px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
