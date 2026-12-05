Contract rows, fixed by the build before you started (design element, kind, example value):
- e188 text "Paused"

Look, read from the approved design by script and judged by the shared tester:
- text "Paused" (e188): background var(--hx-color-chip-rec)
- icon (e185): <svg viewBox="0 0 16 16" fill="currentColor"><rect x="4" y="3" width="2.6" height="10" rx="0.8"/><rect x="9.4" y="3" width="2.6" height="10" rx="0.8"/></svg>
- 12px text: "Paused"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e184): 89x24px, background rgb(236,223,180), radius pill, padding 0px 10px 0px 10px
- text "Paused" (e188): 89x24px, background rgb(236,223,180), radius pill, padding 0px 10px 0px 10px, text rgb(110,76,18) 12px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-chip-rec) = #ecdfb4 (board #f3e4c0)
- text: var(--hx-color-warning-ink) = #6e4c12
