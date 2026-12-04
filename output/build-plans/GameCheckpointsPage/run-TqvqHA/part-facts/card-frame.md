Contract rows, fixed by the build before you started (design element, kind, example value):
- e66 text "Title screen"
- e67 text "saved 09:12"

Look, read from the approved design by script and judged by the shared tester:
- one box (e60) around the 2 rows from text "Title screen" (e66) to text "saved 09:12" (e67)
- icon (e61): <svg viewBox="0 0 110 56"><rect width="110" height="56"/><rect x="0" y="42" width="110" height="14"/><rect x="18" y="30" width="28" height="5" rx="1"/><rect x="58" y="30" width="8" height="12" rx="1"/></svg>
- 12.5px text: "Title screen"
- 11px text: "saved 09:12"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e60): 128x117px, background rgb(242,245,250), border 1px solid rgb(183,193,207), radius 10px, padding 8px 8px 8px 8px
- text "saved 09:12" (e67): text rgb(90,102,116) 11px regular
- text "Title screen" (e66): text rgb(13,26,38) 12.5px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.
