Contract rows, fixed by the build before you started (design element, kind, example value):
- e68 text "Done"
- e68 button "Done: Renew Apple developer certificate"

Look, read from the approved design by script and judged by the shared tester:
- text "Done" (e68): background var(--hx-color-success-soft)
- button "Done: Renew Apple developer certificate" (e68): background var(--hx-color-success-soft)
- icon (e69): <svg viewBox="0 0 20 20"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>
- 13px text: "Done"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e68): 81x32px, background rgb(218,247,237), border 1px solid rgb(167,204,193), radius 8px, padding 0px 12px 0px 12px, text rgb(12,102,69) 13px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.
