Contract rows, fixed by the build before you started (design element, kind, example value):
- e210 text "Deny"
- e210 button "Deny"
- e218 text "Confirm with Touch ID"

Look, read from the approved design by script and judged by the shared tester:
- text "Confirm with Touch ID" (e218): background var(--hx-color-primary)
- e211, about 210x41px: painted yellow (hue 42)
- icon beside "Confirm with Touch ID" (e212): 18x18px; colour var(--hx-color-primary-contrast) = #ffffff
- 14px text: "Deny", "Confirm with Touch ID"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Deny" (e210): 69x40px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 16px 0px 16px, text rgb(26,35,48) 14px, font-weight 600, letter-spacing normal, line-height normal
- text "Confirm with Touch ID" (e218): 209x40px, background rgb(117,82,0), border 1px solid rgb(117,82,0), radius 8px, padding 0px 16px 0px 16px, text rgb(255,255,255) 14px, font-weight 600, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-gold) = #755200
- border: var(--hx-gold) = #755200
- text: var(--hx-color-primary-contrast) = #ffffff
- icon: var(--hx-color-primary-contrast) = #ffffff

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x780: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Deny" (p13) at 175,722, 40x18px: 16px, font-weight 700, letter-spacing normal, line-height 22.4px (1.4)
- button "Deny" (p13) at 16,706, 358x50px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Confirm with Touch ID" (e218)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
