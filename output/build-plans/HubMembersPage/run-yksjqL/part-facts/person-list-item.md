Contract rows, fixed by the build before you started (design element, kind, example value):
- e59 text "Daniel Fugere"
- e60 text "Signed in with Google"
- e61 text "Owner"

Look, read from the approved design by script and judged by the shared tester:
- icon (e54): <svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/></svg>; 20x20px; colour var(--hx-color-text-muted) = #56606a; on a tile (e53) of 40x40px, background var(--hx-color-surface-raised) = #e4e8ed, radius pill
- 15px text: "Daniel Fugere"
- 13px text: "Signed in with Google", "Owner"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e52): 1110x73px, background rgb(242,245,250), border-top 1px solid rgb(210,214,220), square corners, padding 16px 20px 16px 20px
- text "Owner" (e61): 112x26px, background rgb(228,232,237), radius pill, padding 5px 12px 5px 12px, text rgb(59,70,80) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Daniel Fugere" (e59): text rgb(13,26,38) 15px, font-weight 700, letter-spacing normal, line-height normal
- text "Signed in with Google" (e60): text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-surface-raised) = #e4e8ed
- text: var(--hx-color-text-supporting) = #3b4650
- icon: var(--hx-color-text-muted) = #56606a
