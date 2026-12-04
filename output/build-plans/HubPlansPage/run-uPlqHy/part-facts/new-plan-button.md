Contract rows, fixed by the build before you started (design element, kind, example value):
- e196 text "New plan"
- e196 button "New plan"

Look, read from the approved design by script and judged by the shared tester:
- text "New plan" (e196): background var(--hx-color-primary-fill)
- button "New plan" (e196): background var(--hx-color-primary-fill), filled yellow (hue 44)
- icon (e197): <svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- 13px text: "New plan"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e196): 108x34px, background rgb(243,195,59), border 1px solid rgb(226,194,98), radius 8px, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px, font-weight 600, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-fill) = #f3c33b
- border: var(--hx-color-primary-line-strong) = #e2c262
- text: var(--hx-color-text) = #0d1a26
- icon: var(--hx-color-text) = #0d1a26
