Contract rows, fixed by the build before you started (design element, kind, example value):
- e44 text "Daniel Fugere"
- e46 text "Signed in with Google"
- e47 text "Sign out"
- e47 button "Sign out"

Look, read from the approved design by script and judged by the shared tester:
- one box (e42) around the 3 rows from text "Daniel Fugere" (e44) to button "Sign out" (e47)
- icon beside "Sign out Sign out" (e48): <svg viewBox="0 0 16 16"><path d="M9.5 3H13v10H9.5M6.5 5.5 4 8l2.5 2.5M4 8h6"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- 14px text: "Daniel Fugere", "Signed in with Google"
- 13px text: "Sign out"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e42): 696x68px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 12px, padding 16px 20px 16px 20px
- text "Sign out" (e47): 104x34px, background rgb(242,245,250), border 1px solid rgb(182,200,219), radius 8px, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Daniel Fugere" (e44): text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- text "Signed in with Google" (e46): text rgb(51,65,79) 14px, font-weight 400, letter-spacing normal, line-height 19.6px (1.4)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-chip-grey-text) = #33414f
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)
- icon: var(--hx-color-text) = #0d1a26

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Daniel Fugere" (p2) at 76,98, 104x18px: 16px, font-weight 600, letter-spacing normal, line-height 22px (1.38)
- text "Signed in with Google" (p3) at 76,121, 132x16px: 13px, font-weight 400, letter-spacing normal, line-height 18px (1.38)
- text "Sign out" (p15) at 178,677, 62x18px: 16px, font-weight 600, letter-spacing normal, line-height 22px (1.38)
- button "Sign out" (p15) at 16,662, 358x48px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
