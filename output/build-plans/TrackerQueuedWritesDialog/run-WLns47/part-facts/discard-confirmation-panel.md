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
- this part (e72): 440x720px, background rgb(242,245,250), border-left 1px solid rgb(217,213,196), square corners, padding 28px 28px 28px 28px
- text "Keep it" (e77): 77x37px, border 1px solid rgb(207,214,224), radius 8px, padding 9px 14px 9px 14px, text rgb(26,35,48) 14px bold
- text "Confirm discard" (e76): 138x37px, background rgb(246,217,220), radius 8px, padding 9px 14px 9px 14px, text rgb(163,34,46) 14px bold
- text "Discard it? It will not reach the Tracker." (e74): text rgb(111,118,131) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x960: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Discard it? It will not reach the Tracker." (p12) at 20,792, 265x18px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
