Contract rows, fixed by the build before you started (design element, kind, example value):
- e71 text "Field Notes"
- e72 text "waiting 3h"
- e76 text "Should exports keep archived projects?"
- e78 text "Keep archived"
- e78 button "Keep archived"
- e79 text "Drop archived"
- e79 button "Drop archived"

Look, read from the approved design by script and judged by the shared tester:
- icon beside "waiting 3h waiting 3h" (e73): <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.8"/><path d="M8 5v3.2l2 1.3"/></svg>
- icon (e80): <svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5"/></svg>
- 14px text: "Should exports keep archived ..."
- 13px text: "Keep archived", "Drop archived"
- 12px text: "waiting 3h"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Look not read by script: look was not read by script for e71 (e71 is at 289,233 81x22 in the plan and at 289,233 82x22 in the approved artboard as it renders now). The shared tester fails this part until the page is planned again: a plan defect, not something you can fix in the part.

Style, read from the approved design by script and judged by the shared tester:
- text "Keep archived" (e78): 196x36px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 10px, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px bold
- text "Drop archived" (e79): 196x36px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 10px, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px bold
- text "waiting 3h" (e72): text rgb(86,96,106) 12px regular
- text "Should exports keep archived projects?" (e76): text rgb(59,70,80) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
