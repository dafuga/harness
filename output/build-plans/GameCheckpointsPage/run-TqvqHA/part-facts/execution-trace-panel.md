Contract rows, fixed by the build before you started (design element, kind, example value):
- e125 text "Execution trace (0)"

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Execution trace (0) Execution trace (0)" (e126): <svg viewBox="0 0 16 16"><path d="M6 4l4 4-4 4"/></svg>
- 13px text: "Execution trace (0)"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e124): 1122x29px, background rgb(242,245,250), border-top 1px solid rgb(212,218,227), square corners, padding 10px 0px 0px 0px
- text "Execution trace (0)" (e125): 1122x29px, border-top 1px solid rgb(212,218,227), square corners, padding 10px 0px 0px 0px, text rgb(51,65,79) 13px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1100: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Execution trace (0)" (p21) at 44,960, 129x17px
- button "Execution trace (0)" (p21) at 16,946, 358x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
