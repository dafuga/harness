Contract rows, fixed by the build before you started (design element, kind, example value):
- e58 text "This phone:"
- e59 text "Priya's iPhone"
- e61 text "Key"
- e62 text "4f2a 91c0 7b3e 58de 0a9c 2f17 d4b8 6e31"

Look, read from the approved design by script and judged by the shared tester:
- 14px text: "Priya's iPhone", "4f2a 91c0 7b3e 58de 0a9c 2f17..."
- 13px text: "This phone:", "Key"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "This phone:" (e58): text rgb(111,118,131) 13px regular
- text "Key" (e61): text rgb(111,118,131) 13px regular
- text "Priya's iPhone" (e59): text rgb(26,35,48) 14px bold
- text "4f2a 91c0 7b3e 58de 0a9c 2f17 d4b8 6e31" (e62): text rgb(26,35,48) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.
