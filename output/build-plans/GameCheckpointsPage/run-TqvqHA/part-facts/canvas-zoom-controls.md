Contract rows, fixed by the build before you started (design element, kind, example value):
- e49 button "Zoom in"
- e52 button "Zoom out"
- e55 button "Fit view"

Look, read from the approved design by script and judged by the shared tester:
- icon (e50): <svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg>
- icon (e53): <svg viewBox="0 0 16 16"><path d="M3 8h10"/></svg>
- icon (e56): <svg viewBox="0 0 16 16"><path d="M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3"/></svg>
- button "Zoom in" (e49): its box is drawn 32x32px
- button "Zoom out" (e52): its box is drawn 32x32px
- button "Fit view" (e55): its box is drawn 32x32px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- button "Zoom in" (e49): 32x32px, background rgb(242,245,250), border 1px solid rgb(212,218,227), radius 8px
- button "Zoom out" (e52): 32x32px, background rgb(242,245,250), border 1px solid rgb(212,218,227), radius 8px
- button "Fit view" (e55): 32x32px, background rgb(242,245,250), border 1px solid rgb(212,218,227), radius 8px
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1100: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- button "Zoom in" (p31) at 44,758, 44x44px
- button "Zoom out" (p32) at 44,810, 44x44px
- button "Fit view" (p33) at 44,862, 44x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
