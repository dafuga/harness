Contract rows, fixed by the build before you started (design element, kind, example value):
- e64 text "Disconnect"
- e64 button "Disconnect"
- e65 text "Sign out"
- e65 button "Sign out"

Look, read from the approved design by script and judged by the shared tester:
- 14px text: "Disconnect", "Sign out"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e63): 558x71px, background rgb(242,245,250), border-top 1px solid rgb(217,213,196), square corners, padding 16px 24px 16px 24px
- text "Disconnect" (e64): 114x38px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 18px 0px 18px, text rgb(26,35,48) 14px bold
- text "Sign out" (e65): text rgb(111,118,131) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x600: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Disconnect" (p8) at 152,489, 86x18px
- text "Sign out" (p9) at 164,545, 62x18px
- button "Disconnect" (p8) at 16,474, 358x48px
- button "Sign out" (p9) at 16,532, 358x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
