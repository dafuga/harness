Contract rows, fixed by the build before you started (design element, kind, example value):
- e227 text "Agree the five sections — Done"
- e231 text "Mockups at four widths — Not done"
- e234 text "Design review — Not done"

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Agree the five sections — Done Agree the five..." (e228): <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M5.2 8.2l2 2 3.6-4" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>; 14x14px; colour var(--hx-color-success-ink) = #0c6645
- icon beside "Mockups at four widths — Not done Mockups at ..." (e232) and 1 more like it: <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5" fill="none"/></svg>; 14x14px; colour var(--hx-color-text-muted) = #56606a
- 12px text: "Agree the five sections — Done", "Mockups at four widths — Not ...", "Design review — Not done"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Design review — Not done" (e234): text rgb(51,65,79) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- text "Agree the five sections — Done" (e227): text rgb(51,65,79) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- text "Mockups at four widths — Not done" (e231): text rgb(51,65,79) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-chip-grey-text) = #33414f
- icon: var(--hx-color-success-ink) = #0c6645
- icon: var(--hx-color-text-muted) = #56606a (board #5a6674)
