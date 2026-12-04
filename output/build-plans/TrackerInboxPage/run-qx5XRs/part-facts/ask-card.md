Contract rows, fixed by the build before you started (design element, kind, example value):
- e85 text "Blocked"
- e86 text "Add offline cache to the survey form"
- e88 text "Field Notes"
- e89 text "FN-214"
- e90 text "Shaping"

Look, read from the approved design by script and judged by the shared tester:
- 15px text: "Add offline cache to the surv..."
- 12px text: "Field Notes", "Shaping"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Look not read by script: look was not read by script for e85, e89 (e85 is at 289,313 68x25 in the plan and at 289,313 67x25 in the approved artboard as it renders now). The shared tester fails this part until the page is planned again: a plan defect, not something you can fix in the part.

Style, read from the approved design by script and judged by the shared tester:
- text "Shaping" (e90): text rgb(86,96,106) 12px regular
- text "Field Notes" (e88): text rgb(86,96,106) 12px regular
- text "Add offline cache to the survey form" (e86): text rgb(13,26,38) 15px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
