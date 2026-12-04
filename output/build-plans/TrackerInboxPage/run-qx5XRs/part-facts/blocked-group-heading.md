Contract rows, fixed by the build before you started (design element, kind, example value):
- e65 text "Blocked - needs you"
- e66 text "3 need you"

Look, read from the approved design by script and judged by the shared tester:
- text "3 need you" (e66): background var(--hx-color-warning-soft)
- 16px text: "Blocked - needs you"
- 12px text: "3 need you"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e64): 1134x54px, background rgb(242,245,250), border-bottom 1px solid rgb(210,214,220), square corners, padding 14px 20px 14px 20px
- text "3 need you" (e66): 87x25px, background rgb(253,243,228), border 1px solid rgb(250,222,179), radius pill, padding 3px 10px 3px 10px, text rgb(110,76,18) 12px bold
- text "Blocked - needs you" (e65): text rgb(13,26,38) 16px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Blocked - needs you" (p10) at 16,216, 156x18px
- text "3 need you" (p11) at 299,217, 65x15px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
