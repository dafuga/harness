Contract rows, fixed by the build before you started (design element, kind, example value):
- e62 text "All"
- e62 button "All"
- e63 text "2"
- e64 text "Draft"
- e64 button "Draft"
- e65 text "0"
- e66 text "Waiting for approval"
- e66 button "Waiting for approval"
- e67 text "1"
- e68 text "Approved"
- e68 button "Approved"
- e69 text "1"
- e70 text "In progress"
- e70 button "In progress"
- e71 text "0"
- e72 text "Done"
- e72 button "Done"
- e73 text "0"

Look, read from the approved design by script and judged by the shared tester:
- text "All" (e62): background var(--hx-color-primary-soft)
- button "All" (e62): background var(--hx-color-primary-soft)
- one box (e62) around the 2 rows from text "All" (e62) to text "2" (e63)
- one box (e64) around the 2 rows from text "Draft" (e64) to text "0" (e65)
- one box (e66) around the 2 rows from text "Waiting for approval" (e66) to text "1" (e67)
- one box (e68) around the 2 rows from text "Approved" (e68) to text "1" (e69)
- one box (e70) around the 2 rows from text "In progress" (e70) to text "0" (e71)
- one box (e72) around the 2 rows from text "Done" (e72) to text "0" (e73)
- 13px text: "All", "2", "Draft", "0", "Waiting for approval", "1" and 6 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "All" (e62): 62x30px, background rgb(252,242,212), border 1px solid rgb(190,184,161), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px bold
- text "Draft" (e64): 78x30px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius pill, padding 0px 12px 0px 12px, text rgb(59,70,80) 13px regular
- text "Done" (e72): 78x30px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius pill, padding 0px 12px 0px 12px, text rgb(59,70,80) 13px regular
- text "Approved" (e68): 106x30px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius pill, padding 0px 12px 0px 12px, text rgb(59,70,80) 13px regular
- text "In progress" (e70): 116x30px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius pill, padding 0px 12px 0px 12px, text rgb(59,70,80) 13px regular
- text "Waiting for approval" (e66): 170x30px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius pill, padding 0px 12px 0px 12px, text rgb(59,70,80) 13px regular
- text "2" (e63): text rgb(107,74,0) 13px bold
- text "0" (e65): text rgb(86,96,106) 13px bold
- text "1" (e67): text rgb(86,96,106) 13px bold
- text "1" (e69): text rgb(86,96,106) 13px bold
- and 2 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x2000: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
