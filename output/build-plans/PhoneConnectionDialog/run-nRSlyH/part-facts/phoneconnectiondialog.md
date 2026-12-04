Contract rows, fixed by the build before you started (design element, kind, example value):
- e51 text "Computer awake · works while its screen is locked"
- e55 text "2 projects · Plan and Change allowed"
- e58 text "This phone:"
- e59 text "Priya's iPhone"
- e61 text "Key"
- e62 text "4f2a 91c0 7b3e 58de 0a9c 2f17 d4b8 6e31"
- e64 text "Disconnect"
- e64 button "Disconnect"
- e65 text "Sign out"
- e65 button "Sign out"
- e45 text "Connection"
- e46 button "Close"

Look, read from the approved design by script and judged by the shared tester:
- one box (e43) around the 10 rows from text "Connection" (e45) to button "Sign out" (e65)
- one box (e50) around the 6 rows from text "Computer awake · works while its screen is lo..." (e51) to text "4f2a 91c0 7b3e 58de 0a9c 2f17 d4b8 6e31" (e62)
- icon beside "Computer awake · works while its screen is lo..." (e53): <svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>
- icon beside "Connection" (e47): <svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg>
- 18px text: "Connection"
- 14px text: "Computer awake · works while ...", "Priya's iPhone", "4f2a 91c0 7b3e 58de 0a9c 2f17...", "Disconnect", "Sign out"
- 13px text: "2 projects · Plan and Change ...", "This phone:", "Key"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Disconnect" (e64): 114x38px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 18px 0px 18px, text rgb(26,35,48) 14px bold
- text "This phone:" (e58): text rgb(111,118,131) 13px regular
- text "Key" (e61): text rgb(111,118,131) 13px regular
- text "Connection" (e45): text rgb(26,35,48) 18px bold
- text "Sign out" (e65): text rgb(111,118,131) 14px regular
- text "Priya's iPhone" (e59): text rgb(26,35,48) 14px bold
- text "4f2a 91c0 7b3e 58de 0a9c 2f17 d4b8 6e31" (e62): text rgb(26,35,48) 14px bold
- text "2 projects · Plan and Change allowed" (e55): text rgb(111,118,131) 13px regular
- text "Computer awake · works while its screen is lo..." (e51): text rgb(26,35,48) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x600: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Connection" (p1) at 16,32, 108x23px
- text "Computer awake · works while its screen is lo..." (p2) at 51,114, 276x37px
- text "2 projects · Plan and Change allowed" (p3) at 33,169, 238x17px
- text "This phone:" (p4) at 33,218, 72x16px
- text "Priya's iPhone" (p5) at 33,238, 113x20px
- text "Key" (p6) at 33,291, 23x16px
- text "4f2a 91c0 7b3e 58de 0a9c 2f17 d4b8 6e31" (p7) at 33,315, 287x38px
- text "Disconnect" (p8) at 152,489, 86x18px
- text "Sign out" (p9) at 164,545, 62x18px
- dialog "Connection" (p1) at 0,0, 390x600px
- button "Close" (p11) at 330,22, 44x44px
- button "Disconnect" (p8) at 16,474, 358x48px
- button "Sign out" (p9) at 16,532, 358x44px
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Connection details: p2, p3, p4, p5, p6, p7
- Connection actions: p8, p9
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
