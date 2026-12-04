Contract rows, fixed by the build before you started (design element, kind, example value):
- e115 text "Sign out"
- e115 button "Sign out"

Look, read from the approved design by script and judged by the shared tester:
- text "Sign out" (e115): background var(--hx-color-chip-need)
- button "Sign out" (e115): background var(--hx-color-chip-need)
- icon beside "Sign out Sign out" (e116): <svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>; 18x18px; colour var(--hx-color-error-ink) = #a1181f
- 15px text: "Sign out"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e114): 399x93px, background rgb(242,245,250), border-top 1px solid rgb(207,214,224), square corners, padding 20px 24px 28px 24px
- text "Sign out" (e115): 351x44px, background rgb(243,221,225), border 1px solid rgb(205,198,162), radius 10px, padding 0px 16px 0px 16px, text rgb(161,24,31) 15px, font-weight 600, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0
- background: var(--hx-color-chip-need) = #f3dde1 (board #f6d9dc)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- text: var(--hx-color-error-ink) = #a1181f (board #a3222e)
- icon: var(--hx-color-error-ink) = #a1181f (board #a3222e)

Place, measured on the design crop by script and judged by the shared tester on the built picture:
- the painted box 351x44 px at 24,21 of this part holds its text and icons 86x17 px at 157,35 of the part: centred in the box (133px of it left of them, 132px right)
The tester finds the same block in the built picture at the desktop size and fails one with an edge more than 11px to the side or 2px up or down of this: left-aligned, centred and right-aligned content are three different looks. The phone artboard may place it otherwise; that is judged on the phone rows alone.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x640: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Sign out" (p7) at 63,432, 59x18px: 15px, font-weight 600, letter-spacing normal, line-height normal
- button "Sign out" (p7) at 16,415, 358x52px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
