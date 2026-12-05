Contract rows, fixed by the build before you started (design element, kind, example value):
- e63 text "H"
- e65 text "Harness"
- e66 text "Active"
- e69 text "F"
- e71 text "Fluora"
- e72 text "Active"

Look, read from the approved design by script and judged by the shared tester:
- text "H" (e63): background var(--hx-color-primary-tint)
- text "F" (e69): background var(--hx-color-primary-tint)
- e69, about 37x36px: painted yellow (hue 46)
- e73, about 8x8px: painted green (hue 157)
- one box (e62) around the 3 rows from text "H" (e63) to text "Active" (e66)
- one box (e68) around the 3 rows from text "F" (e69) to text "Active" (e72)
- 15px text: "H", "Harness", "F", "Fluora"
- 12px text: "Active"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "H" (e63): 36x36px, background rgb(251,235,188), radius 10px, text rgb(107,74,0) 15px bold
- text "F" (e69): 36x36px, background rgb(251,235,188), radius 10px, text rgb(107,74,0) 15px bold
- text "Active" (e66): text rgb(12,102,69) 12px regular
- text "Active" (e72): text rgb(12,102,69) 12px regular
- text "Harness" (e65): text rgb(13,26,38) 15px bold
- text "Fluora" (e71): text rgb(13,26,38) 15px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-tint) = #fbebbc (board #f6e7b4)
- text: var(--hx-color-primary-ink) = #6b4a00
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-success-ink) = #0c6645
- background #1fa06e: no theme token has this value
