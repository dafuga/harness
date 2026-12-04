Contract rows, fixed by the build before you started (design element, kind, example value):
- e74 text "Discard it? It will not reach the Tracker."
- e76 text "Confirm discard"
- e76 button "Confirm discard"
- e77 text "Keep it"
- e77 button "Keep it"

Look, read from the approved design by script and judged by the shared tester:
- text "Confirm discard" (e76): background var(--pink)
- button "Confirm discard" (e76): background var(--pink)
- one box (e73) around the 3 rows from text "Discard it? It will not reach the Tracker." (e74) to button "Keep it" (e77)
- 14px text: "Discard it? It will not reach...", "Confirm discard", "Keep it"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e73): 383x116px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 14px, padding 20px 20px 20px 20px
- text "Keep it" (e77): 77x37px, border 1px solid rgb(207,214,224), radius 8px, padding 9px 14px 9px 14px, text rgb(26,35,48) 14px bold
- text "Confirm discard" (e76): 138x37px, background rgb(246,217,220), radius 8px, padding 9px 14px 9px 14px, text rgb(163,34,46) 14px bold
- text "Discard it? It will not reach the Tracker." (e74): text rgb(111,118,131) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.
