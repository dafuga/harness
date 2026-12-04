Contract rows, fixed by the build before you started (design element, kind, example value):
- e62 textbox "Search items by ID or title Search by ID or title"

Look, read from the approved design by script and judged by the shared tester:
- icon (e59): <svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg>
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- textbox "Search items by ID or title Search by ID or t..." (e62): 320x38px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 10px, padding 0px 12px 0px 36px
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- textbox "Search items by ID or title" (p27) at 59,139, 300x42px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- textbox "Search items by ID or title Search by ID or t..." (e62)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
