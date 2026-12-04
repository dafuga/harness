Contract rows, fixed by the build before you started (design element, kind, example value):
- e76 text "Delta · started 14:05"
- e77 text "Needs you"
- e78 text "Ship the Delta importer"

Look, read from the approved design by script and judged by the shared tester:
- text "Needs you" (e77): background var(--hx-color-chip-need)
- icon (e79): <svg width="14" height="14" stroke="currentColor" stroke-width="1.8" fill="none"><path d="M3 3l8 8M11 3l-8 8"/></svg>; 14x14px; colour var(--hx-color-text-dialog) = #1a2330
- 18px text: "Ship the Delta importer"
- 12px text: "Delta · started 14:05"
- 11px text: "Needs you"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e75): 518x84px, background rgb(242,245,250), border-bottom 1px solid rgb(207,214,224), square corners, padding 16px 24px 14px 24px
- text "Needs you" (e77): 83x19px, background rgb(243,221,225), radius pill, padding 2px 9px 2px 9px, text rgb(161,24,31) 11px bold
- text "Delta · started 14:05" (e76): text rgb(86,96,106) 12px regular
- text "Ship the Delta importer" (e78): text rgb(26,35,48) 18px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-chip-need) = #f3dde1 (board #f6d9dc)
- text: var(--hx-color-error-ink) = #a1181f (board #a3222e)
- text: var(--hx-color-text-dialog) = #1a2330
- icon: var(--hx-color-text-dialog) = #1a2330

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Delta · started 14:05" (p2) at 141,11, 125x14px
- text "Ship the Delta importer" (p3) at 52,32, 213x19px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
