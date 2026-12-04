Contract rows, fixed by the build before you started (design element, kind, example value):
- e45 text "Connection"
- e46 button "Close"

Content slot dialog-body: 560x293 px at 556,339 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- one box (e43) around the 2 rows from text "Connection" (e45) to button "Close" (e46)
- icon beside "Connection" (e47): <svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg>
- 18px text: "Connection"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e43): 560x363px, background rgb(242,245,250), border 1px solid rgb(217,213,196), radius 14px
- text "Connection" (e45): text rgb(26,35,48) 18px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
