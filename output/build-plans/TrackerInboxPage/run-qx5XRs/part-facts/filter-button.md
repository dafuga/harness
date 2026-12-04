Contract rows, fixed by the build before you started (design element, kind, example value):
- e52 text "Needs you"
- e52 button "Needs you"
- e53 text "3"

Look, read from the approved design by script and judged by the shared tester:
- text "Needs you" (e52): background var(--hx-color-primary-tint)
- button "Needs you" (e52): background var(--hx-color-primary-tint)
- text "3" (e53): background var(--hx-color-primary)
- e53, about 23x21px: painted yellow (hue 44)
- one box (e52) around the 2 rows from text "Needs you" (e52) to text "3" (e53)
- 14px text: "Needs you"
- 12px text: "3"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e52): 131x38px, background rgb(251,235,188), border 1px solid rgb(190,184,161), radius 10px, padding 0px 14px 0px 14px, text rgb(13,26,38) 14px bold
- text "3" (e53): 22x20px, background rgb(243,195,59), radius pill, padding 0px 6px 0px 6px, text rgb(13,26,38) 12px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.
