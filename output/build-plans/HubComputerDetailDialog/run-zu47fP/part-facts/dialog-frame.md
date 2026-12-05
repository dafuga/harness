Contract rows, fixed by the build before you started (design element, kind, example value):
- e192 text "{computer name}"
- e193 text "{status}"

Content slot dialog-body: 640x524 px at 400,269 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- one box (e190) around the 2 rows from text "{computer name}" (e192) to text "{status}" (e193)
- a band (e191) behind the 2 rows from text "{computer name}" (e192) to text "{status}" (e193): 638x99px, border-bottom 1px solid rgb(207,214,224), square corners, padding 22px 26px 16px 26px, no background of its own (rgb(242,245,250) behind it)
- icon beside "{status} {status}" (e194): <svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" stroke-width="2"/></svg>; 10x10px; colour var(--hx-color-text-paused) = #444d58
- 20px text: "{computer name}"
- 12px text: "{status}"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e190): 640x625px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 14px
- text "{status}" (e193): 85x23px, background rgb(227,230,235), radius pill, padding 3px 10px 3px 10px, text rgb(68,77,88) 12px, font-weight 600, letter-spacing normal, line-height 17.4px (1.45)
- text "{computer name}" (e192): text rgb(26,35,48) 20px, font-weight 700, letter-spacing normal, line-height 29px (1.45)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-chip-grey) = #e3e6eb (board #e3e6ea)
- text: var(--hx-color-text-paused) = #444d58
- icon: var(--hx-color-text-paused) = #444d58

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.
