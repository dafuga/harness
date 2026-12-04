Contract rows, fixed by the build before you started (design element, kind, example value):
- e85 text "Blocked"
- e86 text "Add offline cache to the survey form"
- e88 text "Field Notes"
- e89 text "FN-214"
- e90 text "Shaping"

Look, read from the approved design by script and judged by the shared tester:
- text "Blocked" (e85): background var(--hx-color-error-soft)
- 15px text: "Add offline cache to the surv..."
- 12px text: "Blocked", "Field Notes", "FN-214", "Shaping"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Blocked" (e85): 67x25px, background rgb(253,234,235), border 1px solid rgb(222,180,183), radius 6px, padding 3px 9px 3px 9px, text rgb(161,24,31) 12px bold
- text "FN-214" (e89): text rgb(86,96,106) 12px regular
- text "Shaping" (e90): text rgb(86,96,106) 12px regular
- text "Field Notes" (e88): text rgb(86,96,106) 12px regular
- text "Add offline cache to the survey form" (e86): text rgb(13,26,38) 15px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.
