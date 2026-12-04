Contract rows, fixed by the build before you started (design element, kind, example value):
- e107 text "Open Harness on your iPhone or the web and sign in with the same Google account."
- e108 text "Linked devices"
- e108 button "Linked devices"

Look, read from the approved design by script and judged by the shared tester:
- one box (e101) around the 2 rows from text "Open Harness on your iPhone or the web and si..." (e107) to button "Linked devices" (e108)
- icon beside "Open Harness on your iPhone or the web and si..." (e104): <svg viewBox="0 0 24 24"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/></svg>
- 14px text: "Open Harness on your iPhone o...", "Linked devices"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e101): 340x176px, background rgb(242,245,250), border 1px solid rgb(212,218,227), radius 12px
- text "Linked devices" (e108): 128x36px, border 1px solid rgb(212,218,227), radius 8px, padding 0px 14px 0px 14px, text rgb(51,65,79) 14px regular
- text "Open Harness on your iPhone or the web and si..." (e107): text rgb(51,65,79) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x960: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Open Harness on your iPhone or the web and si..." (p22) at 33,715, 310x40px
- text "Linked devices" (p23) at 61,778, 106x18px
- button "Linked devices" (p23) at 33,765, 142x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
