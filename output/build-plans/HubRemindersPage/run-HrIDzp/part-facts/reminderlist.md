Contract rows, fixed by the build before you started (design element, kind, example value):
- e62 text "Run the weekly approvals"
- e63 text "Due now Atlas · Weekly"
- e64 text "Due now"
- e152 text "Plan the Cedar January release"
- e153 text "Mon 7 Dec Cedar"
- e154 text "Mon 7 Dec"

Look, read from the approved design by script and judged by the shared tester:
- text "Due now" (e64): background var(--hx-color-warning-soft)
- a band (e60) behind the 3 rows from text "Run the weekly approvals" (e62) to text "Due now" (e64): 578x57px, border-bottom 1px solid rgb(210,214,220), square corners, padding 6px 8px 6px 16px, no background of its own (rgb(242,245,250) behind it)
- icon (e68) and 6 more like it: <svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f; on a tile (e67) of 30x30px, border 1px solid rgb(51,65,79), radius pill
- icon (e72) and 6 more like it: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 8v4h3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f; on a tile (e71) of 30x30px, border 1px solid rgb(51,65,79), radius pill
- 12px text: "Run the weekly approvals", "Plan the Cedar January release"
- 10px text: "Due now Atlas · Weekly", "Due now", "Mon 7 Dec Cedar", "Mon 7 Dec"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Due now" (e64): 56x18px, background rgb(253,243,228), border 1px solid rgb(210,214,220), radius 3px, padding 1px 6px 1px 6px, text rgb(51,65,79) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
- text "Mon 7 Dec" (e154): 65x18px, background rgb(227,230,235), border 1px solid rgb(210,214,220), radius 3px, padding 1px 6px 1px 6px, text rgb(51,65,79) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
- text "Run the weekly approvals" (e62): text rgb(13,26,38) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "Due now Atlas · Weekly" (e63): text rgb(86,96,106) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
- text "Plan the Cedar January release" (e152): text rgb(13,26,38) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "Mon 7 Dec Cedar" (e153): text rgb(86,96,106) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-warning-soft) = #fdf3e4 (board #fdefd9)
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-chip-grey) = #e3e6eb
- icon: var(--hx-color-chip-grey-text) = #33414f
- border: var(--hx-color-chip-grey-text) = #33414f
