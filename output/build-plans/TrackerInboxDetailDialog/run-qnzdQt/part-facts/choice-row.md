Contract rows, fixed by the build before you started (design element, kind, example value):
- e61 text "Add a PDF copy"
- e62 text "Builds a PDF next to each CSV."

Look, read from the approved design by script and judged by the shared tester:
- one box (e60) around the 2 rows from text "Add a PDF copy" (e61) to text "Builds a PDF next to each CSV." (e62)
- 14px text: "Add a PDF copy"
- 12.5px text: "Builds a PDF next to each CSV."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e60): 198x96px, background rgb(250,252,254), border 1px solid rgb(201,196,172), radius 10px, padding 12px 14px 12px 14px
- text "Add a PDF copy" (e61): text rgb(26,35,48) 14px bold
- text "Builds a PDF next to each CSV." (e62): text rgb(111,118,131) 12.5px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.
