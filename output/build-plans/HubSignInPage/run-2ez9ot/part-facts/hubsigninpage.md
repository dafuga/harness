Contract rows, fixed by the build before you started (design element, kind, example value):
- e18 text "Sign in with Google"
- e19 text "Use the same Google account on your phone and computer."

Look, read from the approved design by script and judged by the shared tester:
- one box (e2) around the 2 rows from text "Sign in with Google" (e18) to text "Use the same Google account on your phone and..." (e19): 440x357px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 12px, padding 56px 48px 48px 48px
- icon beside "Sign in with Google Use the same Google accou..." (e3): 72x72px; colour var(--hx-color-text) = #0d1a26
- icon beside "Sign in with Google" (e13): 20x20px; colour var(--hx-color-success-ink) = #0c6645
- 15px text: "Sign in with Google"
- 13px text: "Use the same Google account o..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Sign in with Google" (e18): 342x46px, background rgb(255,255,255), border 1px solid rgb(178,184,191), radius 8px, padding 12px 20px 12px 20px, text rgb(13,26,38) 15px, font-weight 600, letter-spacing 0.007em (0.1px), line-height 20px (1.33)
- text "Use the same Google account on your phone and..." (e19): text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height 20px (1.54)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-control) = #ffffff
- border: var(--hx-color-border-strong) = #b2b8bf
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
- icon: var(--hx-color-text) = #0d1a26
- icon: var(--hx-color-success-ink) = #0c6645
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Sign in with Google" (p1) at 138,449, 146x18px: 16px, font-weight 600, letter-spacing normal, line-height 20px (1.25)
- text "Use the same Google account on your phone and..." (p2) at 50,499, 290x37px: 14px, font-weight 400, letter-spacing normal, line-height 20.3px (1.45)
- button "Sign in with Google" (p1) at 41,434, 308x48px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Google sign-in button: p1
- Sign-in helper text: p2
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
