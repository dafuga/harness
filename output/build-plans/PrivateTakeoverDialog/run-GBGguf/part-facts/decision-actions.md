Contract rows, fixed by the build before you started (design element, kind, example value):
- e210 text "Not now"
- e210 button "Not now"
- e218 text "Take over with Touch ID"

Look, read from the approved design by script and judged by the shared tester:
- text "Take over with Touch ID" (e218): background var(--hx-color-primary)
- e211, about 220x41px: painted yellow (hue 42)
- icon beside "Take over with Touch ID" (e212): 18x18px; colour var(--hx-color-primary-contrast) = #ffffff
- 14px text: "Not now", "Take over with Touch ID"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e209): 558x79px, background rgb(242,245,250), border-top 1px solid rgb(210,214,220), square corners, padding 18px 24px 20px 24px
- text "Not now" (e210): 90x39px, background rgb(250,252,254), border 1px solid rgb(178,184,191), radius 10px, padding 10px 16px 10px 16px, text rgb(13,26,38) 14px bold
- text "Take over with Touch ID" (e218): 219x40px, background rgb(117,82,0), border 1px solid rgb(117,82,0), radius 10px, padding 10px 16px 10px 16px, text rgb(255,255,255) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc (board #d5d9de)
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-border-strong) = #b2b8bf (board #a9b1bb)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-gold) = #755200
- border: var(--hx-gold) = #755200
- text: var(--hx-color-primary-contrast) = #ffffff
- icon: var(--hx-color-primary-contrast) = #ffffff

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x620: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Take over with Touch ID" (p6) at 120,498, 178x18px
- text "Not now" (p7) at 164,560, 62x18px
- button "Take over with Touch ID" (p6) at 18,482, 354x52px
- button "Not now" (p7) at 18,544, 354x52px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
