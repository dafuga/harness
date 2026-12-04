Contract rows, fixed by the build before you started (design element, kind, example value):
- e51 text "Move 'Renew car insurance' to Done"
- e53 text "Pending"
- e55 text "Review and discard"
- e55 button "Review and discard"

Look, read from the approved design by script and judged by the shared tester:
- text "Pending" (e53): background var(--ask)
- 14.5px text: "Move 'Renew car insurance' to..."
- 13px text: "Review and discard"
- 12px text: "Pending"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e50): 666x60px, background rgb(250,252,254), radius 10px, padding 14px 8px 14px 8px
- text "Pending" (e53): 70x23px, background rgb(241,233,207), border 1px solid rgb(214,196,138), radius pill, padding 3px 10px 3px 10px, text rgb(138,106,16) 12px bold
- text "Review and discard" (e55): 146x32px, border 1px solid rgb(207,214,224), radius 8px, padding 7px 12px 7px 12px, text rgb(26,35,48) 13px regular
- text "Move 'Renew car insurance' to Done" (e51): text rgb(26,35,48) 14.5px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.
