Contract rows, fixed by the build before you started (design element, kind, example value):
- e53 text "Pending"
- e59 text "Acknowledged"
- e64 text "Conflict"
- e70 text "Rejected"

Look, read from the approved design by script and judged by the shared tester:
- text "Pending" (e53): background var(--ask)
- text "Acknowledged" (e59): background var(--green)
- text "Conflict" (e64): background var(--pink)
- 12px text: "Pending", "Acknowledged", "Conflict", "Rejected"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Conflict" (e64): 69x23px, background rgb(246,217,220), radius pill, padding 3px 10px 3px 10px, text rgb(163,34,46) 12px bold
- text "Pending" (e53): 70x23px, background rgb(241,233,207), border 1px solid rgb(214,196,138), radius pill, padding 3px 10px 3px 10px, text rgb(138,106,16) 12px bold
- text "Rejected" (e70): 74x23px, background rgb(227,230,234), radius pill, padding 3px 10px 3px 10px, text rgb(68,77,88) 12px bold
- text "Acknowledged" (e59): 109x23px, background rgb(205,238,224), radius pill, padding 3px 10px 3px 10px, text rgb(12,102,69) 12px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x960: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
