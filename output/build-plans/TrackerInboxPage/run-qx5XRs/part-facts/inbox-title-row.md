Contract rows, fixed by the build before you started (design element, kind, example value):
- e46 text "Needs you"
- e47 text "Live"

Look, read from the approved design by script and judged by the shared tester:
- text "Live" (e47): background var(--hx-color-success-soft)
- e48, about 8x8px: painted green (hue 163)
- 28px text: "Needs you"
- 12px text: "Live"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Live" (e47): 59x27px, background rgb(218,247,237), border 1px solid rgb(167,204,193), radius pill, padding 4px 10px 4px 10px, text rgb(12,102,69) 12px bold
- text "Needs you" (e46): text rgb(13,26,38) 28px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Live" (p3) at 337,33, 26x16px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
